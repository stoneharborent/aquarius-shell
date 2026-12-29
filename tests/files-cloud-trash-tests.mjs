// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/files/jobs.js: the Trash and going back, for what lies in Miracle Drive
// =============================================================================
// With the folder of Miracle Drive in the home folder, GNOME puts things into the Trash. In
// MiracleOS that folder is a part of the disk by itself, and there GNOME refuses to, so the
// service does it. For people both have to be the same, so the same checks run for both.
// As in files-cloud-tests.mjs the service is a pretended one.
//
//   node tests/files-cloud-trash-tests.mjs             the folder lies in the home folder
//   node tests/files-cloud-trash-tests.mjs /dev/shm    here, on a disk without a Trash of its own
//
// It needs gjs with libsoup, dbus and gvfs. LOUD=1 shows what they all say.
// =============================================================================
import fs from "node:fs";
import { join } from "node:path";

import { all, asking, check, film, finish, hear, heard, home, job, put, start, tell, text } from "./files-try.mjs";
import { PretendCloud } from "./pretend-cloud.mjs";

const elsewhere = process.argv[2] ? fs.mkdtempSync(join(process.argv[2], "miracle-drive-")) : "";
process.on("exit", () => elsewhere && fs.rmSync(elsewhere, { recursive: true, force: true }));
const drive = join(elsewhere || home, "Miracle Drive"), pretend = await PretendCloud.start({ root: drive, runtime: process.env.AQUARIUS_SYNC_RUNTIME, store: join(process.env.MIRACLE_TRY, "store") });
const inDrive = path => join(drive, path), inFilm = path => join(film, path), rubbish = join(home, ".local/share/Trash"), still = time => new Promise(done => setTimeout(done, time));
const has = path => pretend.has(path), holds = path => pretend.holds(path), cost = work => pretend.cost(work), fine = job => [job.state, job.wrong], DONE = ["done", []];
const cannot = () => hear(one => one.cannot, "a question about what has no Trash");
// What the service was asked to throw away. With a Trash of GNOME's own that is nothing.
const by = (...paths) => elsewhere ? [["POST /trash", { paths: paths.map(inDrive) }]] : [];
const without = asked => asked.filter(([what]) => what !== "GET /item");
const binned = () => all(join(rubbish, "files")) ?? [], notes = () => all(join(rubbish, "info")) ?? [], day = path => fs.statSync(path).mtimeMs;
// It takes the Trash a moment to notice what was thrown away.
const empty = async () => {
    for (let n = 0; n < 40 && binned().length > 0; n++, await still(50))
        await job({ empty: true });
};

pretend.put("Films/Dawn.mov", { text: "dawn", day: "2026-12-20T06:12:40.250Z" });
pretend.put("Films/Moon rise.mov", { text: "moon rise", here: false });
pretend.put("Films/Rough/C001.mov", { text: "c001" });
pretend.put("Films/Rough/Sound/C001.wav", { text: "sound" });
pretend.put("Films/Raw/A001.mov", { text: "a001", here: false });
pretend.put("Films/Raw/A002.mov", { text: "a002!" });
pretend.put("Films/Raw/Sound/A002.wav", { text: "a sound" });
start();
await hear(one => one.cloud?.rows.length === 1, "Miracle Drive");
const before = holds("Films");

// --- away, and back again ------------------------------------------------------------------------------
heard.length = 0;
let [ended, , asked] = await cost(() => job({ trash: [inDrive("Films/Dawn.mov"), inDrive("Films/Rough")] }));
check("what is here goes to the Trash", [fine(ended), ended.number, binned()], [DONE, 2, ["Dawn.mov", "Rough", "Rough/C001.mov", "Rough/Sound", "Rough/Sound/C001.wav"]]);
check("all of it in one go, by whoever can", asked, by("Films/Dawn.mov", "Films/Rough"));
check("it goes from all other devices, and somebody hears so", [ended.shared, ended.partly, holds("Films")], [true, false, before.filter(name => !/Dawn|Rough/.test(name))]);
check("nobody is asked about that", heard.some(one => one.cannot), false);
ended = await job({ back: "undo" });
check("going back brings all of it", [fine(ended), holds("Films"), text(inDrive("Films/Dawn.mov")), text(inDrive("Films/Rough/Sound/C001.wav"))], [DONE, before, "dawn", "sound"]);
check("with the day that it was filmed", day(inDrive("Films/Dawn.mov")), Date.parse("2026-12-20T06:12:40.250Z"));
check("and nothing is left in the Trash, or half", [binned(), notes(), all(drive).filter(name => /\.miracle-|\.half/.test(name))], [[], [], []]);
ended = await job({ back: "redo" });
check("once more away", [fine(ended), binned().length, has("Films/Rough")], [DONE, 5, null]);
ended = await job({ back: "undo" });
check("and once more back", [fine(ended), holds("Films"), binned()], [DONE, before, []]);
await job({ trash: [inDrive("Films/Rough/C001.mov")] });
put(inDrive("Films/Rough/C001.mov"), "another one");
ended = await job({ back: "undo" });
check("another one has its name by then", [fine(ended), text(inDrive("Films/Rough/C001.mov")), text(inDrive("Films/Rough/C001 2.mov")), binned()], [DONE, "another one", "c001", []]);

