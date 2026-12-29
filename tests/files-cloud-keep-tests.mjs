// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/files/keep.js: does it come, does it go, and is it told right?
// =============================================================================
// "Bring it here" and "Only in your Drive", with the cards that say how far it is. And how
// what isn't here is found, counted and looked at. As in files-cloud-tests.mjs the service
// is a pretended one.
//
//   node tests/files-cloud-keep-tests.mjs
//
// It needs gjs with libsoup, dbus and gvfs. LOUD=1 shows what they all say.
// =============================================================================
import { spawn } from "node:child_process";
import fs from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

import { check, finish, hear, heard, home, put, start, tell, text } from "./files-try.mjs";
import { PretendCloud } from "./pretend-cloud.mjs";

const drive = join(home, "Miracle Drive"), pretend = await PretendCloud.start({ root: drive, runtime: process.env.AQUARIUS_SYNC_RUNTIME, store: join(process.env.MIRACLE_TRY, "store") });
const films = join(drive, "Films"), inDrive = path => join(drive, path), still = time => new Promise(done => setTimeout(done, time));
const card = (fits, what) => hear(one => one.job?.kind === "fetch" && fits(one.job), what).then(one => one.job);

pretend.put("Films/Dawn.mov", { text: "dawn" });
pretend.put("Films/Moon rise.mov", { text: "moon rise", here: false });
pretend.put("Films/Night.mov", { text: "night", here: false });
pretend.put("Films/Notes.txt", { text: "notes", here: false });
pretend.put("Films/Raw/A001.mov", { text: "a001", here: false });
pretend.put("Films/Raw/A002.mov", { text: "a002!" });
pretend.put("Story worlds/Moon map.png", { text: "map", here: false });
start();
await hear(one => one.cloud?.rows.length === 2, "Miracle Drive");
tell({ look: films });
const list = await hear(one => one.list === films, "Films"), file = name => list.files.find(one => one.name === name), moon = file("Moon rise.mov"), raw = file("Raw");

// --- bring it here ----------------------------------------------------------------------------------
pretend.holding = true;
pretend.asked.length = 0;
tell({ keep: [moon, raw], here: true });
let job = await card(one => one.state === "busy", "the card");
check("a card says how much comes", [job.id, job.number, job.word, job.all, job.done], ["fetch", 2, "things", 13, 0]);
check("the service was asked for both", pretend.asked, [["POST /keep", { ids: [moon.id], paths: [raw.path], keep: true }]]);
Object.assign(pretend.named("Films/Moon rise.mov"), { done: 5 });
pretend.changed();
job = await card(one => one.done > 0, "that some of it has come");
check("and how much has come", [job.state, job.all, job.done], ["busy", 13, 5]);
tell({ keep: [file("Night.mov")], here: true });
job = await card(one => one.number === 3, "one more");
check("one more goes into the same card", [job.state, job.all, job.done], ["busy", 18, 5]);
heard.length = 0;
Object.assign(pretend, { connected: false });
pretend.changed();
check("without a connection it waits", (await card(one => one.state === "far", "that it waits")).done, 5);
Object.assign(pretend, { connected: true });
pretend.arrive("Films/Moon rise.mov");
pretend.changed();
check("and goes on", (await card(one => one.done > 5, "that it goes on")).state, "busy");
pretend.arrive("Films/Raw");
pretend.arrive("Films/Night.mov");
pretend.changed();
job = await card(one => one.state === "done", "the end");
check("until all of it is here", [job.all, job.done, job.wrong, text(moon.path), text(join(raw.path, "A001.mov"))], [18, 18, [], "moon rise", "a001"]);

