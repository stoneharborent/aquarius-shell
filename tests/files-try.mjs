// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// files-try.mjs: apps/files/worker.js, or another helper, in a home of its own
// =============================================================================
// What the tests of the helpers have in common. The one that reads this in runs again
// inside a new home folder, with a message bus of its own, and all of that is thrown
// away in the end. LOUD=1 shows what the programs say that take part, and WAIT=3 waits only
// 3 seconds for an answer.
// =============================================================================
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
if (!process.env.MIRACLE_TRY) {
    const base = fs.mkdtempSync(join(process.env.TMPDIR || "/var/tmp", "miracle-files-")), home = join(base, "home");
    fs.mkdirSync(home);
    const run = spawnSync("dbus-run-session", ["--", process.execPath, ...process.argv.slice(1)], { stdio: ["ignore", "inherit", process.env.LOUD ? "inherit" : "ignore"],
        env: { ...process.env, MIRACLE_TRY: base, HOME: home, XDG_DATA_HOME: join(home, ".local/share"), XDG_STATE_HOME: join(home, ".local/state"), XDG_CACHE_HOME: join(home, ".cache"), XDG_CONFIG_HOME: join(home, ".config"),
            AQUARIUS_SYNC_RUNTIME: join(base, "aquarius-sync"), AQUARIUS_SYNC_STATE: join(base, "aquarius-sync") } });
    // The program that keeps the Trash may still be writing something down.
    for (let n = 0; n < 20 && fs.existsSync(base); n++) {
        try {
            fs.rmSync(base, { recursive: true, force: true });
        } catch {
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
        }
    }
    if (run.error)
        console.log(`  FAIL it can't start: ${run.error.message}`);
    process.exit(run.status ?? 1);
}
export const home = process.env.HOME, film = join(home, "Film");
fs.mkdirSync(film);
// A program of the system that this computer may not have, or that isn't meant to do anything
// here. It takes the place of the real one for everything that is started from now on.
const programs = join(process.env.MIRACLE_TRY, "bin");
export function program(name, script) {
    fs.mkdirSync(programs, { recursive: true });
    fs.writeFileSync(join(programs, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
    if (!process.env.PATH.startsWith(`${programs}:`))
        process.env.PATH = `${programs}:${process.env.PATH}`;
}
process.on("uncaughtException", error => {
    console.log(`  FAIL ${error.stack}`);
    process.exit(1);
});

let failed = 0, done = 0;
export function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}

// --- the helper, and what it says ------------------------------------------------------
export const heard = [];
export let helper = null;
let waiting = null, name = "";
// `file` starts it in another way than usual.
export function start(which = "apps/files/worker.js", file = join(root, which)) {
    name = which;
    helper = spawn("gjs", ["-m", file], { stdio: ["pipe", "pipe", "pipe"] });
    helper.errors = "";
    helper.stderr.on("data", text => helper.errors += text);
    createInterface({ input: helper.stdout }).on("line", line => {
        heard.push(JSON.parse(line));
        waiting?.();
    });
    return helper;
}
export const tell = order => helper.stdin.write(JSON.stringify(order) + "\n");
// The first thing it says that fits, and that nobody waited for yet.
export async function hear(fits, what, time = (process.env.WAIT || 20) * 1000) {
    const end = Date.now() + time;
    for (;;) {
        const at = heard.findIndex(fits);
        if (at >= 0)
            return heard.splice(at, 1)[0];
        if (Date.now() > end) {
            console.log(`  FAIL nothing came: ${what}. It said last: ${heard.slice(-4).map(one => JSON.stringify(one).slice(0, 300)).join("\n    ")}\n${helper.errors}`);
            process.exit(1);
        }
        await new Promise(next => {
            waiting = next;
            setTimeout(next, 200);
        });
    }
}
export const over = one => one.job && ["done", "stopped"].includes(one.job.state);
export async function job(order) {
    heard.length = 0;                   // what it said about the ones before
    tell(order);
    const { job } = await hear(over, JSON.stringify(order));
    return job;
}
// The same for one that asks something. Gives the questions, and what came of it.
export async function asking(order, ...answers) {
    heard.length = 0;
    tell(order);
    const asked = [];
    for (const answer of answers) {
        const { ask } = await hear(one => one.ask, `a question about ${JSON.stringify(order)}`);
        asked.push(ask);
        tell({ answer: ask.id, ...answer });
    }
    return [asked, (await hear(over, JSON.stringify(order))).job];
}
// Its window goes away, and so does it.
export async function end() {
    const gone = new Promise(end => helper.on("exit", end));
    helper.stdin.end();
    check("it ends by itself", await gone, 0);
}
// The same, and then the sum of all checks.
export async function finish() {
    await end();
    if (helper.errors.replace(/small pictures of videos can't be made here\n|the quick look got stuck, and was ended\n/g, "").trim() !== "")
        console.log(helper.errors);
    console.log(`  ${done - failed} of ${done} checks on ${name} passed`);
    process.exit(failed ? 1 : 0);
}

// --- real files --------------------------------------------------------------------------
export const put = (path, content = "x", day = "2026-12-23T06:12:40Z") => {
    fs.mkdirSync(dirname(path), { recursive: true });
    fs.writeFileSync(path, content);
    fs.utimesSync(path, new Date(day), new Date(day));
    return path;
};
export const sum = path => createHash("sha256").update(fs.readFileSync(path)).digest("hex");
export const text = path => fs.existsSync(path) ? fs.readFileSync(path, "utf8") : null;
// All that lies there, also what is hidden: nothing half may be left behind.
export const all = folder => fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true }).sort() : null;