// --- a folder that is only partly here -----------------------------------------------------------------------
const raw = has("Films/Raw").id;
[ended, , asked] = await cost(() => job({ trash: [inDrive("Films/Raw")] }));
let question = await cannot();
check("the Trash gets what is here", [fine(ended), ended.number, ended.partly, asked, binned()], [DONE, 1, true, by("Films/Raw"), ["Raw", "Raw/A002.mov", "Raw/Sound", "Raw/Sound/A002.wav"]]);
check("and the rest is asked about", question, { cannot: [inDrive("Films/Raw")], number: 1, word: "files", first: "Raw", away: { files: 1, bytes: 4, rest: true } });
check("until then it stays", holds("Films/Raw"), ["~A001.mov"]);
ended = await job({ back: "undo" });
check("going back makes one folder of it again", [fine(ended), has("Films/Raw")?.id, holds("Films/Raw"), binned()], [DONE, raw, ["A002.mov", "Sound", "Sound/A002.wav", "~A001.mov"], []]);
await job({ trash: [inDrive("Films/Raw")] });
question = await cannot();
ended = await job({ delete: question.cannot });
check("with a yes the rest is gone, too", [fine(ended), has("Films/Raw"), binned().includes("Raw/A002.mov")], [DONE, null, true]);
ended = await job({ back: "undo" });
check("and what was here can still come back", [fine(ended), holds("Films/Raw")], [DONE, ["A002.mov", "Sound", "Sound/A002.wav"]]);

// --- one that takes the place of another ------------------------------------------------------------------------
put(inFilm("Dawn.mov"), "a newer dawn");
let questions;
[[questions, ended], , asked] = await cost(() => asking({ copy: [inFilm("Dawn.mov")], to: inDrive("Films") }, { how: "replace" }));
check("the one that was there goes to the Trash", [fine(ended), questions.length, asked, text(inDrive("Films/Dawn.mov")), binned()], [DONE, 1, by("Films/Dawn.mov"), "a newer dawn", ["Dawn.mov"]]);
ended = await job({ back: "undo" });
check("going back it has its place again", [fine(ended), text(inDrive("Films/Dawn.mov")), text(inFilm("Dawn.mov"))], [DONE, "dawn", "a newer dawn"]);

// --- the page of the Trash ------------------------------------------------------------------------------------------
await empty();
await job({ trash: [inDrive("Films/Rough")] });
tell({ look: "trash:///" });
const list = await hear(one => [one.list, one.changed].includes("trash:///") && one.files.length > 0, "what is in the Trash");
check("it knows where it was", list.files.map(one => [one.name, one.from]), [["Rough", inDrive("Films/Rough")]]);
tell({ leave: "trash:///" });
ended = await job({ bring: [list.files[0].path] });
check("from there it comes back, too", [fine(ended), holds("Films/Rough"), binned(), notes()], [DONE, ["C001 2.mov", "C001.mov", "Sound", "Sound/C001.wav"], [], []]);

// --- when it can't go there ----------------------------------------------------------------------------------------------
if (elsewhere) {
    pretend.busy = inDrive("Films/Dawn.mov");
    ended = await job({ trash: [inDrive("Films/Dawn.mov"), inDrive("Films/Rough")] });
    check("one that somebody saves in this moment stays", [ended.state, ended.wrong, ended.number, text(inDrive("Films/Dawn.mov")), has("Films/Rough")], ["done", [{ path: inDrive("Films/Dawn.mov"), why: "it is changed" }], 2, "dawn", null]);
    pretend.busy = null;
    await job({ back: "undo" });
    const { trash } = pretend;
    pretend.trash = null;
    ended = await job({ trash: [inDrive("Films/Dawn.mov")] });
    check("without any Trash somebody is asked", [fine(ended), await cannot(), text(inDrive("Films/Dawn.mov"))], [DONE, { cannot: [inDrive("Films/Dawn.mov")], number: 1, word: "clips", first: "Dawn" }, "dawn"]);
    pretend.trash = trash;
}
// The service is started again in this moment, for example after an update.
await pretend.close();
const isBack = still(1500).then(() => pretend.open());
ended = await job({ trash: [inDrive("Films/Rough")] });
await isBack;
check("a service that is just being started again is waited for", [fine(ended), has("Films/Rough"), binned().includes("Rough")], [DONE, null, true]);
await job({ back: "undo" });

