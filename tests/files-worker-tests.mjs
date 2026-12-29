// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/files/worker.js, actually run: does every file arrive, and come back?
// =============================================================================
// It copies, moves, throws away and undoes with real files in a folder of its own,
// and then looks with other eyes (node, not gjs) at what really lies there.
//
//   node tests/files-worker-tests.mjs /dev/shm
//
// The folder at the end is on another drive, for moving between two. It needs
// gjs, dbus and gvfs (for the Trash). LOUD=1 shows what they all say. With
// MIRACLE_DRIVES="ciopfs -o use_ino" (as root) there is also a drive that falls asleep.
// =============================================================================
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// First everything gets a home of its own, also the program that keeps the Trash.
if (!process.env.MIRACLE_TRY) {
    const base = fs.mkdtempSync(join(process.env.TMPDIR || "/var/tmp", "miracle-files-")), home = join(base, "home");
    fs.mkdirSync(home);
    const run = spawnSync("dbus-run-session", ["--", process.execPath, fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: ["ignore", "inherit", process.env.LOUD ? "inherit" : "ignore"],
        env: { ...process.env, MIRACLE_TRY: base, HOME: home, XDG_DATA_HOME: join(home, ".local/share"), XDG_STATE_HOME: join(home, ".local/state"), XDG_CACHE_HOME: join(home, ".cache"), XDG_CONFIG_HOME: join(home, ".config") } });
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
const home = process.env.HOME, film = join(home, "Film"), other = process.argv[2] ? fs.mkdtempSync(join(process.argv[2], "miracle-files-")) : "";
fs.mkdirSync(film);
process.on("uncaughtException", error => {
    console.log(`  FAIL ${error.stack}`);
    process.exit(1);
});
// What is thrown away on the other drive stays in a Trash there. If it is from here, it goes too.
const bin = other && join(process.argv[2], `.Trash-${process.getuid()}`), ours = other ? [other, ...fs.existsSync(bin) ? [] : [bin]] : [];
process.on("exit", () => ours.forEach(folder => fs.rmSync(folder, { recursive: true, force: true })));

let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}

// --- the helper, and what it says ------------------------------------------------------
const heard = [];
let waiting = null, helper = null;
function start(hears = heard) {
    const one = spawn("gjs", ["-m", join(root, "apps/files/worker.js")], { stdio: ["pipe", "pipe", "pipe"] });
    one.errors = "";
    one.stderr.on("data", text => one.errors += text);
    createInterface({ input: one.stdout }).on("line", line => {
        hears.push(JSON.parse(line));
        waiting?.();
    });
    return one;
}
const tell = order => helper.stdin.write(JSON.stringify(order) + "\n");
// The first thing it says that fits, and that nobody waited for yet.
async function hear(fits, what, time = 20000) {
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
const over = one => one.job && ["done", "stopped"].includes(one.job.state);
async function job(order) {
    heard.length = 0;                   // what it said about the ones before
    tell(order);
    const { job } = await hear(over, JSON.stringify(order));
    return job;
}

// --- real files --------------------------------------------------------------------------
const put = (path, content = "x", day = "2026-12-23T06:12:40Z") => {
    fs.mkdirSync(dirname(path), { recursive: true });
    fs.writeFileSync(path, content);
    fs.utimesSync(path, new Date(day), new Date(day));
    return path;
};
const sum = path => createHash("sha256").update(fs.readFileSync(path)).digest("hex");
const text = path => fs.existsSync(path) ? fs.readFileSync(path, "utf8") : null;
// All that lies there, also what is hidden: nothing half may be left behind.
const all = folder => fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true }).sort() : null;

helper = start();
await hear(one => one.can, "that it is there");

// --- looking ----------------------------------------------------------------------------------
for (const name of ["Footage/Tower, wide.mov", "Footage/Tower, close.mov", "Footage/.hidden", "Scripts/Draft 1.fountain", "Exports/Trailer.mp4"])
    put(join(film, name));
