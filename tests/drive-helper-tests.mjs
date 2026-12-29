// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/drive.js: does a switch do what it says, and only then?
// =============================================================================
// The page "Miracle Drive" decides what stays on a computer. Nothing may leave it because
// somebody only tried what fits, and nothing that somebody wanted may be forgotten. As in
// files-cloud-tests.mjs the service is a pretended one.
//
//   node tests/drive-helper-tests.mjs
//
// It needs gjs with libsoup, and dbus. LOUD=1 shows what they all say.
// =============================================================================
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { join } from "node:path";

import { check, end, finish, hear, heard, home, program, put, start, tell } from "./files-try.mjs";
import { PretendCloud } from "./pretend-cloud.mjs";

const HELPER = "miracle/drive.js", runtime = process.env.AQUARIUS_SYNC_RUNTIME, still = time => new Promise(done => setTimeout(done, time));
process.env.MIRACLE_DRIVE_PATIENCE = "600";
program("systemctl", "exit 1");
program("hostnamectl", "echo Neo");
const now = async (fits, what) => (await hear(one => one.now && fits(one.now), what)).now;
// What it was asked for. That it looks into clips for their pictures doesn't count.
const asked = () => pretend.asked.filter(([what]) => what !== "POST /link");
const switches = one => Object.fromEntries((one.items ?? []).map(({ name, on, stays, here }) => [name, [on, stays, here]]));

// --- nobody has signed in ----------------------------------------------------------------------------
start(HELPER);
check("without the service nobody is signed in", (await now(() => true, "that there is nothing")).state, "out");
await end();

const root = join(home, "Miracle Drive"), pretend = await PretendCloud.start({ root, runtime, store: join(process.env.MIRACLE_TRY, "store") }), id = name => pretend.named(name).id;
pretend.signedIn = false;
start(HELPER);
check("nobody has signed in", (await now(one => one.state === "out", "that nobody is signed in")).items, undefined);

// --- what there is --------------------------------------------------------------------------------------
pretend.put("Films/Dawn.mov", { text: "d".repeat(30000) });
pretend.put("Music/Wind.wav", { text: "w".repeat(9000) });
pretend.put("Exports/Trailer.mov", { text: "t".repeat(64000), here: false });
pretend.put("Family channel/Lake.mov", { text: "l".repeat(700000), here: false });
fs.copyFileSync(new URL("../miracle/art/star.png", import.meta.url), join(home, "star.png"));
pretend.put("Story worlds/Star.png", { from: join(home, "star.png") });
put(join(home, "Documents/Script.fountain"), "s".repeat(50000));
put(join(home, ".steam/game"), "g".repeat(500000));
heard.length = 0;
pretend.signedIn = true;
pretend.changed();
let one = await now(all => all.items?.length === 5, "the folders");
check("each folder, by name, and how it stands", switches(one), { Exports: [false, 0, 0], "Family channel": [false, 0, 0], Films: [true, 30000, 30000], Music: [true, 9000, 9000],
    "Story worlds": [true, pretend.named("Story worlds/Star.png").size, pretend.named("Story worlds/Star.png").size] });
check("how much room there is", [one.room.total, one.room.keep, one.room.total - one.room.free - one.items.reduce((all, { here }) => all + here, 0)], [1e6, 5e4, 3e5]);
check("whose it is, and where it lives", [one.state, one.email, one.device, one.place], ["", "you@example.com", "Neo", { path: root, name: "Miracle Drive", inside: "", disk: "", isUsual: true }]);
const du = Number(execFileSync("du", ["-sc", "-B1", join(home, "Documents"), join(home, "Film"), join(home, "star.png")], { encoding: "utf8" }).split("\n").at(-2).split("\t")[0]);
check("what the other files take, without the Drive's and without what is hidden", one.own > 0 ? one.own : (await now(all => all.own > 0, "how much the other files take")).own, du);
const { picture, path } = await hear(one => one.picture, "a picture");
check("a folder is shown by what is in it", [picture, fs.existsSync(path)], [id("Story worlds"), true]);