// --- the main folders ----------------------------------------------------------------------------------------------------------
// Each belongs to all devices as a whole, so nobody loses one by a wrong key.
const shoot = () => {
    pretend.put("Shoot/D001.mov", { text: "d001" });
    pretend.put("Shoot/Sound/D001.wav", { text: "sound" });
    return has("Shoot").id;
};
let id = shoot();
[ended, , asked] = await cost(() => job({ trash: [inDrive("Shoot")] }));
question = await cannot();
check("a main folder is asked about first", [fine(ended), ended.number, asked, question], [DONE, 0, [], { cannot: [inDrive("Shoot")], number: 1, word: "folders", first: "Shoot", main: true, away: { files: 0, bytes: 0, rest: true } }]);
check("until then nothing happens to it", [holds("Shoot"), binned()], [["D001.mov", "Sound", "Sound/D001.wav"], []]);
[ended, , asked] = await cost(() => job({ trash: question.cannot, sure: true }));
check("with a yes it goes everywhere, and lies in the Trash here", [fine(ended), ended.number, ended.shared, ended.partly, asked, has("Shoot"), binned()], [DONE, 1, true, false, [["POST /delete", { ids: [id], whole: true }]], null, ["Shoot", "Shoot/D001.mov", "Shoot/Sound", "Shoot/Sound/D001.wav"]]);
ended = await job({ back: "undo" });
check("going back it is there again, on all devices", [fine(ended), holds("Shoot"), binned(), has("Shoot").id === id], [DONE, ["D001.mov", "Sound", "Sound/D001.wav"], [], false]);
heard.length = 0;
ended = await job({ back: "redo" });
check("and nobody is asked twice", [fine(ended), has("Shoot"), heard.some(one => one.cannot)], [DONE, null, false]);
await job({ back: "undo" });
pretend.put("Shoot/D002.mov", { text: "d002!", here: false });
await job({ trash: [inDrive("Shoot")] });
question = await cannot();
check("of one that is partly here it says how much has no Trash", question.away, { files: 1, bytes: 5, rest: true });
ended = await job({ trash: question.cannot, sure: true });
check("then the Trash gets what is here", [ended.partly, has("Shoot"), binned()], [true, null, ["Shoot", "Shoot/D001.mov", "Shoot/Sound", "Shoot/Sound/D001.wav"]]);
await empty();
pretend.put("Far/F001.mov", { text: "f001", here: false });
id = has("Far").id;
[ended, , asked] = await cost(() => job({ trash: [inDrive("Far")] }));
question = await cannot();
check("one that isn't here has none at all", [fine(ended), asked, question], [DONE, [], { cannot: [inDrive("Far")], number: 1, word: "files", first: "Far", away: { files: 1, bytes: 4, rest: false } }]);
[ended, , asked] = await cost(() => job({ delete: question.cannot }));
check("with a yes it is gone everywhere", [fine(ended), asked, has("Far")], [DONE, [["POST /delete", { ids: [id], whole: true }]], null]);
shoot();
pretend.put("Far/F001.mov", { text: "f001", here: false });
heard.length = 0;
await job({ trash: [inDrive("Far"), inDrive("Shoot")] });
question = await cannot();
check("both kinds at once are one question", [question.cannot, question.main, question.away, heard.some(one => one.cannot)], [[inDrive("Far"), inDrive("Shoot")], true, { files: 1, bytes: 4, rest: true }, false]);
ended = await job({ trash: question.cannot, sure: true });
check("and go together", [fine(ended), has("Far"), has("Shoot"), binned()], [DONE, null, null, ["Shoot", "Shoot/D001.mov", "Shoot/Sound", "Shoot/Sound/D001.wav"]]);
await empty();
heard.length = 0;
ended = await job({ make: "New", in: drive, tag: 1 });
check("a new one", [fine(ended), has("New")?.folder], [DONE, true]);
ended = await job({ back: "undo" });
check("goes without a question while nothing is in it", [fine(ended), has("New"), fs.existsSync(inDrive("New")), heard.some(one => one.cannot)], [DONE, null, false, false]);
await empty();
shoot();
ended = await job({ delete: [inDrive("Shoot")] });
check("for good it is in no Trash", [fine(ended), has("Shoot"), fs.existsSync(inDrive("Shoot")), binned(), notes()], [DONE, null, false, [], []]);