tell({ look: join(film, "Footage") });
let list = await hear(one => one.list, "the list");
check("what is in a folder", list.files.map(file => [file.name, file.kind, file.hidden ?? false]).sort(), [[".hidden", "other", true], ["Tower, close.mov", "video", false], ["Tower, wide.mov", "video", false]]);
put(join(film, "Footage/Hands.mov"), "hands");
let changed = await hear(one => one.changed && one.files.some(file => file.size === 5), "a new file");
check("a new file is told, and only that", changed.files.map(file => file.name), ["Hands.mov"]);
fs.renameSync(join(film, "Footage/Hands.mov"), join(film, "Footage/Hand.mov"));
changed = await hear(one => one.changed && one.gone.length > 0, "a new name");
check("a new name", [changed.gone.map(path => path.split("/").pop()), changed.files.map(file => file.name)], [["Hands.mov"], ["Hand.mov"]]);
// Something that is being written has no picture yet. It says so until it is closed.
const slow = fs.openSync(join(film, "Footage/Hand.mov"), "a");
for (let n = 0; n < 8; n++) {
    fs.writeSync(slow, "more");
    await new Promise(next => setTimeout(next, 200));
}
changed = await hear(one => one.changed && one.files.some(file => file.writing), "a file that is being written");
heard.length = 0;
fs.closeSync(slow);
changed = await hear(one => one.changed, "a file that is written");
check("it is written now", changed.files.map(file => [file.name, file.size, file.writing ?? false]), [["Hand.mov", 37, false]]);
tell({ inside: film });
const rows = await hear(one => one.inside, "the folders of the project");
check("the folders of a project", rows.rows.map(row => [row.name, row.count]), [["Footage", 3], ["Scripts", 1], ["Exports", 1]]);
tell({ find: "tower CLOSE", in: film });
const found = await hear(one => one.found && one.done, "what was found");
check("finding", found.files.map(file => file.name), ["Tower, close.mov"]);
tell({ sum: [film], tag: 7 });
const size = await hear(one => one.sum === 7, "a sum");
check("how much it is", [size.files, size.folders, size.size], [6, 4, 42]);
tell({ look: join(film, "Nowhere") });
check("a folder that isn't there", (await hear(one => one.list?.endsWith("Nowhere"), "a wrong list")).wrong, "gone");
tell({ look: join(film, "Footage/Hand.mov") });
check("a file isn't a folder", (await hear(one => one.list?.endsWith("Hand.mov"), "a list of a file")).wrong, "file");

// --- a quick look ----------------------------------------------------------------------------------
// A pretend one of GNOME's program for it. `last` is what ShowFile got with GNOME 50.
async function looker(last, does) {
    const script = put(join(home, "look.js"), `
        import Gio from "gi://Gio";
        import GLib from "gi://GLib";
        const said = (name, type, value) => object.emit_signal(name, new GLib.Variant(type, [value]));
        const object = Gio.DBusExportedObject.wrapJSObject('<node><interface name="org.gnome.NautilusPreviewer2"><method name="ShowFile"><arg type="s"/><arg type="s"/><arg type="b"/>${last}</method><method name="Close"/>'
            + '<property name="ParentHandle" type="s" access="read"/><property name="Visible" type="b" access="read"/><signal name="SelectionEvent"><arg type="u"/></signal><signal name="Trash"><arg type="s"/></signal></interface></node>', {
            ParentHandle: "", Visible: true,
            ShowFile(uri, handle, closes) {
                print(JSON.stringify([uri.split("/").pop(), closes]));
                ${does}
            },
            Close() {
                print('"closing"');
                GLib.usleep(60000000);
            },
        });
        object.export(Gio.DBus.session, "/org/gnome/NautilusPreviewer");
        Gio.DBus.session.own_name("org.gnome.NautilusPreviewer", Gio.BusNameOwnerFlags.NONE, () => print("ready"), null);
        await new Promise(() => {});
    `);
    const program = spawn("gjs", ["-m", script], { stdio: ["ignore", "pipe", "inherit"] }), lines = createInterface({ input: program.stdout })[Symbol.asyncIterator]();
    const gone = new Promise(end => program.on("exit", (code, signal) => end(signal)));
    await lines.next();
    return { program, gone, line: async () => JSON.parse((await lines.next()).value) };
}
// It asks for the clip on the right, throws two away, and then it is shown for somebody else.
async function look(last, order) {
    const it = await looker(last, `said("SelectionEvent", "(u)", 5);
        said("Trash", "(s)", "file:///somewhere/else.mov");
        said("Trash", "(s)", uri);
        object.emit_property_changed("ParentHandle", new GLib.Variant("s", "wayland:1"));
        setTimeout(() => said("SelectionEvent", "(u)", 4), 300);`);
    heard.length = 0;
    tell(order);
    const asked = await it.line();
    await new Promise(next => setTimeout(next, 900));
    it.program.kill();
    await it.gone;
    return [asked, heard.filter(one => one.step).map(one => [one.step, one.tag])];
}
const wide = join(film, "Footage/Tower, wide.mov");
check("a quick look, and what it wants", await look('<arg type="s"/>', { peek: wide, tag: 5 }), [["Tower,%20wide.mov", true], [["right", 5], ["trash", 5]]]);
check("the same with an older one", await look("", { peek: wide, stays: true, tag: 6 }), [["Tower,%20wide.mov", false], [["right", 6], ["trash", 6]]]);