// --- trying what fits ------------------------------------------------------------------------------------
pretend.asked.length = heard.length = 0;
tell({ keep: id("Exports"), on: true });
one = await now(all => switches(all).Exports?.[0], "that a switch counts at once");
check("a switch shows at once what would come of it", switches(one).Exports, [true, 64000, 0]);
tell({ keep: id("Films"), on: false });
await now(all => !switches(all).Films[0], "the other one");
check("but nothing happens yet", asked(), []);
tell({ keep: id("Films"), on: true });
tell({ keep: id("Exports"), on: false });
one = await now(all => switches(all).Films[0] && !switches(all).Exports[0], "all of it back");
await still(900);
check("and nothing at all if it is as it was before", [asked(), switches(one).Films], [[], [true, 30000, 30000]]);

tell({ keep: id("Exports"), on: true });
tell({ keep: id("Films"), on: false });
tell({ keep: id("Music"), on: false });
heard.length = 0;
check("the last word counts, a moment later", (await hear(all => all.done, "that it is done")).stays, []);
check("what goes makes room first", asked(), [["POST /keep", { ids: [id("Films"), id("Music")], keep: false }], ["POST /keep", { ids: [id("Exports")], keep: true }]]);
one = await now(all => switches(all).Exports[2] === 64000, "what has come");
check("and it is so", [switches(one).Exports, switches(one).Films, pretend.holds("Films")], [[true, 64000, 64000], [false, 0, 0], ["~Dawn.mov"]]);
await still(1100);                      // what is asked for again after a change has come by now
check("no switch ever jumped back", heard.filter(all => all.now?.items && !switches(all.now).Exports[0]), []);

// --- a part of a folder ------------------------------------------------------------------------------------
pretend.put("Films/Night.mov", { text: "n".repeat(20000), here: false });
Object.assign(pretend.named("Films"), { kept: true });
pretend.named("Films/Dawn.mov").kept = true;
pretend.arrive("Films/Dawn.mov");
heard.length = pretend.asked.length = 0;
pretend.changed();
one = await now(all => switches(all).Films[1] === 30000, "a part of the films");
check("a folder of which only a part stays", switches(one).Films, [true, 30000, 30000]);
tell({ keep: id("Films"), on: false });
await now(all => !switches(all).Films[0], "none of them");
tell({ keep: id("Films"), on: true });
one = await now(all => switches(all).Films[0], "them again");
await still(900);
check("off and on again is as it was, and not all of it", [switches(one).Films, asked()], [[true, 30000, 30000], []]);
tell({ rest: id("Films") });
check("the rest too", switches(await now(all => switches(all).Films[1] === 50000, "all of them")).Films, [true, 50000, 30000]);
await hear(all => all.done, "that it is done");
check("and the service was asked", asked(), [["POST /keep", { ids: [id("Films")], keep: true }]]);

// --- when it can't be done -------------------------------------------------------------------------------------
heard.length = 0;
const keepOnly = pretend.leave;
pretend.leave = () => {
    throw new Error("Aquarius Drive can't do that with “Aquarius Drive”.");
};
tell({ keep: id("Films"), on: false });
check("a refusal is told, with the name that it has here", await hear(all => all.wrong, "what went wrong"), { wrong: "keep", why: "Miracle Drive can't do that with “Aquarius Drive”.", code: 500 });
check("and the switch says how it really is", switches(await now(all => switches(all).Films[0], "the switch as it is")).Films, [true, 50000, 50000]);
pretend.leave = keepOnly;
pretend.stays = [{ path: join(root, "Films/.lock"), reason: "It never syncs." }];
tell({ keep: id("Films"), on: false });
check("what can't go is named", (await hear(all => all.done, "what stays")).stays, [".lock"]);
pretend.stays = [];

// --- the window closes ------------------------------------------------------------------------------------------
heard.length = pretend.asked.length = 0;
tell({ keep: id("Music"), on: true });
await now(all => switches(all).Music[0], "the switch");
await end();
check("what was switched last still counts", asked(), [["POST /keep", { ids: [id("Music")], keep: true }]]);

// --- the first choice ----------------------------------------------------------------------------------------------
for (const name of ["Films", "Music", "Exports", "Story worlds"])
    pretend.leave(pretend.named(name));