// --- main folders that go somewhere else --------------------------------------------------------------------------------------------
id = shoot();
ended = await job({ move: [inDrive("Shoot")], to: film });
check("out of Miracle Drive it is only copied, and stays on all devices", [fine(ended), ended.kind, ended.kept, all(inFilm("Shoot")), holds("Shoot"), has("Shoot").id], [DONE, "copy", true, ["D001.mov", "Sound", "Sound/D001.wav"], ["D001.mov", "Sound", "Sound/D001.wav"], id]);
await job({ back: "undo" });
[ended, , asked] = await cost(() => job({ move: [inDrive("Shoot")], to: inDrive("Films") }));
check("into another folder there the service moves it, with all that was ever in it", [fine(ended), asked.map(([what]) => what), has("Films/Shoot")?.id, has("Shoot"), text(inDrive("Films/Shoot/D001.mov"))], [DONE, ["POST /move"], id, null, "d001"]);
ended = await job({ back: "undo" });
check("going back it is a main folder again", [fine(ended), holds("Shoot"), has("Films/Shoot")], [DONE, ["D001.mov", "Sound", "Sound/D001.wav"], null]);
pretend.put("Films/Shoot/D000.mov", { text: "d000" });
[questions, ended] = await asking({ move: [inDrive("Shoot")], to: inDrive("Films") }, { how: "replace" });
check("two become one", [fine(ended), questions.map(one => one.folders), holds("Films/Shoot")], [DONE, [true], ["D000.mov", "D001.mov", "Sound", "Sound/D001.wav"]]);
await still(1200);
check("and the empty one is gone everywhere", [has("Shoot"), fs.existsSync(inDrive("Shoot"))], [null, false]);
put(inFilm("Garden/Rose.mov"), "rose");
ended = await job({ move: [inFilm("Garden")], to: drive });
check("one from elsewhere becomes a main folder", [fine(ended), holds("Garden"), all(inFilm("Garden"))], [DONE, ["Rose.mov"], null]);
ended = await job({ back: "undo" });
await still(1200);
check("going back it is none any more", [fine(ended), has("Garden"), fs.existsSync(inDrive("Garden")), all(inFilm("Garden"))], [DONE, null, false, ["Rose.mov"]]);

// --- let go with the mouse ----------------------------------------------------------------------------------------------------------------
const day3 = join(home, "Day 3");
put(join(day3, "F001.mov"), "f001");
ended = await job({ drop: [day3], to: inDrive("Films") });
check("let go in Miracle Drive it moves, and copies only from another disk", [fine(ended), ended.kind, fs.existsSync(day3), holds("Films/Day 3")], [DONE, elsewhere ? "copy" : "move", elsewhere !== "", ["F001.mov"]]);
ended = await job({ back: "undo" });
check("and back again", [fine(ended), all(day3), has("Films/Day 3")], [DONE, ["F001.mov"], null]);

// --- nobody decides about them alone --------------------------------------------------------------------------------------------------
id = shoot();
await empty();
await pretend.close();
ended = await job({ trash: [inDrive("Shoot")] });
check("while the service is away, a main folder stays", [ended.state, ended.wrong, fs.existsSync(inDrive("Shoot/D001.mov")), binned()], ["done", [{ path: inDrive("Shoot"), why: "far" }], true, []]);
if (elsewhere) {
    ended = await job({ trash: [inDrive("Films/Dawn.mov")] });
    check("and so does what only the service can throw away", [ended.state, ended.wrong, text(inDrive("Films/Dawn.mov"))], ["done", [{ path: inDrive("Films/Dawn.mov"), why: "far" }], "dawn"]);
}
await pretend.open();
pretend.signedIn = false;
await pretend.close();
await pretend.open();
await hear(one => one.cloud?.state === "out", "that nobody is signed in");
ended = await job({ trash: [inDrive("Shoot")] });
if (elsewhere)
    check("signed out it is a folder like all others, on a disk without a Trash", [fine(ended), (await cannot()).cannot, fs.existsSync(inDrive("Shoot"))], [DONE, [inDrive("Shoot")], true]);
else
    check("signed out it is a folder like all others", [fine(ended), binned().includes("Shoot"), fs.existsSync(inDrive("Shoot"))], [DONE, true, false]);
await finish();