// --- opening ---------------------------------------------------------------------------------------
// It asks for a program and doesn't start one itself: they would all go down together.
async function opening(id, line) {
    const entry = put(join(process.env.XDG_DATA_HOME, "applications", `${id}.desktop`), `[Desktop Entry]\nType=Application\nName=Player\nExec=${line}\n`);
    let said = {};
    // A busy computer hears of a new app a moment later.
    for (let tries = 0; tries < 20 && !said.start; tries++) {
        await new Promise(next => setTimeout(next, tries === 0 ? 0 : 200));
        tell({ open: [wide, join(film, "Exports/Trailer.mp4")], app: `${id}.desktop` });
        said = await hear(one => one.start || one.closed, `what opens it with ${id}`);
    }
    return [said.app, said.start.map(word => word === entry ? "its icon" : word.replace(film, ""))];
}
check("two clips and one app", await opening("some-player", "true %F"), ["some-player", ["gio", "launch", "its icon", "/Footage/Tower, wide.mov", "/Exports/Trailer.mp4"]]);
check("an app that doesn't say it takes files", await opening("our-player", "true"), ["our-player", ["true", "/Footage/Tower, wide.mov", "/Exports/Trailer.mp4"]]);

// --- where a clip is used ------------------------------------------------------------------------
const uses = async () => {
    tell({ used: join(film, "Footage/Tower, wide.mov"), in: film });
    return (await hear(one => one.used, "where it is used")).in;
};
check("in no edit yet", await uses(), []);
put(join(film, "Exports/Rough cut 3.fcpxml"), `<asset src="file:///Film/Footage/Tower,%20wide.mov"/>`);
put(join(film, "Exports/Other.edl"), "* FROM CLIP NAME: Hand.mov");
check("in an edit of another app", await uses(), ["Rough cut 3"]);
const editor = join(home, ".openchatcut"), projects = [{ id: "p1", name: "Older", updatedAt: 1 }, { id: "p2", name: "Newer", updatedAt: 2 }, { id: "p3", name: "Thrown away", updatedAt: 3, deletedAt: 4 }, { id: "p4", name: "Without it", updatedAt: 5 }];
const project = one => JSON.stringify({ assets: [{ name: one.id === "p4" ? "Hand.mov" : "Tower, wide.mov" }] });
put(join(editor, "project-store-v1/projects.json"), JSON.stringify(projects));
for (const one of projects)
    put(join(editor, `project-store-v1/project%3A${one.id}.json`), project(one));
check("in our Editor", await uses(), ["Newer", "Older", "Rough cut 3"]);
// Newer versions of it keep them in a database, and somebody can say where.
const elsewhere = join(home, "Edits");
fs.mkdirSync(elsewhere);
put(join(editor, "data-dir.json"), JSON.stringify({ version: 1, dataDir: "~/Edits" }));
const made = spawnSync("python3", ["-c", `import json, sqlite3, sys
db = sqlite3.connect(sys.argv[1])
db.execute("CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)")
db.executemany("INSERT INTO kv VALUES (?, ?)", json.loads(sys.argv[2]))
db.commit()`, join(elsewhere, "project-store-v1.sqlite3"), JSON.stringify([["projects", JSON.stringify(projects.slice(1))], ...projects.slice(1).map(one => [`project:${one.id}`, project(one)])])]);
check("in its database", [made.status, await uses()], [0, ["Newer", "Rough cut 3"]]);
for (const name of ["Rough cut 3.fcpxml", "Other.edl"])
    fs.rmSync(join(film, "Exports", name));

