// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/files/jobs.js and Miracle Drive: is all of it copied, and nothing lost?
// =============================================================================
// Copying, moving, renaming and throwing away in folders of which some files are only in
// Miracle Drive. As in files-cloud-tests.mjs the service is a pretended one, and in the
// end the test looks at what really lies in the folders, here and there.
//
//   node tests/files-cloud-jobs-tests.mjs
//
// It needs gjs with libsoup, dbus and gvfs. LOUD=1 shows what they all say.
// =============================================================================
import fs from "node:fs";
import { join } from "node:path";

import { all, asking, check, film, finish, hear, heard, home, job, put, start, text } from "./files-try.mjs";
import { PretendCloud } from "./pretend-cloud.mjs";

const drive = join(home, "Miracle Drive"), pretend = await PretendCloud.start({ root: drive, runtime: process.env.AQUARIUS_SYNC_RUNTIME, store: join(process.env.MIRACLE_TRY, "store") });
const inDrive = path => join(drive, path), inFilm = path => join(film, path), day = path => fs.statSync(path).mtimeMs;
const has = path => pretend.has(path), holds = path => pretend.holds(path), cost = work => pretend.cost(work), fine = job => [job.state, job.wrong], DONE = ["done", []];

pretend.put("Films/Dawn.mov", { text: "dawn" });
pretend.put("Films/Moon rise.mov", { text: "moon rise", here: false, day: "2026-12-22T18:40:10.700Z" });
pretend.put("Films/Raw/A001.mov", { text: "a001", here: false });
pretend.put("Films/Raw/A002.mov", { text: "a002!" });
pretend.put("Films/Raw/Sound/A001.wav", { text: "sound", here: false });
pretend.put("Story worlds/Map.png", { text: "map" });
pretend.put("Family channel/Lake.mov", { text: "lake", here: false });
start();
await hear(one => one.cloud?.rows.length === 3, "Miracle Drive");

// --- a copy of it ------------------------------------------------------------------------------------
let [ended, bytes, asked] = await cost(() => job({ copy: [inDrive("Films/Moon rise.mov")], to: film }));
check("a clip that isn't here can be copied out", [fine(ended), text(inFilm("Moon rise.mov")), day(inFilm("Moon rise.mov"))], [DONE, "moon rise", Date.parse("2026-12-22T18:40:10.700Z")]);
check("it is only read for that", [bytes, asked, holds("Films").includes("~Moon rise.mov")], [9, [], true]);
[ended, bytes] = await cost(() => job({ copy: [inDrive("Films/Raw")], to: film }));
check("a folder that is only partly here is copied whole", [fine(ended), all(inFilm("Raw")), text(inFilm("Raw/A001.mov")), text(inFilm("Raw/A002.mov")), text(inFilm("Raw/Sound/A001.wav"))],
    [DONE, ["A001.mov", "A002.mov", "Sound", "Sound/A001.wav"], "a001", "a002!", "sound"]);
check("and it says how much that is", [ended.done, ended.all, bytes], [14, 14, 9]);
ended = await job({ copy: [inDrive("Family channel")], to: film });
check("so is one that isn't here at all", [fine(ended), all(inFilm("Family channel")), fs.existsSync(inDrive("Family channel"))], [DONE, ["Lake.mov"], false]);
let questions;
[[questions, ended], bytes] = await cost(() => asking({ copy: [inDrive("Films/Raw")], to: film }, { how: "replace" }, { how: "skip", all: true }));
check("copied twice, only what is new comes", [fine(ended), questions.map(one => [one.name, one.folders, one.alike, one.away]), bytes], [DONE, [["Raw", true, false, false], ["A002.mov", false, true, false]], 0]);
ended = await job({ back: "undo" });
check("a copy can be undone", [fine(ended), fs.existsSync(inFilm("Family channel")), holds("Family channel")], [DONE, false, ["~Lake.mov"]]);

// --- from one of its folders to another ---------------------------------------------------------------------
const moon = has("Films/Moon rise.mov").id, worlds = has("Story worlds").id, family = has("Family channel").id;
[ended, bytes, asked] = await cost(() => job({ move: [inDrive("Films/Moon rise.mov")], to: inDrive("Story worlds") }));
check("what isn't here is moved by Miracle Drive", [fine(ended), bytes, asked], [DONE, 0, [["POST /move", { ids: [moon], newParentId: worlds }]]]);
check("and is there now", [holds("Films"), holds("Story worlds")], [["Dawn.mov", "Raw", "Raw/A002.mov", "~Raw/A001.mov", "~Raw/Sound", "~Raw/Sound/A001.wav"], ["Map.png", "~Moon rise.mov"]]);
ended = await job({ back: "undo" });
check("that can be undone", [fine(ended), has("Films/Moon rise.mov")?.id], [DONE, moon]);
ended = await job({ back: "redo" });
check("and done again", [fine(ended), has("Story worlds/Moon rise.mov")?.id], [DONE, moon]);
ended = await job({ move: [inDrive("Story worlds/Moon rise.mov")], to: inDrive("Family channel") });
check("also into a folder that isn't here", [fine(ended), has("Family channel/Moon rise.mov")?.id, fs.existsSync(inDrive("Family channel"))], [DONE, moon, false]);
const dawn = has("Films/Dawn.mov").id;
ended = await job({ move: [inDrive("Films/Dawn.mov")], to: inDrive("Family channel") });
check("a file from here makes that folder", [fine(ended), text(inDrive("Family channel/Dawn.mov")), has("Family channel")?.id, has("Family channel/Dawn.mov")?.id], [DONE, "dawn", family, dawn]);
const raw = has("Films/Raw").id;
[ended, bytes] = await cost(() => job({ move: [inDrive("Films/Raw")], to: inDrive("Story worlds") }));
check("a folder that is partly here takes the rest along", [fine(ended), bytes, has("Story worlds/Raw")?.id, holds("Story worlds/Raw")], [DONE, 0, raw, ["A002.mov", "~A001.mov", "~Sound", "~Sound/A001.wav"]]);

