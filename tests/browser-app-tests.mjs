// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Our own browser as it comes to a computer: does it keep Browse's promises?
// =============================================================================
// Makes the folder it starts from, opens it with its own launcher, and looks what a site
// gets to know, what a tracker gets, and who else is asked. Nothing leaves this computer:
// everything goes to a pretend proxy that only writes down where it wanted to go.
//
//   node tests/browser-app-tests.mjs /usr/lib64/firefox
// =============================================================================
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { through } from "./firefox.mjs";
import { OurBrowser } from "./our-browser.mjs";
import { PretendBox } from "./pretend-box.mjs";

const here = path => fileURLToPath(new URL(`../${path}`, import.meta.url));
const ours = new OurBrowser(), { place, app, home, data } = ours;
let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}
const listen = server => new Promise(ready => server.listen(0, "127.0.0.1", () => ready(server.address().port)));
const wait = time => new Promise(over => setTimeout(over, time));

// Who is asked outside of this computer.
const asked = new Set();
const outside = createServer((request, answer) => {
    asked.add(new URL(request.url).host);
    answer.writeHead(502).end();
}).on("connect", (request, socket) => {
    asked.add(request.url.replace(/:443$/, ""));
    socket.on("error", () => {}).end("HTTP/1.1 502 No\r\n\r\n");
});
// A few sites that are really here. They remember what they were told.
const visits = [];
const sites = createServer((request, answer) => {
    visits.push({ at: `${request.headers.host.replace(/:.*/, "")}${request.url}`, never: request.headers["sec-gpc"] ?? "", agent: request.headers["user-agent"] });
    answer.writeHead(200, { "Content-Type": "text/html", ...request.url === "/offer.html" && { "Content-Disposition": "attachment" } }).end(`<title>${request.headers.host}</title><a href="${request.headers.host.startsWith("news") ? `http://shop.example:${port}/bag?size=4&gclid=abc&FBCLID=me` : "#"}">On</a>
        <img src="http://tracker.example:${port}/eye"><img src="http://friend.example:${port}/photo">`);
});
const port = await listen(sites), door = await listen(outside);
const told = start => visits.map(({ at }) => at).filter(at => at.startsWith(start));

const box = new PretendBox(), boxPort = new URL(await box.serve()).port;
const LOCAL = ["plain.example", "news.example", "shop.example", "tracker.example", "friend.example", "neo.tail1234.ts.net"];
let firefox;
const page = () => firefox.run(() => gBrowser.selectedBrowser.documentURI.spec.replace(/\?.*/, ""));
const go = async address => {
    await firefox.run(async address => {
        const browser = gBrowser.selectedBrowser;
        browser.fixupAndLoadURIString(address, { triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}) });
        do
            await new Promise(over => setTimeout(over, 50));
        while (gBrowser.selectedTab.hasAttribute("busy") || browser.documentURI.spec === "about:blank");
    }, address);
    await wait(300);
};

try {
    // --- the folder it starts from ----------------------------------------------------------------
    const from = process.argv[2] ?? "/usr/lib64/firefox";
    ours.make(from);
    ours.make(from);
    check("no link leads nowhere", execFileSync("find", [app, "-xtype", "l"]).toString(), "");
    firefox = await ours.start({ port: 2830, prefs: {
        ...through(door), "network.proxy.no_proxies_on": ["127.0.0.1", ...LOCAL].join(), "network.dns.localDomains": LOCAL.join(),
        // What Firefox does once a day, it does at once.
        "app.update.timerFirstInterval": 2000, "app.update.timerMinimumDelay": 1,
        "urlclassifier.trackingTable.testEntries": "tracker.example",
    } });
    const began = Date.now();

    // --- what it is ------------------------------------------------------------------------------------
    const cfg = [...readFileSync(here("apps/browser/app/miracle.cfg"), "utf8").matchAll(/^defaultPref\("([^"]+)", (.*)\);$/gm)].map(([, name, value]) => [name, JSON.parse(value)]);
    const is = await firefox.run(names => {
        const branch = Services.prefs.getDefaultBranch(""), read = { 0: () => null, 32: name => branch.getStringPref(name), 64: name => branch.getIntPref(name), 128: name => branch.getBoolPref(name) };
        return { names: names.map(name => [name, read[branch.getPrefType(name)](name)]), title: document.title, rules: Object.keys(Services.policies.getActivePolicies() ?? {}),
            places: ["ProfD", "ProfLD"].map(name => Services.dirsvc.get(name, Ci.nsIFile).path) };
    }, cfg.map(([name]) => name));
    check("every setting of miracle.cfg counts", is.names, cfg);
    check("and every rule of policies.json", is.rules, Object.keys(JSON.parse(readFileSync(here("apps/browser/app/policies.json"), "utf8")).policies));
    check("it has a name of its own", is.title, "Browse");
    check("and wears nothing of Firefox's", await firefox.run(() => {
        const file = Services.dirsvc.get("XCurProcD", Ci.nsIFile), zip = Cc["@mozilla.org/libjar/zip-reader;1"].createInstance(Ci.nsIZipReader), registry = Cc["@mozilla.org/chrome/chrome-registry;1"].getService(Ci.nsIChromeRegistry);
        file.append("omni.ja");
        zip.open(file);
        const pictures = [...zip.findEntries("chrome/browser/content/branding/*")].map(name => name.split("/").pop()).filter(name => /\.(png|svg|ico)$/.test(name));
        zip.close();
        const whereIs = address => registry.convertChromeURL(Services.io.newURI(address)), isOurs = name => {
            const picture = whereIs(`chrome://branding/content/${name}`);
            return picture instanceof Ci.nsIFileURL && picture.file.leafName === "web.png" && picture.file.exists();
        };
        return [pictures.length > 0, pictures.filter(name => !isOurs(name)), whereIs("chrome://browser/skin/sidebar/firefox.svg").spec.includes("firefox.svg")];
    }), [true, [], false]);
    check("what belongs to the person, and what it can get again", is.places, [data, join(home, ".cache/miracleos/browser")]);
    check("and our part runs", existsSync(join(data, "miracle.sqlite")), true);

    // --- the parts of Firefox that we use --------------------------------------------------------------
    const files = readdirSync(here("apps/browser")).filter(name => name.endsWith(".mjs")).map(name => readFileSync(here(`apps/browser/${name}`), "utf8")).join("\n");
    const used = [...files.matchAll(/(?:const \{ ([^}]+) \} = )?\bpart\("([^"]+)"\)(?:\.(\w+))?/g)].map(([, names, address, name]) => [address, names?.split(", ") ?? [name]]);
    check("nothing is taken from Firefox in another way", files.match(/^.*(?:from|importESModule\() ?"(?:resource:\/\/(?:gre)?\/|moz-src:).*$/gm), null);
    const parts = await firefox.run(used => {
        const { part } = ChromeUtils.importESModule("resource://miracle/parts.mjs"), found = {};
        const from = address => {
            try {
                return part(address);
            } catch (error) {
                return { error: String(error) };
            }
        };
        for (const [address, names] of used)
            for (const name of names.filter(name => !(name in from(address))))
                (found.missing ??= []).push(`${name} in ${address}`);
        // As if it had moved, from each of the three places to another one.
        const usual = used.map(([address]) => address), moved = address => `resource://gre/modules/moved/${address.split("/").pop()}`;
        found.lost = usual.filter(address => from(moved(address)) !== from(address));
        found.never = from("resource://gre/modules/NeverThere.sys.mjs").error;
        return found;
    }, used);
    check("each part of Firefox that we use is there", [used.length > 11, parts.missing ?? []], [true, []]);
    check("also when it has moved", parts.lost, []);
    check("and one that is gone is missed by its name", /NeverThere/.test(parts.never), true);

    // --- the secure page first ---------------------------------------------------------------------------
    await go(`http://plain.example:${port}/secret`);
    check("it asks before it shows a page that isn't secure", [await page(), told("plain.example/secret")], ["about:httpsonlyerror", []]);
    // These pretend sites have no secure page, and somebody said yes to that.
    await firefox.run(hosts => hosts.forEach(host => Services.perms.addFromPrincipal(Services.scriptSecurityManager.createContentPrincipal(Services.io.newURI(`http://${host}`), {}), "https-only-load-insecure", 1)), LOCAL.flatMap(host => [host, `${host}:${port}`]));

    // --- what a site gets to know -----------------------------------------------------------------------------
    await go(`http://news.example:${port}/`);
    const [first] = visits.filter(({ at }) => at === "news.example/");
    check("no name of ours, and nobody may sell what it learns", [/^Mozilla\/5\.0 \(X11; Linux \w+; rv:[\d.]+\) Gecko\/20100101 Firefox\/[\d.]+$/.test(first.agent), first.never], [true, "1"]);
    check("pictures come, and trackers stay out", [told("friend.example"), told("tracker.example")], [["friend.example/photo"], []]);
    await firefox.inPage(() => document.querySelector("a").click());
    await wait(700);
    await go(`http://shop.example:${port}/typed?color=blue&fbclid=me`);
    check("a link keeps what it needs, and loses who clicked it", told("shop.example/").filter(at => !at.includes("favicon")), ["shop.example/bag?size=4", "shop.example/typed?color=blue"]);
    await firefox.run(address => ChromeUtils.importESModule("moz-src:///toolkit/components/antitracking/ContentBlockingAllowList.sys.mjs").ContentBlockingAllowList.add(gBrowser.selectedBrowser));
    await go(`http://shop.example:${port}/again`);
    check("trackers may only follow where somebody lets them", told("tracker.example"), ["tracker.example/eye"]);

    // --- the address line -----------------------------------------------------------------------------------------
    const search = [...asked].filter(host => host.includes("duckduckgo"));
    await firefox.run(async () => {
        gURLBar.focus();
        gURLBar.search("where does the sun set");
        await new Promise(over => setTimeout(over, 700));
    });
    const typing = [...asked].filter(host => host.includes("duckduckgo"));
    await firefox.run(() => gURLBar.handleCommand());
    await wait(500);
    check("nobody hears what is typed before it is sent", [search, typing, [...asked].filter(host => host.includes("duckduckgo"))], [[], [], ["duckduckgo.com"]]);

    // --- a file ---------------------------------------------------------------------------------------------------------
    await firefox.run(async address => {
        gBrowser.selectedBrowser.fixupAndLoadURIString(address, { triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}) });
        await new Promise(over => setTimeout(over, 1200));
    }, `http://shop.example:${port}/offer.html`);
    check("a file is saved, and doesn't open", [existsSync(join(home, "Downloads/offer.html")), await firefox.run(() => gBrowser.tabs.map(tab => tab.linkedBrowser.currentURI.scheme).filter(scheme => scheme === "file"))], [true, []]);

    // --- the box, and the passwords in it ----------------------------------------------------------------------------------
    check("without a box nobody asks for Bitwarden", asked.has("addons.mozilla.org"), false);
    // This box has no place for passwords yet.
    await firefox.run(() => {
        const inside = Cu.getGlobalForObject(ChromeUtils.importESModule("resource://miracle/passwords.mjs").bring), { fetch } = inside;
        inside.vault = { asked: [], isThere: false };
        inside.fetch = (address, ...rest) => String(address).includes(":8443") ? (inside.vault.asked.push(address), Promise.resolve({ ok: inside.vault.isThere })) : fetch(address, ...rest);
    });
    // Asks once more, and gives what the box was asked in all.
    const bring = isThere => firefox.run(async isThere => {
        const { bring } = ChromeUtils.importESModule("resource://miracle/passwords.mjs"), { vault } = Cu.getGlobalForObject(bring);
        vault.isThere = isThere;
        await bring(await ChromeUtils.importESModule("resource://miracle/account.mjs").signedIn()).catch(() => {});
        return vault.asked;
    }, isThere);
    mkdirSync(join(home, ".local/state/aquarius-sync"), { recursive: true });
    writeFileSync(join(home, ".local/state/aquarius-sync/session.json"), JSON.stringify({ server: `http://neo.tail1234.ts.net:${boxPort}`, token: "good" }));
    const state = await firefox.run(async () => {
        const { here } = ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync;
        await here.now();
        while (here.running)
            await new Promise(over => setTimeout(over, 20));
        return here.state;
    });
    check("it finds the box without a sign-in of its own", [state, box.rows.size > 0], ["fine", true]);
    const vault = "https://neo.tail1234.ts.net:8443";
    check("Bitwarden doesn't come before the box has a place for passwords", [await bring(false), asked.has("addons.mozilla.org")], [[`${vault}/alive`, `${vault}/alive`], false]);
    await bring(true);
    check("and then it does", asked.has("addons.mozilla.org"), true);
    const extension = join(place, "extension");
    mkdirSync(extension);
    writeFileSync(join(extension, "manifest.json"), JSON.stringify({ manifest_version: 2, name: "Pretend Bitwarden", version: "1", permissions: ["storage", "<all_urls>"], background: { scripts: ["ask.js"] }, browser_action: {}, browser_specific_settings: { gecko: { id: "{446900e4-71c2-419f-a6a7-df9c091e268b}" } } }));
    writeFileSync(join(extension, "ask.js"), `browser.storage.managed.get("environment").then(({ environment }) => fetch("http://neo.tail1234.ts.net:${port}/vault?" + environment.base));`);
    const itself = await firefox.run(async path => {
        const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs"), { id } = await AddonManager.installTemporaryAddon(await IOUtils.getFile(path));
        await new Promise(over => setTimeout(over, 1000));
        const button = CustomizableUI.getPlacementOfWidget(`${id.toLowerCase().replace(/[^a-z0-9_-]/g, "_")}-browser-action`);
        return { area: button?.area, isPrivateToo: WebExtensionPolicy.getByID(id).privateBrowsingAllowed, isOfTheSystem: Services.policies.isAddonRequiredByPolicy(id) };
    }, extension);
    check("Bitwarden knows where the passwords are, and gets there", told("neo.tail1234.ts.net/vault"), [`neo.tail1234.ts.net/vault?${vault}`]);
    check("it is in the bar and in private windows, and opens no page of its own", itself, { area: "nav-bar", isPrivateToo: true, isOfTheSystem: true });
    asked.delete("addons.mozilla.org");
    await bring(true);
    await firefox.run(async () => {
        const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
        await (await AddonManager.getAddonByID("{446900e4-71c2-419f-a6a7-df9c091e268b}")).uninstall();
    });
    await bring(true);
    check("whoever throws it out doesn't get it back", asked.has("addons.mozilla.org"), false);

    // --- who else was asked ---------------------------------------------------------------------------------------------------
    await wait(Math.max(0, 15000 - (Date.now() - began)));
    const FOR = {
        "duckduckgo.com": "the search from above", "addons.mozilla.org": "Bitwarden", "firefox.settings.services.mozilla.com": "lists of trackers and of certificates that count no more",
        "firefox-settings-attachments.cdn.mozilla.net": "the same lists", "content-signature-2.cdn.mozilla.net": "whether they really come from Mozilla",
        "safebrowsing.googleapis.com": "lists of dangerous sites", "shavar.services.mozilla.com": "lists of trackers",
        "aus5.mozilla.org": "what plays protected video", "update.googleapis.com": "what plays protected video", "ciscobinary.openh264.org": "the video in calls",
    };
    check("and nobody is told anything", [...asked].filter(host => !(host in FOR)), []);
} catch (error) {
    failed++;
    console.log(`  FAIL it broke off: ${error.stack}`);
}
const wrong = (firefox?.said ?? "").split("\n").filter(line => /MiracleOS:|\/\/miracle|miracle\.cfg/.test(line));
check("and nothing went wrong inside", wrong, []);
console.log(`  ${done - failed} of ${done} checks on our own browser passed`);
await ours.remove();
process.exit(failed ? 1 : 0);