// --- copying --------------------------------------------------------------------------------------
const clip = put(join(film, "Footage/Long.mov"), randomBytes(30e6), "2026-12-20T18:00:00Z");
const print = sum(clip);
let one = await job({ copy: [clip], to: join(film, "Exports") });
check("a copy is the same", [one.state, sum(join(film, "Exports/Long.mov")) === print, all(join(film, "Exports"))], ["done", true, ["Long.mov", "Trailer.mp4"]]);
check("and as old", fs.statSync(join(film, "Exports/Long.mov")).mtimeMs, fs.statSync(clip).mtimeMs);
check("it says what is new", one.made, [join(film, "Exports/Long.mov")]);
check("and what it was", [one.number, one.word, one.first], [1, "clips", "Long"]);
one = await job({ copy: [clip], to: join(film, "Footage") });
check("one more in the same folder", sum(join(film, "Footage/Long 2.mov")), print);
await job({ copy: [clip], to: join(film, "Footage"), twin: "%1 copy" });
check("it says that it is a copy", sum(join(film, "Footage/Long copy.mov")), print);
fs.rmSync(join(film, "Footage/Long copy.mov"));
await job({ copy: [join(film, "Footage"), join(film, "Scripts")], to: join(film, "Exports") });
check("whole folders, also what is hidden", all(join(film, "Exports/Footage")), all(join(film, "Footage")));
one = await job({ copy: [film], to: join(film, "Exports") });
check("a folder doesn't go into itself", [one.wrong[0].why, fs.existsSync(join(film, "Exports/Film"))], ["inside", false]);
one = await job({ copy: [join(film, "gone.mov")], to: join(film, "Exports") });
check("something that is gone", one.wrong.map(each => each.why), ["gone"]);

// --- the same name -----------------------------------------------------------------------------------
const a = join(home, "a"), b = join(home, "b");
for (const name of ["one.txt", "two.txt", "three.txt"]) {
    put(join(a, name), "new");
    put(join(b, name), "old");
}
let asked = [];
async function clash(order, ...answers) {
    heard.length = 0;
    asked = [];
    tell(order);
    for (const how of answers) {
        const { ask } = await hear(each => each.ask, "a question");
        asked.push([ask.name, ask.alike]);
        tell({ answer: ask.id, ...how });
    }
    return (await hear(over, "the end of a clash")).job;
}
await clash({ copy: ["one.txt", "two.txt", "three.txt"].map(name => join(a, name)), to: b }, { how: "skip" }, { how: "both" }, { how: "replace" });
check("skip, both and replace", ["one.txt", "two.txt", "two 2.txt", "three.txt"].map(name => text(join(b, name))), ["old", "old", "new", "new"]);
tell({ back: "undo" });
await hear(over, "undo");
check("undoing brings back the one that was replaced", [all(b), text(join(b, "three.txt"))], [["one.txt", "three.txt", "two.txt"], "old"]);
tell({ back: "redo" });
await hear(over, "redo");
check("and doing it again", ["one.txt", "two.txt", "two 2.txt", "three.txt"].map(name => text(join(b, name))), ["old", "old", "new", "new"]);
tell({ back: "undo" });
await hear(over, "undo again");
await clash({ copy: ["one.txt", "two.txt", "three.txt"].map(name => join(a, name)), to: b }, { how: "both", all: true });
check("the same answer for all", all(b), ["one 2.txt", "one.txt", "three 2.txt", "three.txt", "two 2.txt", "two.txt"]);
one = await clash({ copy: ["one.txt", "two.txt"].map(name => join(a, name)), to: b }, { how: "stop" });
check("stopping at the question", [one.state, all(b).length], ["stopped", 6]);

// The same card once more. Two clips are there already, the third is a new one with an old
// name, and the fourth is new. Cards count the time in steps of two seconds.
const shelf = join(home, "shelf"), again = join(home, "again"), noon = 1798300800;
for (const [folder, name, what, when] of [[shelf, "1.mov", "same", noon], [shelf, "2.mov", "same", noon + 1], [shelf, "3.mov", "old", noon],
    [again, "1.mov", "same", noon], [again, "2.mov", "same", noon], [again, "3.mov", "new", noon + 60], [again, "4.mov", "new", noon]]) {
    put(join(folder, name), what);
    fs.utimesSync(join(folder, name), when, when);
}
const card4 = ["1.mov", "2.mov", "3.mov", "4.mov"].map(name => join(again, name));
one = await clash({ copy: card4, to: shelf }, { how: "skip", all: true }, { how: "both" });
check("a card that is copied again: once for what looks the same, and still for a new clip with an old name",
    [asked, all(shelf), text(join(shelf, "3 2.mov"))], [[["1.mov", true], ["3.mov", false]], ["1.mov", "2.mov", "3 2.mov", "3.mov", "4.mov"], "new"]);
check("and only what is new is counted", [one.number, one.skipped, one.first], [2, 2, "3"]);
one = await clash({ copy: card4, to: shelf }, { how: "skip", all: true }, { how: "skip" });
check("nothing new on it", [one.state, one.number, one.skipped, all(shelf).length], ["done", 0, 4, 5]);
one = await clash({ copy: [card4[2], card4[0]], to: shelf }, { how: "replace", all: true });
check("an answer for all of them is for all of them", [asked, one.number, text(join(shelf, "3.mov"))], [[["3.mov", false]], 2, "new"]);