// --- the same name twice -----------------------------------------------------------------------------------------
// Something that is only in Miracle Drive has no Trash that it could go to, so it is never replaced.
pretend.put("Names/One.mov", { text: "one", here: false });
pretend.put("Names/Two.mov", { text: "two", here: false });
pretend.put("Names/Three.mov", { text: "three" });
pretend.put("Names/Takes/One.mov", { text: "another one", here: false });
const names = has("Names").id, one = has("Names/Takes/One.mov").id;
[[questions, ended], bytes] = await cost(() => asking({ move: [inDrive("Names/Takes/One.mov")], to: inDrive("Names") }, { how: "both" }));
check("two that aren't here keep both names", [fine(ended), questions.map(each => each.away), bytes, has("Names/One 2.mov")?.id], [DONE, [true], 0, one]);
[["One.mov", "new one"], ["Two.mov", "new two"], ["Three.mov", "new three"]].forEach(([name, what]) => put(inFilm(name), what));
[questions, ended] = await asking({ copy: ["Three.mov", "One.mov", "Two.mov"].map(inFilm), to: inDrive("Names") }, { how: "replace", all: true }, { how: "both", all: true });
check("the answer for all doesn't count for what isn't here", [fine(ended), questions.map(each => [each.name, each.away])], [DONE, [["Three.mov", false], ["One.mov", true]]]);
check("and nothing of it is gone", [holds("Names"), text(inDrive("Names/Three.mov")), text(inDrive("Names/One 3.mov")), text(inDrive("Names/Two 2.mov"))],
    [["One 3.mov", "Three.mov", "Two 2.mov", "~One 2.mov", "~One.mov", "~Takes", "~Two.mov"], "new three", "new one", "new two"]);
[questions, ended] = await asking({ copy: [inFilm("One.mov")], to: inDrive("Names") }, { how: "skip" });
check("left alone, it stays as it is", [fine(ended), has("Names/One.mov").ino], [DONE, null]);
await job({ make: "Takes", in: inDrive("Names"), tag: 1 });
check("a new folder gets a name that is free", (await hear(each => each.made, "a new folder")).made, inDrive("Names/Takes 2"));
await job({ rename: inDrive("Names/Three.mov"), name: "Two.mov", tag: 2 });
check("a name that something has that isn't here", (await hear(each => each.taken, "that it is taken")).taken, "Two.mov");
await job({ rename: inDrive("Names/Two.mov"), name: "One.mov", tag: 3 });
check("the other way round, too", (await hear(each => each.taken, "that it is taken")).taken, "One.mov");
const two = has("Names/Two.mov").id;
[ended, bytes, asked] = await cost(() => job({ rename: inDrive("Names/Two.mov"), name: "Second.mov", tag: 4 }));
check("what isn't here gets a new name", [fine(ended), bytes, asked, has("Names/Second.mov")?.id], [DONE, 0, [["POST /rename", { id: two, name: "Second.mov" }]], two]);
ended = await job({ back: "undo" });
check("and its old one again", [fine(ended), has("Names/Two.mov")?.id], [DONE, two]);
pretend.put("Names/Far/Away.mov", { text: "far", here: false });
ended = await job({ make: "Cut", in: inDrive("Names/Far"), tag: 5 });
check("a new folder in one that isn't here", [fine(ended), holds("Names/Far")], [DONE, ["Cut", "~Away.mov"]]);

// --- out of Miracle Drive ------------------------------------------------------------------------------------------
const out = join(home, "Out"), inOut = path => join(out, path);
fs.mkdirSync(out);
[ended, bytes, asked] = await cost(() => job({ move: [inDrive("Names/Two.mov")], to: out }));
check("moved out, it comes first, and then it is gone there", [fine(ended), text(inOut("Two.mov")), bytes, asked.map(([what]) => what), has("Names/Two.mov")],
    [DONE, "two", 3, ["GET /item", "POST /delete"], null]);