pretend.mustChoose = true;
heard.length = pretend.asked.length = 0;
start(HELPER);
one = await now(all => all.items?.length === 5, "the folders again");
check("too much for all of it, so nothing is chosen", [one.mustChoose, one.items.filter(({ on }) => on)], [true, []]);
tell({ keep: id("Films"), on: true });
tell({ keep: id("Music"), on: true });
await now(all => switches(all).Music?.[0], "two of them");
await still(900);
check("nothing comes before somebody says so", asked(), []);
tell({ choose: true });
await hear(all => all.done === "choose", "that it is chosen");
check("these and nothing else", asked(), [["POST /choice", { keep: [id("Films"), id("Music")] }]]);
one = await now(all => all.mustChoose === false && switches(all).Films?.[2] === 50000, "that they have come");
check("and they are here", [pretend.holds("Films"), switches(one).Films, switches(one).Exports], [["Dawn.mov", "Night.mov"], [true, 50000, 50000], [false, 0, 0]]);

pretend.drop(pretend.named("Family channel"));
pretend.mustChoose = true;
heard.length = pretend.asked.length = 0;
pretend.changed();
one = await now(all => all.mustChoose && all.items?.length === 4, "a choice where all of it fits");
check("all of it, if that is easy", one.items.every(({ on }) => on), true);
tell({ choose: true });
await hear(all => all.done === "choose", "that it is chosen");
check("then whatever is new comes too", asked(), [["POST /choice", { everything: true }]]);

// --- where it lives -------------------------------------------------------------------------------------------------
pretend.drives = [{ path: "/run/media/me/Studio disk", name: "Studio disk", totalBytes: 2e12, freeBytes: 1.2e12 }];
heard.length = pretend.asked.length = 0;
tell({ places: true });
const { places } = await hear(all => all.places, "the places");
check("where it could live", [places.map(({ path, name, isNow }) => [path, name, isNow]), places[0].free > 0, places[1].free], [[[root, "", true], ["/run/media/me/Studio disk", "Studio disk", false]], true, 1.2e12]);
tell({ check: "/run/media/me/Studio disk" });
check("why it can't live there", await hear(all => all.wrong, "why not"), { wrong: "check", why: "There isn't enough space there: Miracle Drive needs 46 GB and 12 GB is free.", code: 400 });
pretend.plan = { action: "move", path: "/run/media/me/Studio disk/Aquarius Drive", drive: "Studio disk", sameDisk: false, neededBytes: 5e4, freeBytes: 1.2e12, fileCount: 4, warnings: ["They stay as they are; Aquarius Drive gets its own folder inside."] };
tell({ check: "/run/media/me/Studio disk" });
const answer = await hear(all => all.plan, "what would come of it");
check("what would come of it", answer.plan, { picked: "/run/media/me/Studio disk", disk: "Studio disk", action: "move", isSame: false, bytes: 5e4, free: 1.2e12, notes: ["They stay as they are; Miracle Drive gets its own folder inside."] });
tell({ move: "/run/media/me/Studio disk", action: "move" });
await hear(all => all.done === "move", "that it moves");
pretend.says = { state: "moving", move: { from: root, to: pretend.plan.path, phase: "copying", doneBytes: 25000, totalBytes: 50000, canCancel: true, cancelling: false } };
pretend.changed();
one = await now(all => all.move, "how far it is");
check("how far it is", [one.state, one.move, one.items], ["moving", { to: pretend.plan.path, disk: "Studio disk", isUsual: false, phase: "copying", part: 0.5, canStop: true }, undefined]);
tell({ stay: true });
await hear(all => all.done === "stay", "that it stops");
pretend.tell("notice", { kind: "error", text: "Aquarius Drive couldn't be moved: A drive was disconnected. It is still in /home/me/Aquarius Drive, and nothing was changed." });
check("why it didn't work", await hear(all => all.wrong, "why it didn't work"), { wrong: "move", why: "Miracle Drive couldn't be moved: A drive was disconnected. It is still in /home/me/Aquarius Drive, and nothing was changed.", code: 0 });

pretend.says = { root: "/run/media/me/Studio disk/Aquarius Drive", location: { path: "/run/media/me/Studio disk/Aquarius Drive", defaultPath: root, isDefault: false, available: false, drive: "Studio disk", missing: null } };
pretend.changed();
one = await now(all => all.state === "away", "that its disk is away");
check("its disk isn't plugged in", [one.disk, one.place.disk, one.items], ["Studio disk", "Studio disk", undefined]);

// --- signing out ----------------------------------------------------------------------------------------------------------
pretend.says = {};
pretend.changed();
await now(all => all.items, "that it is back");
heard.length = pretend.asked.length = 0;
tell({ signOut: true });
await now(all => all.state === "out", "that nobody is signed in any more");
check("signed out", asked(), [["POST /logout", {}]]);

await finish();