// Two folders that become one.
const day = join(home, "day"), card = join(home, "card/day");
put(join(day, "1.mov"), "old");
put(join(card, "1.mov"), "new");
put(join(card, "2.mov"), "new");
put(join(card, "more/3.mov"), "new");
put(join(day, "sound/1.wav"), "old");
put(join(card, "sound/2.wav"), "new");
await clash({ move: [card], to: home }, { how: "replace" }, { how: "both" });
check("two folders become one, and the folders in them too", [all(day), text(join(day, "1.mov")), fs.existsSync(card)],
    [["1 2.mov", "1.mov", "2.mov", "more", "more/3.mov", "sound", "sound/1.wav", "sound/2.wav"], "old", false]);
tell({ back: "undo" });
await hear(over, "undo a move");
check("and two again", [all(day), all(card)], [["1.mov", "sound", "sound/1.wav"], ["1.mov", "2.mov", "more", "more/3.mov", "sound", "sound/2.wav"]]);

// --- moving, names, the Trash ----------------------------------------------------------------------------
one = await job({ move: [join(film, "Footage/Long 2.mov")], to: join(film, "Scripts") });
tell({ move: [join(film, "Scripts/Long 2.mov")], to: join(film, "Scripts") });
check("moving", [fs.existsSync(join(film, "Footage/Long 2.mov")), sum(join(film, "Scripts/Long 2.mov")) === print], [false, true]);
tell({ rename: join(film, "Scripts/Long 2.mov"), name: "Draft 1.fountain", tag: 1 });
check("a name that is taken", (await hear(each => each.taken, "taken")).taken, "Draft 1.fountain");
await hear(over, "the end of that");
tell({ rename: join(film, "Scripts/Long 2.mov"), name: "Élan.mov", tag: 2 });
check("a new name", (await hear(each => each.renamed, "renamed")).renamed[1], join(film, "Scripts/Élan.mov"));
await hear(over, "the end of that");
tell({ make: "New folder", in: film, tag: 3 });
await hear(each => each.made && each.tag === 3, "a folder");
await hear(over, "the end of that");
tell({ make: "New folder", in: film, tag: 4 });
check("two new folders", (await hear(each => each.made && each.tag === 4, "another folder")).made, join(film, "New folder 2"));
await hear(over, "the end of that");

one = await job({ trash: [join(film, "Footage/Long.mov"), join(film, "Scripts")] });
check("into the Trash", [one.wrong, all(film).filter(name => /^(Scripts|Footage)/.test(name))], [[], ["Footage", "Footage/.hidden", "Footage/Hand.mov", "Footage/Tower, close.mov", "Footage/Tower, wide.mov"]]);
// What lies in it. It may be told a moment later, as a change.
async function lying(path) {
    const fits = file => file.from === path;
    tell({ look: "trash:///" });
    const said = await hear(each => (each.list ?? each.changed) === "trash:///" && each.files.some(fits), `${path} in the Trash`);
    tell({ leave: "trash:///" });
    return said.files.filter(fits).sort((x, y) => y.changed - x.changed)[0];
}
const lies = await lying(clip), script = await lying(join(film, "Scripts"));
check("what lies in it, and where it was", [lies.name, lies.path.startsWith("trash:///"), sum(lies.real) === print, script.folder], ["Long.mov", true, true, true]);
tell({ back: "undo" });
await hear(over, "undo the Trash");
check("back out of it", [sum(clip) === print, all(join(film, "Scripts"))], [true, ["Draft 1.fountain", "Élan.mov"]]);
fs.rmSync(join(film, "Scripts/Élan.mov"));
await job({ trash: [clip] });
fs.renameSync(join(film, "Footage"), join(film, "Moved"));
heard.length = 0;
await job({ bring: [(await lying(clip)).path] });
check("its folder is made again", sum(clip), print);
one = await job({ delete: [join(film, "Moved"), join(film, "New folder")] });
check("gone for good, with all that is in it", [one.wrong, all(film).filter(name => /^(Moved|New folder$)/.test(name))], [[], []]);
await job({ empty: true });
tell({ look: join(home, ".local/share/Trash/files") });
check("an empty Trash", all(join(home, ".local/share/Trash/files")), []);