// --- the cross on the card ------------------------------------------------------------------------------
pretend.put("Films/Day/B001.mov", { text: "b001", here: false });
pretend.put("Films/Day/B002.mov", { text: "b002!", here: false });
const day = pretend.named("Films/Day");
heard.length = pretend.asked.length = 0;
tell({ keep: [{ path: inDrive("Films/Day"), id: day.id }], here: true });
await card(one => one.state === "busy", "the card");
pretend.arrive("Films/Day/B001.mov");
pretend.changed();
await card(one => one.done === 4, "the first of them");
tell({ stop: "fetch" });
await card(one => one.state === "stopped", "that it has stopped");
await still(100);
check("stopped, what has come stays and nothing more comes", [pretend.asked.at(-1), pretend.holds("Films/Day"), pretend.named("Films/Day/B002.mov").kept], [["POST /keep", { ids: [day.id], paths: [], keep: "here" }], ["B001.mov", "~B002.mov"], false]);
// One that is no longer there doesn't hold up the others.
heard.length = 0;
tell({ keep: [{ path: inDrive("Films/Day/B002.mov"), id: day.id }], here: true });
await card(one => one.state === "busy", "the card");
tell({ stop: "fetch" });
await card(one => one.state === "stopped", "that it has stopped");

// --- there isn't enough room ------------------------------------------------------------------------------
pretend.put("Films/Large.mov", { text: "large one", here: false });
Object.assign(pretend, { noRoom: true });
tell({ keep: [{ path: inDrive("Films/Large.mov"), id: pretend.named("Films/Large.mov").id }], here: true });
job = await card(one => one.state === "done", "that it doesn't fit");
check("what doesn't fit is told", [job.wrong, job.need], [[{ path: inDrive("Films/Large.mov"), why: "noRoom" }], 9]);
Object.assign(pretend, { noRoom: null, holding: false });

// --- only in the Drive ----------------------------------------------------------------------------------------
heard.length = 0;
pretend.stays = [{ path: inDrive("Films/Raw/Link"), reason: "symbolic links are not synced" }];
tell({ keep: [{ path: raw.path }, { path: inDrive("Films/Dawn.mov") }], here: false });
const leaves = await hear(one => one.leaves, "that they leave");
check("what leaves is told, and what can't", [leaves.leaves, leaves.number, leaves.word, leaves.stays], [[raw.path, inDrive("Films/Dawn.mov")], 2, "things", pretend.stays]);
const went = await hear(one => one.changed === films && one.files.some(each => each.name === "Dawn.mov" && each.away), "that it left");
check("and it stays in the list", went.gone, []);
Object.assign(pretend, { stays: [] });
tell({ keep: [{ path: inDrive("Films/Nothing.mov"), id: "nobody" }], here: false });
job = (await hear(one => one.job?.kind === "keep", "that it is gone")).job;
check("one that is gone says so", [job.state, job.wrong], ["done", [{ path: inDrive("Films/Nothing.mov"), why: "gone" }]]);

// --- it opens once it is here -----------------------------------------------------------------------------------
put(join(process.env.XDG_DATA_HOME, "applications/text-app.desktop"), "[Desktop Entry]\nType=Application\nName=Text\nExec=true %F\nMimeType=text/plain;\n");
put(join(process.env.XDG_CONFIG_HOME, "mimeapps.list"), "[Default Applications]\ntext/plain=text-app.desktop\n");
tell({ keep: [file("Notes.txt")], here: true, opens: true });
const opened = await hear(one => one.start || one.closed, "that it opens");
check("a page that isn't here comes, and then it opens", [opened.app ?? opened.closed, opened.start?.at(-1), text(file("Notes.txt").path)], ["text-app", file("Notes.txt").path, "notes"]);

// --- the way there -------------------------------------------------------------------------------------------------
heard.length = 0;
Object.assign(pretend, { says: { toSend: { files: 3, bytes: 900 }, uploading: [{ path: inDrive("Films/New.mov"), name: "New.mov", sentBytes: 300, totalBytes: 600 }] } });
pretend.changed();
await still(300);
check("a short way isn't told", heard.filter(one => one.job?.kind === "send").length, 0);
await still(1900);
Object.assign(pretend.says, { toSend: { files: 3, bytes: 700 }, uploading: [{ ...pretend.says.uploading[0], sentBytes: 500 }] });
pretend.changed();
job = (await hear(one => one.job?.kind === "send", "what is on its way there")).job;
check("a longer one is", [job.id, job.state, job.number, job.word, job.all, job.done], ["send", "busy", 3, "files", 900, 200]);
delete pretend.says;
pretend.changed();
check("until the end", (await hear(one => one.job?.kind === "send" && one.job.state === "done", "the end of it")).job.done, 200);

