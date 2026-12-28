// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// firefox.mjs: a real Firefox for the browser's tests
// =============================================================================
// Starts Firefox without a screen, in a folder of its own, and runs pieces of code in its
// window. That goes over Marionette, the door Firefox has for tests. It reaches nothing
// but this computer.
// =============================================================================
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import net from "node:net";

// Everything goes to one door on this computer, except what is on it. Door 9 is shut. And
// what goes wrong inside is said out loud.
export const through = door => ({
    "network.proxy.type": 1, "network.proxy.http": "127.0.0.1", "network.proxy.http_port": door, "network.proxy.ssl": "127.0.0.1", "network.proxy.ssl_port": door,
    "network.proxy.no_proxies_on": "127.0.0.1", "network.proxy.allow_bypass": false, "network.proxy.failover_direct": false, "devtools.console.stdout.chrome": true,
});
// So that a Firefox nobody has set up says nothing and asks nothing.
const PLAIN = {
    ...through(9), "network.captive-portal-service.enabled": false, "network.connectivity-service.enabled": false,
    "browser.shell.checkDefaultBrowser": false, "browser.aboutwelcome.enabled": false, "browser.startup.homepage_override.mstone": "ignore",
    "datareporting.policy.dataSubmissionEnabled": false, "app.normandy.enabled": false, "browser.startup.page": 3,
    // Fedora has a page of its own here.
    "browser.startup.homepage": "about:home",
    "browser.tabs.closeWindowWithLastTab": false,
};

export class Firefox {
    id = 0;
    asked = new Map();

    // `profile` is its folder, also when `program` brings one of its own.
    static async start(program, profile, { port = 2828, prefs = PLAIN, env = { HOME: profile }, args = ["--no-remote", "--profile", profile] } = {}) {
        const firefox = new Firefox();
        mkdirSync(profile, { recursive: true });
        writeFileSync(`${profile}/user.js`, Object.entries({ ...prefs, "marionette.port": port }).map(([name, value]) => `user_pref("${name}", ${JSON.stringify(value)});\n`).join(""));
        firefox.program = spawn(program, ["--headless", "--marionette", ...args], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, MOZ_CRASHREPORTER_DISABLE: "1", MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1", ...env } });
        firefox.gone = new Promise(done => firefox.program.once("exit", done));
        firefox.said = "";
        for (const way of [firefox.program.stdout, firefox.program.stderr])
            way.setEncoding("utf8").on("data", text => firefox.said += text);
        await firefox.reach(port);
        await firefox.send("WebDriver:NewSession");
        await firefox.send("Marionette:SetContext", { value: "chrome" });
        return firefox;
    }
    async reach(port) {
        for (let tries = 0; tries < 150; tries++) {
            const socket = net.connect(port, "127.0.0.1");
            if (await new Promise(done => socket.once("connect", () => done(true)).once("error", () => done(false)))) {
                this.socket = socket;
                let rest = Buffer.alloc(0);
                await new Promise(hello => socket.on("data", data => {
                    rest = Buffer.concat([rest, data]);
                    for (;;) {
                        const colon = rest.indexOf(":"), end = colon + 1 + Number(rest.subarray(0, Math.max(0, colon)));
                        if (colon < 0 || rest.length < end)
                            return;
                        const message = JSON.parse(rest.subarray(colon + 1, end));
                        rest = rest.subarray(end);
                        if (Array.isArray(message))
                            this.asked.get(message[1])?.(message[2], message[3]);
                        else
                            hello();
                    }
                }));
                return;
            }
            await new Promise(done => setTimeout(done, 200));
        }
        throw new Error(`Firefox did not answer. It said: ${this.said.slice(-2000)}`);
    }
    send(name, params = {}) {
        return new Promise((done, failed) => {
            const text = JSON.stringify([0, ++this.id, name, params]);
            this.asked.set(this.id, (error, result) => error ? failed(new Error(`${name}: ${error.message}`)) : done(result));
            this.socket.write(`${Buffer.byteLength(text)}:${text}`);
        });
    }
    // Runs `work` in one window of Firefox, with these arguments, and gives what it gives.
    async run(work, ...args) {
        const script = `const done = arguments[arguments.length - 1]; (async (...given) => (${work})(...given))(...[...arguments].slice(0, -1)).then(value => done({ value }), error => done({ error: error + "\\n" + error?.stack }));`;
        let value = null;
        // A page that goes away while it is asked gives no answer at all. Then the one that comes after it is asked.
        for (let tries = 0; !value; tries++) {
            if (tries > 20)
                throw new Error("No page stayed long enough to answer.");
            if (tries > 0)
                await new Promise(done => setTimeout(done, 100));
            ({ value } = await this.send("WebDriver:ExecuteAsyncScript", { script, args, newSandbox: true }));
        }
        if (value.error)
            throw new Error(value.error);
        return value.value ?? null;
    }
    // Into another window. Without a `window` it is any one, for when the last one was closed.
    async goTo(window) {
        const [first] = await this.send("WebDriver:GetWindowHandles");
        await this.send("WebDriver:SwitchToWindow", { handle: window ?? first, focus: false });
    }
    // The same in the page that is open.
    async inPage(work, ...args) {
        await this.send("Marionette:SetContext", { value: "content" });
        try {
            return await this.run(work, ...args);
        } finally {
            await this.send("Marionette:SetContext", { value: "chrome" });
        }
    }
    // At once, for when a test is over.
    async end() {
        this.program.kill("SIGKILL");
        await this.gone;
        this.socket.destroy();
    }
    // Ends like a person would end it, so that it finds its pages again.
    async quit() {
        this.run(async () => setTimeout(() => Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit), 50)).catch(() => {});
        await this.gone;
        this.socket.destroy();
    }
}