// --- stopping in the middle -----------------------------------------------------------------------------------
const large = put(join(home, "Large.mov"), "");
fs.truncateSync(large, 6e9);                                        // takes no room
if (other) {
    heard.length = 0;
    tell({ copy: [large], to: other });
    const going = await hear(each => each.job?.state === "busy" && each.job.done > 0, "a large copy");
    tell({ stop: going.job.id });
    one = (await hear(over, "stopping")).job;
    check("a copy that is stopped leaves nothing", [one.state, all(other), fs.existsSync(large)], ["stopped", [], true]);

    // The same, but it was to replace another one.
    put(join(other, "Large.mov"), "the old one");
    heard.length = 0;
    tell({ copy: [large], to: other });
    tell({ answer: (await hear(each => each.ask, "a question about the large one")).ask.id, how: "replace" });
    tell({ stop: (await hear(each => each.job?.state === "busy" && each.job.done > 0, "a large copy that replaces")).job.id });
    one = (await hear(over, "stopping that")).job;
    check("and the old one is still there", [one.state, all(other), text(join(other, "Large.mov"))], ["stopped", ["Large.mov"], "the old one"]);
    fs.rmSync(join(other, "Large.mov"));

    // The helper falls over in the middle of it.
    heard.length = 0;
    tell({ copy: [large], to: other });
    await hear(each => each.job?.state === "busy" && each.job.done > 0, "a large copy again");
    helper.kill("SIGKILL");
    check("then something half is left, but not under its name", all(other).map(name => /^\.miracle-.{8}\.part$/.test(name)), [true]);
    put(join(other, ".miracle-0a1b2c3d.old.Tower.mov"), "was put aside");
    heard.length = 0;
    helper = start();
    await hear(each => each.can, "the next start");
    for (let n = 0; n < 50 && all(other).length !== 1; n++)
        await new Promise(next => setTimeout(next, 100));
    check("the next start tidies up", [all(other), text(join(other, "Tower.mov"))], [["Tower.mov"], "was put aside"]);
    fs.rmSync(join(other, "Tower.mov"));

    // Somebody pulls the drive out, and plugs it in again later.
    const stick = join(other, "Stick"), reel = join(home, "Card");
    const pull = async (order, folder) => {
        heard.length = 0;
        tell(order);
        await hear(each => each.job?.state === "busy" && each.job.done > 0, "a copy to a drive");
        fs.renameSync(folder, `${folder} away`);
        const { job } = await hear(over, "the end without a drive");
        return [job.wrong.map(each => each.why), job.pulled];
    };
    fs.mkdirSync(stick);
    check("the drive goes", await pull({ copy: [large], to: stick }, stick), [["unplugged"], { name: "Stick", to: true }]);
    check("what was half done is still on it", [all(`${stick} away`).map(name => /^\.miracle-.{8}\.part$/.test(name)), fs.existsSync(stick)], [[true], false]);
    fs.renameSync(`${stick} away`, stick);
    helper.stdin.end();
    await new Promise(end => helper.on("exit", end));
    helper = start();
    await hear(each => each.can, "a start with the drive back");
    for (let n = 0; n < 50 && all(stick).length > 0; n++)
        await new Promise(next => setTimeout(next, 100));
    check("and goes once the drive is back", all(stick), []);
    fs.mkdirSync(reel);
    fs.renameSync(large, join(reel, "1.mov"));
    put(join(reel, "2.mov"));
    check("the card goes", await pull({ copy: [join(reel, "1.mov"), join(reel, "2.mov")], to: stick }, reel), [["unplugged"], { name: "Card", to: false }]);
    check("then nothing half is left behind", all(stick), []);
    fs.rmSync(`${reel} away`, { recursive: true });
    fs.rmSync(stick, { recursive: true });
}
fs.rmSync(large, { force: true });

// --- a quick look that has a lot to do first, and then gets stuck while it closes ------------------
// Only the second is a reason to end it. Everything below goes on meanwhile.
const stuck = await looker("", "setTimeout(() => { for (const end = Date.now() + 6500; Date.now() < end;); }, 100);");
tell({ peek: join(film, "Footage/Tower, wide.mov"), tag: 7 });
await stuck.line();
const closing = new Promise(next => setTimeout(next, 7500)).then(() => {
    tell({ unpeek: true });
    return stuck.line();
}).catch(() => "ended while it was busy");