// --- looking for it, and how much it is --------------------------------------------------------------------------------
const find = async (words, where, more = {}) => {
    tell({ find: words, in: where, ...more });
    const files = [];
    for (let done = false; !done;) {
        const some = await hear(one => one.found === words && one.in === where, `what is called ${words}`);
        files.push(...some.files);
        ({ done } = some);
    }
    return files.map(one => `${one.path.slice(where.length + 1)}${one.away ? " (away)" : ""}`).sort();
};
check("what isn't here is found", await find("moon", drive), ["Films/Moon rise.mov", "Story worlds/Moon map.png (away)"]);
check("only in the folder where somebody looks", await find("moon", films), ["Moon rise.mov"]);
check("with all of the words", await find("MAP moon", drive), ["Story worlds/Moon map.png (away)"]);
check("and also from the outside", await find("moon map", home), ["Miracle Drive/Story worlds/Moon map.png (away)"]);
fs.symlinkSync(inDrive("Story worlds"), join(home, "Worlds"));
fs.mkdirSync(inDrive("Story worlds"), { recursive: true });
pretend.follow();
check("or through a link", await find("moon map", join(home, "Worlds")), ["Moon map.png (away)"]);
tell({ sum: [films], away: [], tag: 3 });
let sum = await hear(one => one.sum === 3, "how much it is");
check("a folder counts what isn't here", [sum.files, sum.size, sum.far], [9, 50, { files: 5, bytes: 27 }]);
tell({ sum: [moon.path], away: [{ path: inDrive("Films/Large.mov"), size: 9 }, { path: inDrive("Films/Day"), folder: true, holds: { files: 1, bytes: 5 } }], tag: 4 });
sum = await hear(one => one.sum === 4, "how much it is");
check("and so do several", [sum.files, sum.size, sum.far], [3, 23, { files: 2, bytes: 14 }]);

// --- a quick look ----------------------------------------------------------------------------------------------------------
const script = put(join(home, "look.js"), `
    import Gio from "gi://Gio";
    const object = Gio.DBusExportedObject.wrapJSObject('<node><interface name="org.gnome.NautilusPreviewer2"><method name="ShowFile"><arg type="s"/><arg type="s"/><arg type="b"/><arg type="s"/></method>'
        + '<property name="Visible" type="b" access="read"/></interface></node>', { Visible: true, ShowFile: uri => print(JSON.stringify(uri)) });
    object.export(Gio.DBus.session, "/org/gnome/NautilusPreviewer");
    Gio.DBus.session.own_name("org.gnome.NautilusPreviewer", Gio.BusNameOwnerFlags.NONE, () => print("ready"), null);
    await new Promise(() => {});
`);
const looker = spawn("gjs", ["-m", script], { stdio: ["ignore", "pipe", "inherit"] }), lines = createInterface({ input: looker.stdout })[Symbol.asyncIterator]();
await lines.next();
const shown = async (path, more) => {
    const item = pretend.has(path);
    tell({ peek: inDrive(path), id: item.id, version: item.version, size: item.size, tag: 9, ...more });
    return JSON.parse((await lines.next()).value);
};
const night = await shown("Films/Large.mov");
check("a clip plays from the Drive", [night.startsWith("http://127.0.0.1:"), night.endsWith("/Large.mov"), await (await fetch(night)).text()], [true, true, "large one"]);
const map = await shown("Story worlds/Moon map.png");
check("a picture comes into a file of its own", [map.startsWith("file:///"), text(decodeURIComponent(map.slice(7))), fs.existsSync(inDrive("Story worlds/Moon map.png"))], [true, "map", false]);
tell({ peek: inDrive("Story worlds/Huge.psd"), id: "nobody", version: "1", size: 1e9, tag: 10 });
check("one that is too large has to be brought first", await hear(one => one.unseen, "that it can't be shown"), { unseen: inDrive("Story worlds/Huge.psd"), why: "large" });
Object.assign(pretend, { connected: false });
tell({ peek: inDrive("Films/Script.txt"), id: pretend.named("Films/Notes.txt").id, version: "2", size: 5, tag: 11 });
check("and without a connection it says so", (await hear(one => one.unseen, "that it can't be shown")).why, "far");
looker.kill();
await finish();
