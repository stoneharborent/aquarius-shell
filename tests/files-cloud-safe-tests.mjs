// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/files/jobs.js and Miracle Drive: the Trash, and when something goes wrong
// =============================================================================
// Throwing away what is only in Miracle Drive, stopping in the middle, a server that
// can't be reached, and files that change at this very moment. As in
// files-cloud-tests.mjs the service is a pretended one.
//
//   node tests/files-cloud-safe-tests.mjs
//
// It needs gjs with libsoup, dbus and gvfs. LOUD=1 shows what they all say.
// =============================================================================
import fs from "node:fs";
import { join } from "node:path";

import { all, check, film, finish, hear, heard, home, job, over, put, start, tell, text } from "./files-try.mjs";
import { PretendCloud } from "./pretend-cloud.mjs";

const drive = join(home, "Miracle Drive"), pretend = await PretendCloud.start({ root: drive, runtime: process.env.AQUARIUS_SYNC_RUNTIME, store: join(process.env.MIRACLE_TRY, "store") });
const inDrive = path => join(drive, path), inFilm = path => join(film, path), bin = join(home, ".local/share/Trash/files"), still = time => new Promise(done => setTimeout(done, time));
const has = path => pretend.has(path), holds = path => pretend.holds(path), cost = work => pretend.cost(work), fine = job => [job.state, job.wrong], DONE = ["done", []];
const cannot = () => hear(one => one.cannot, "what the Trash can't take");

pretend.put("Films/Dawn.mov", { text: "dawn" });
pretend.put("Films/Moon rise.mov", { text: "moon rise", here: false });
pretend.put("Films/Raw/A001.mov", { text: "a001", here: false });
pretend.put("Films/Raw/A002.mov", { text: "a002!" });
pretend.put("Films/Selects/B001.mov", { text: "b001", here: false });
pretend.put("Films/Selects/B002.mov", { text: "b002!", here: false });
pretend.put("Films/Rough/C001.mov", { text: "c001" });
start();
await hear(one => one.cloud?.rows.length === 1, "Miracle Drive");

// --- the Trash ---------------------------------------------------------------------------------------
let [ended, , asked] = await cost(() => job({ trash: [inDrive("Films/Moon rise.mov"), inDrive("Films/Selects")] }));
check("what isn't here has no Trash", [fine(ended), ended.number, asked, all(bin) ?? []], [DONE, 0, [], []]);
let question = await cannot();
check("so somebody is asked", question, { cannot: [inDrive("Films/Moon rise.mov"), inDrive("Films/Selects")], number: 2, word: "files", first: "Moon rise", away: { files: 3, bytes: 18, rest: false } });
const moon = has("Films/Moon rise.mov").id, selects = has("Films/Selects").id;
[ended, , asked] = await cost(() => job({ delete: question.cannot }));
check("and with a yes it is gone everywhere", [fine(ended), asked, holds("Films")], [DONE, [["POST /delete", { ids: [moon], whole: false }], ["POST /delete", { ids: [selects], whole: false }]], ["Dawn.mov", "Raw", "Raw/A002.mov", "Rough", "Rough/C001.mov", "~Raw/A001.mov"]]);
const raw = has("Films/Raw").id;
[ended, , asked] = await cost(() => job({ trash: [inDrive("Films/Raw")] }));
question = await cannot();
check("of a folder the Trash gets what is here", [fine(ended), ended.number, asked, all(bin)], [DONE, 1, [], ["Raw", "Raw/A002.mov"]]);
check("and the rest is asked about", [question.cannot, question.away], [[inDrive("Films/Raw")], { files: 1, bytes: 4, rest: true }]);
check("until then it stays", holds("Films/Raw"), ["~A001.mov"]);
ended = await job({ back: "undo" });
check("going back makes one folder of it again", [fine(ended), has("Films/Raw")?.id, holds("Films/Raw")], [DONE, raw, ["A002.mov", "~A001.mov"]]);
await job({ trash: [inDrive("Films/Raw")] });
question = await cannot();
ended = await job({ delete: question.cannot });
check("with a yes the rest is gone, too", [fine(ended), has("Films/Raw")], [DONE, null]);
heard.length = 0;
ended = await job({ trash: [inDrive("Films/Rough")] });
await still(100);
check("a folder that is all here goes as always", [fine(ended), has("Films/Rough"), heard.some(one => one.cannot)], [DONE, null, false]);
pretend.put("Films/Raw/A001.mov", { text: "a001", here: false });
pretend.put("Films/Raw/A002.mov", { text: "a002!" });
ended = await job({ delete: [inDrive("Films/Raw")] });
check("for good at once takes both", [fine(ended), has("Films/Raw"), fs.existsSync(inDrive("Films/Raw"))], [DONE, null, false]);