// --- between two drives ----------------------------------------------------------------------------------------
if (other) {
    const reel = join(home, "Reel");
    for (let n = 1; n <= 30; n++)
        put(join(reel, `Day ${n % 3}/Clip ${n}.mov`), randomBytes(200000 + n), "2026-12-21T09:00:00Z");
    fs.symlinkSync("Clip 1.mov", join(reel, "Day 1/link.mov"));
    const before = all(reel).filter(name => /Clip/.test(name)).map(name => [name, sum(join(reel, name))]);
    one = await job({ move: [reel], to: other });
    check("moving to another drive", [one.wrong, fs.existsSync(reel), before.every(([name, print]) => sum(join(other, "Reel", name)) === print), all(join(other, "Reel")).length], [[], false, true, 34]);
    check("folders keep their day", fs.statSync(join(other, "Reel/Day 1/Clip 1.mov")).mtime.toISOString(), "2026-12-21T09:00:00.000Z");
    check("a link stays a link", fs.readlinkSync(join(other, "Reel/Day 1/link.mov")), "Clip 1.mov");
    tell({ back: "undo" });
    one = (await hear(over, "undo between drives")).job;
    check("and all of it back", [one.wrong, all(other), before.every(([name, print]) => sum(join(reel, name)) === print)], [[], [], true]);
    // Only what arrived may go away.
    fs.chmodSync(join(reel, "Day 2/Clip 2.mov"), 0);
    if (process.getuid() !== 0) {
        one = await job({ move: [reel], to: other });
        check("what couldn't be read stays, and its folder", [one.wrong.map(each => each.why), all(reel)], [["closed"], ["Day 2", "Day 2/Clip 2.mov"]]);
    }
    // Somebody saves a script again while the rest of its folder is still on the way.
    const work = join(home, "Work"), drafts = ["Draft 1.fountain", "Draft 2.fountain", "More/Draft 3.fountain", "More/Draft 4.fountain"];
    drafts.forEach(name => put(join(work, name), randomBytes(4e6)));
    heard.length = 0;
    tell({ move: [work], to: other });
    let early;
    while (!(early = drafts.find(name => fs.existsSync(join(other, "Work", name)))))
        await new Promise(setImmediate);
    helper.kill("SIGSTOP");
    fs.writeFileSync(join(work, early), "the newest words");
    helper.kill("SIGCONT");
    one = (await hear(over, "a script that is saved on the way")).job;
    check("what is saved again on the way stays, and nothing else",
        [one.wrong, all(work).filter(name => name !== "More"), all(join(other, "Work")).length], [[{ path: join(work, early), why: "newer" }], [early], 5]);
    tell({ back: "undo" });
    const rest = (await hear(each => each.cannot, "a question about what is left there")).cannot;
    one = (await hear(over, "undo a part of a folder")).job;
    check("and going back brings the rest", [one.wrong, all(work), text(join(work, early))], [[], [...drafts, "More"].sort(), "the newest words"]);
    check("what is left on a drive without a Trash is asked about", [rest, all(join(other, "Work"))], [[join(other, "Work")], early.startsWith("More") ? ["More", early] : [early, "More"]]);
    fs.rmSync(join(other, "Work"), { recursive: true });
    tell({ drop: [put(join(home, "drop.txt"))], to: other });
    await hear(over, "letting go on another drive");
    check("letting go on another drive copies", [fs.existsSync(join(home, "drop.txt")), fs.existsSync(join(other, "drop.txt"))], [true, true]);
}
tell({ drop: [put(join(home, "drop.txt"))], to: film });
await hear(over, "letting go on the same drive");
check("letting go on the same drive moves", [fs.existsSync(join(home, "drop.txt")), fs.existsSync(join(film, "drop.txt"))], [false, true]);