ended = await job({ back: "undo" });
check("going back brings it there again", [fine(ended), all(out), text(inDrive("Names/Two.mov"))], [DONE, [], "two"]);
ended = await job({ move: [inDrive("Story worlds/Raw")], to: out });
check("a folder that is partly here, too", [fine(ended), all(out), text(inOut("Raw/Sound/A001.wav")), has("Story worlds/Raw")], [DONE, ["Raw", "Raw/A001.mov", "Raw/A002.mov", "Raw/Sound", "Raw/Sound/A001.wav"], "sound", null]);
check("that is one step to go back", [ended.number, heard.findLast(each => each.past).past.undo], [1, { kind: "move", number: 1 }]);
ended = await job({ back: "undo" });
check("and all of it is there again", [fine(ended), all(out), holds("Story worlds/Raw")], [DONE, [], ["A001.mov", "A002.mov", "Sound", "Sound/A001.wav"]]);
ended = await job({ drop: [inDrive("Family channel/Moon rise.mov")], to: out });
check("let go with the mouse it is copied, and stays on all other devices", [fine(ended), ended.kind, ended.kept, text(inOut("Moon rise.mov")), has("Family channel/Moon rise.mov")?.id], [DONE, "copy", true, "moon rise", moon]);
ended = await job({ drop: [inDrive("Family channel/Moon rise.mov")], to: inDrive("Films") });
check("inside of it, it is moved", [fine(ended), ended.kind, ended.kept, has("Films/Moon rise.mov")?.id], [DONE, "move", false, moon]);

// --- its own folder, where only folders can be -------------------------------------------------------------------------
ended = await job({ copy: [inFilm("One.mov")], to: drive });
check("a file has no place beside its folders", [ended.state, ended.wrong, text(inDrive("One.mov"))], ["done", [{ path: inFilm("One.mov"), why: "loose" }], null]);
put(inOut("Garden/Rose.mov"), "rose");
ended = await job({ copy: [inOut("Garden")], to: drive });
check("a folder has", [fine(ended), holds("Garden")], [DONE, ["Rose.mov"]]);
ended = await job({ move: [inDrive("Names/Far")], to: drive });
check("what isn't here has to come for that", [fine(ended), holds("Far"), has("Names/Far"), text(inDrive("Far/Away.mov"))], [DONE, ["Away.mov", "Cut"], null, "far"]);

// Under another name or somewhere else it would be no Miracle Drive any more.
for (const [name, order] of Object.entries({ renamed: { rename: drive, name: "Old drive", tag: 7 }, moved: { move: [drive], to: out }, "thrown away": { trash: [drive] }, deleted: { delete: [drive] } })) {
    ended = await job(order);
    check(`it can't be ${name}`, [ended.wrong, fs.existsSync(drive)], [[{ path: drive, why: "needed" }], true]);
}
ended = await job({ trash: [home] });
check("nor can a folder that has it in it", [ended.wrong, fs.existsSync(drive)], [[{ path: home, why: "needed" }], true]);

// --- two folders become one -----------------------------------------------------------------------------------------------
pretend.put("Day 1/Selects/E001.mov", { text: "e001 new", here: false });
pretend.put("Day 1/Selects/E002.mov", { text: "e002", here: false });
pretend.put("Day 1/Selects/E003.mov", { text: "e003" });
pretend.put("Day 2/Selects/E001.mov", { text: "e001 old" });
const second = has("Day 1/Selects/E002.mov").id;
[[questions, ended], bytes, asked] = await cost(() => asking({ move: [inDrive("Day 1/Selects")], to: inDrive("Day 2") }, { how: "replace" }, { how: "replace" }));
check("only what takes the place of another has to come", [fine(ended), questions.map(each => [each.name, each.folders, each.away]), bytes, asked.map(([what]) => what)],
    [DONE, [["Selects", true, false], ["E001.mov", false, false]], 8, ["POST /move", "GET /item", "POST /delete"]]);
check("and all of them are in one", [holds("Day 1"), holds("Day 2/Selects"), text(inDrive("Day 2/Selects/E001.mov")), has("Day 2/Selects/E002.mov")?.id], [[], ["E001.mov", "E003.mov", "~E002.mov"], "e001 new", second]);
ended = await job({ back: "undo" });
check("they come apart again", [fine(ended), holds("Day 1/Selects"), holds("Day 2/Selects"), text(inDrive("Day 1/Selects/E001.mov")), text(inDrive("Day 2/Selects/E001.mov"))],
    [DONE, ["E001.mov", "E003.mov", "~E002.mov"], ["E001.mov"], "e001 new", "e001 old"]);
pretend.put("Day 3/F001.mov", { text: "f001", here: false });
ended = await job({ move: [put(inOut("F002.mov"), "f002")], to: inDrive("Day 3") });
check("one from outside goes into a folder that isn't here", [fine(ended), holds("Day 3"), all(out).includes("F002.mov")], [DONE, ["F002.mov", "~F001.mov"], false]);

await finish();