// --- in the middle ----------------------------------------------------------------------------------------
// What is fetched waits here, until the test lets it go.
let go = null;
const waits = name => new Promise(done => pretend.before = item => item.name === name ? new Promise(next => {
    go = next;
    pretend.before = async () => {};
    done(item);
}) : null);
const shoot = () => {
    pretend.put("Work/Shoot/D001.mov", { text: "d001", here: false });
    pretend.put("Work/Shoot/D002.mov", { text: "d002!", here: false });
    pretend.put("Work/Shoot/D003.mov", { text: "d003!!" });
    pretend.put("Work/Shoot/Sound/D003.wav", { text: "sound" });
};
shoot();
const before = holds("Work/Shoot");
let there = waits("D002.mov");
heard.length = 0;
tell({ move: [inDrive("Work/Shoot")], to: film });
await there;
check("nothing leaves before all of it has come", [holds("Work/Shoot"), all(film).filter(name => !name.includes(".miracle-"))], [before, ["Shoot", "Shoot/D001.mov"]]);
tell({ stop: (await hear(one => one.job, "the job")).job.id });
go();
ended = (await hear(over, "that it has stopped")).job;
check("stopped there, all of it is where it was", [ended.state, ended.wrong, holds("Work/Shoot"), all(film)], ["stopped", [], before, ["Shoot", "Shoot/D001.mov"]]);
ended = await job({ back: "undo" });
check("and what has come can go", [fine(ended), all(film)], [DONE, []]);
// Somebody saves another version on another device, and one more file comes in.
there = waits("D002.mov");
heard.length = 0;
tell({ move: [inDrive("Work/Shoot")], to: film });
Object.assign(await there, { version: "another one" });
pretend.put("Work/Shoot/D004.mov", { text: "d004", here: false });
go();
ended = (await hear(over, "the end of it")).job;
check("what is another version by then isn't deleted", [ended.state, ended.wrong.map(({ path, why }) => [path.slice(drive.length + 1), why]), holds("Work/Shoot")], ["done", [["Work/Shoot/D002.mov", "newer"]], ["~D002.mov", "~D004.mov"]]);
check("and all that had been there has come", all(inFilm("Shoot")), ["D001.mov", "D002.mov", "D003.mov", "Sound", "Sound/D003.wav"]);
ended = await job({ back: "undo" });
check("going back, each piece goes to where it belongs", [fine(ended), all(film), holds("Work/Shoot")], [DONE, [], ["D001.mov", "D003.mov", "Sound", "Sound/D003.wav", "~D002.mov", "~D004.mov"]]);
// One leaves this computer while the others are copied, and one comes.
fs.rmSync(inDrive("Work/Shoot"), { recursive: true });
pretend.follow();
pretend.drop(has("Work/Shoot"));
shoot();
there = waits("D001.mov");
heard.length = 0;
tell({ copy: [inDrive("Work/Shoot")], to: film });
await there;
pretend.leave(has("Work/Shoot/D003.mov"));
has("Work/Shoot/D002.mov").kept = true;
pretend.arrive("Work/Shoot/D002.mov");
go();
ended = (await hear(over, "the end of it")).job;
check("one that leaves and one that comes in the middle", [fine(ended), ["D001.mov", "D002.mov", "D003.mov", "Sound/D003.wav"].map(name => text(inFilm(`Shoot/${name}`)))], [DONE, ["d001", "d002!", "d003!!", "sound"]]);
// Another device deletes something that has already come, and a folder with nothing in it.
["E001.mov", "E002.mov"].forEach(name => pretend.put(`Work/Old/${name}`, { text: name, here: false }));
pretend.add(has("Work/Old"), "Cards", {});
there = waits("E002.mov");
heard.length = 0;
tell({ move: [inDrive("Work/Old")], to: film });
await there;
["Work/Old/E001.mov", "Work/Old/Cards"].forEach(path => pretend.drop(has(path)));
go();
ended = (await hear(over, "the end of it")).job;
check("what another device deletes in the middle is let go of already", [fine(ended), all(inFilm("Old")).filter(name => name !== "Cards"), has("Work/Old")], [DONE, ["E001.mov", "E002.mov"], null]);

// --- one file for many ---------------------------------------------------------------------------------------
ended = await job({ zip: [inDrive("Work/Shoot"), inDrive("Films/Dawn.mov")], in: film, name: "All" });
check("only what is here is packed, and it says so", [ended.state, ended.wrong, all(film).includes("All.zip")], ["done", [{ path: inDrive("Work/Shoot"), why: "away" }], true]);

// --- the server is away ----------------------------------------------------------------------------------------
pretend.put("Films/Night.mov", { text: "night", here: false });
Object.assign(pretend, { connected: false });
pretend.changed();
await hear(one => one.cloud?.state === "offline", "that it is offline");
ended = await job({ copy: [inDrive("Films/Night.mov"), inDrive("Films/Dawn.mov")], to: film });
check("what is here is copied, and the other is told", [ended.state, ended.wrong, all(film).filter(name => !/^(Shoot|Old)/.test(name))], ["done", [{ path: inDrive("Films/Night.mov"), why: "far" }], ["All.zip", "Dawn.mov"]]);
Object.assign(pretend, { connected: true });
pretend.changed();
await hear(one => one.cloud?.state === "", "that it is there again");
// The service is started again, for example after an update.
await pretend.close();
setTimeout(() => pretend.open(), 700);
ended = await job({ copy: [inDrive("Films/Night.mov")], to: film });
check("one that is started again is waited for", [fine(ended), text(inFilm("Night.mov"))], [DONE, "night"]);
await finish();