// Control is only known to the engine, and it is let go together with the button.
const keys = join(home, "engine.mjs"), pressed = join(home, "pressed");
fs.writeFileSync(keys, `
    import Gio from "gi://Gio";
    import GLib from "gi://GLib";
    const engine = Gio.DBusExportedObject.wrapJSObject('<node><interface name="io.github.stoneharborent.Miracle.Pictures"><method name="Under"><arg type="s" direction="out"/></method></interface></node>', {
        Under: () => JSON.stringify({ app: "", held: true, control: GLib.file_test(ARGV[0], GLib.FileTest.EXISTS) }),
    });
    engine.export(Gio.DBus.session, "/io/github/stoneharborent/Miracle/Pictures");
    Gio.DBus.session.own_name("org.gnome.Shell", Gio.BusNameOwnerFlags.NONE, () => print("ready"), null);
    await new Promise(() => {});
`);
const engine = spawn("gjs", ["-m", keys, pressed], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise(ready => engine.stdout.once("data", ready));
const still = time => new Promise(next => setTimeout(next, time));
// Files are pulled along, Control is pressed on the way, and one of the two is let go first.
async function pull(name, letGo) {
    const from = put(join(home, name));
    tell({ pulled: true });
    await still(300);
    put(pressed);
    await still(500);
    await letGo(() => tell({ drop: [from], to: film, twin: "%1 copy" }), () => fs.rmSync(pressed));
    tell({ pulled: false });
    await hear(over, name);
    return [fs.existsSync(from), fs.existsSync(join(film, name))];
}
check("Control means a copy, also when it is let go right after the button", await pull("both.txt", (drop, letGo) => {
    letGo();
    drop();
}), [true, true]);
check("but not when it was let go before", await pull("before.txt", async (drop, letGo) => {
    letGo();
    await still(500);
    drop();
}), [false, true]);
engine.kill();

check("a quick look may take its time", await closing, "closing");
check("but one that is stuck is ended", await Promise.race([stuck.gone, new Promise(late => setTimeout(late, 15000, "still there"))]), "SIGKILL");

// --- a drive that is asleep ----------------------------------------------------------------------------------------------
// A big one needs up to ten seconds to wake up. Only one that is a program of its own can do that
// here, because that can be stopped. Until it goes on, whoever asks this drive hangs as well, so
// nobody in here may do that.
if (process.env.MIRACLE_DRIVES) {
    const [program, ...how] = process.env.MIRACLE_DRIVES.split(" "), drive = join(home, "drives/t7"), store = join(home, "store");
    const hold = how => spawnSync("pkill", [`-${how}`, "-f", `${program}.*${drive}`]), footage = join(drive, "film/footage"), named = list => list.files.map(file => file.name);
    fs.mkdirSync(drive, { recursive: true });
    put(join(store, "film/footage/tower.mov"));
    spawnSync(program, [...how, store, drive]);
    hold("STOP");
    process.on("exit", () => spawnSync("umount", ["-l", drive]));

    // Files is opened at that moment. The program that keeps the Trash looks for one on every drive.
    const second = [], other = start(second), says = async fits => {
        for (let n = 0; n < 50; n++, await still(100))
            if (second.some(fits))
                return second.find(fits);
        return null;
    };
    other.stdin.write(`${JSON.stringify({ look: film })}\n`);
    check("Files starts while a drive is asleep", [(await says(one => one.list === film))?.wrong, (await says(one => one.places))?.places.drives.map(one => [one.folder, one.size])], [undefined, [[drive, 0]]]);

    const since = Date.now();
    tell({ look: footage });
    check("and the other folders don't wait for it", [(await job({ make: "Meanwhile", in: film, tag: 7 })).state, Date.now() - since < 1000], ["done", true]);
    const slow = await hear(one => one.list === footage, "a word about it");
    check("the window hears why there is nothing to see yet", [slow.files, slow.more, slow.wrong], [[], true, "slow"]);
    hold("CONT");
    check("once it is awake, everything is there", [named(await hear(one => one.list === footage && !one.more, "its files")), (await says(one => one.places?.drives[0]?.size > 0)) !== null], [["tower.mov"], true]);
    other.stdin.end();

    // It falls asleep again, and gets a file meanwhile. This one forgets after a second what it was told.
    await still(1200);
    hold("STOP");
    heard.length = 0;
    tell({ copy: [put(join(film, "hands.mov"), "hands")], to: footage });
    tell({ make: "Meanwhile 2", in: film, tag: 8 });
    check("nor does a new folder", (await hear(one => one.job?.kind === "make" && over(one), "the new folder")).job.state, "done");
    hold("CONT");
    check("and the copy arrives", [(await hear(one => one.job?.kind === "copy" && over(one), "the copy")).job.state, text(join(footage, "hands.mov"))], ["done", "hands"]);
    tell({ leave: footage });
}

// --- the end ---------------------------------------------------------------------------------------------------------
const left = join(home, ".local/state/miracleos/files-unfinished.json");
check("nothing is noted as unfinished", fs.existsSync(left), false);
helper.stdin.end();
const code = await new Promise(end => helper.on("exit", end));
check("it ends by itself", code, 0);
if (helper.errors.replace(/small pictures of videos can't be made here\n|the quick look got stuck, and was ended\n/g, "").trim() !== "")
    console.log(helper.errors);

console.log(`  ${done - failed} of ${done} checks on apps/files/worker.js passed`);
process.exit(failed ? 1 : 0);
