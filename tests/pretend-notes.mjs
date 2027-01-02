// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pretend-notes.mjs: a home of its own for the helper of Notes, and what it says
// =============================================================================
// For notes-worker-tests.mjs, notes-voice-tests.mjs and notes-typing-tests.mjs. Reading this in
// starts the test once more in a home of its own, and in a room of its own where drives can be
// pretended. There are three projects: "film" is on a drive, "cut" has a folder on this computer,
// and "talk" has none.
// =============================================================================
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// First everything gets a home of its own, also the program that keeps the Trash.
if (!process.env.MIRACLE_TRY) {
    const base = fs.mkdtempSync(join(process.env.TMPDIR || "/var/tmp", "miracle-notes-")), home = join(base, "home");
    fs.mkdirSync(home);
    const room = process.env.MIRACLE_CARD ? [] : [["unshare", "-Urm"], ["unshare", "-m"]].find(way => spawnSync(way[0], [...way.slice(1), "mount", "-t", "tmpfs", "card", base]).status === 0) ?? [];
    const [program, ...args] = [...room, "dbus-run-session", "--", process.execPath, ...process.argv.slice(1)];
    const run = spawnSync(program, args, { stdio: ["ignore", "inherit", process.env.LOUD ? "inherit" : "ignore"],
        env: { ...process.env, MIRACLE_TRY: base, HOME: home, XDG_DATA_HOME: join(home, ".local/share"), XDG_STATE_HOME: join(home, ".local/state"), XDG_CACHE_HOME: join(home, ".cache"), XDG_CONFIG_HOME: join(home, ".config"), MIRACLEOS_DRIVES: join(base, "drives") } });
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
export const base = process.env.MIRACLE_TRY, home = process.env.HOME, state = process.env.XDG_STATE_HOME;
export const drive = join(base, "drives/T7"), away = join(base, "drives/T7 on the desk"), film = join(drive, "Film"), cut = join(home, "Videos/Cut"), loose = join(home, "Documents/Notes");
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
export const pause = time => new Promise(next => setTimeout(next, time));

// Says how it went, and ends the test.
export function finish(what) {
    console.log(`  ${done - failed} of ${done} checks on ${what} passed`);
    process.exit(failed ? 1 : 0);
}

// --- the helper, and what it says ------------------------------------------------------
export let heard = [], helper = null;
let waiting = null, tags = 0;
export const known = new Map(), at = new Map();    // the notes and the places, as a window would know them
// `env` is what stands in its surroundings, like a pretend microphone, `open` is the name of the
// window's file in .unsaved, and `told` hears every line.
export function start(keys = ["film", "cut", "talk", ""], { env = {}, open = "", told = () => {} } = {}) {
    heard = [];
    known.clear();
    helper = spawn("gjs", ["-m", join(root, "apps/notes/worker.js"), open], { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, ...env } });
    helper.errors = "";
    helper.stdin.on("error", () => {});         // it was ended in the middle of it
    helper.stderr.on("data", text => helper.errors += text);
    createInterface({ input: helper.stdout }).on("line", line => {
        const one = JSON.parse(line);
        heard.push(one);
        (one.all ?? (one.gone ? one.notes : [])).forEach(each => known.set(each.note, each));
        (one.gone ?? []).forEach(each => known.delete(each));
        if (one.place !== undefined)
            at.set(one.place, one);
        told(one);
        waiting?.();
    });
    tell({ look: keys });
}
export const tell = order => helper.stdin.write(JSON.stringify(order) + "\n");
export async function hear(fits, what, time = 10000) {
    const end = Date.now() + time;
    for (;;) {
        const found = heard.findIndex(fits);
        if (found >= 0)
            return heard.splice(found, 1)[0];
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
// Asks for something, and gives its answer.
export async function ask(order) {
    const tag = ++tags;
    tell({ ...order, tag });
    return hear(one => one.tag === tag, JSON.stringify(order));
}
export const fresh = () => ask({ fresh: true });
export const make = async (key, text) => (await ask({ make: key, text })).made;
export async function read(note) {
    tell({ read: note });
    return hear(one => one.text === note, `the words of ${note}`);
}
export const keep = (note, text, was) => ask({ keep: note, text, was });
export async function end() {
    helper.stdin.end();
    const [code] = await new Promise(next => helper.on("exit", (...all) => next(all)));
    return [code, helper.errors.split("\n").filter(line => line !== "" && !/GVFS|dbus-daemon|^small pictures/.test(line))];
}
export const notesIn = key => [...known.values()].filter(one => one.note.startsWith(`${key}/`)).map(one => one.name).sort();

// --- real files --------------------------------------------------------------------------
export const put = (path, content = "x", day = "") => {
    fs.mkdirSync(dirname(path), { recursive: true });
    fs.writeFileSync(path, content);
    if (day)
        fs.utimesSync(path, new Date(day), new Date(day));
    return path;
};
export const text = path => fs.existsSync(path) ? fs.readFileSync(path, "utf8") : null;
// All that lies there, also what is hidden: nothing half may be left behind.
export const all = folder => fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true }).filter(name => !fs.statSync(join(folder, name)).isDirectory()).sort() : [];
export const binned = () => all(join(process.env.XDG_DATA_HOME, "Trash/files")).map(name => basename(name));
export const projects = {
    film: { name: "Short film", folder: film }, cut: { name: "The cut", folder: cut }, talk: { name: "Talk: ideas?" }
};
export const saveProjects = () => put(join(process.env.XDG_CONFIG_HOME, "miracleos/desktop.json"), JSON.stringify({ project: "film", projects }));
// Where the helper keeps its copy of a project on a drive.
export const desk = join(film, "Notes"), copies = join(state, "miracleos/notes"), copyOf = folder => join(copies, createHash("sha256").update(folder).digest("hex").slice(0, 12)), copy = () => join(copyOf(film), "files");
export const unplug = () => fs.renameSync(drive, away), plug = () => fs.renameSync(away, drive);

fs.mkdirSync(join(base, "drives"));
if (process.env.MIRACLE_DRIVES) {
    const [program, ...how] = process.env.MIRACLE_DRIVES.split(" ");
    fs.mkdirSync(join(base, "store"));
    check("drives like those of a Mac", spawnSync(program, [...how, join(base, "store"), join(base, "drives")]).status, 0);
    process.on("exit", () => spawnSync("umount", ["-l", join(base, "drives")]));
}
fs.mkdirSync(film, { recursive: true });
fs.mkdirSync(cut, { recursive: true });
export const isMac = fs.existsSync(join(base, "drives/t7"));
saveProjects();
