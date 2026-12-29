// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/files/worker.js and Miracle Drive: is everything shown, and does it come?
// =============================================================================
// Files with a folder of Miracle Drive, of which some files are only in Miracle Drive.
// Instead of the real service it talks with a pretended one (pretend-cloud.mjs), and in
// the end the test looks at what really lies in the folder.
//
//   node tests/files-cloud-tests.mjs
//
// It needs gjs with libsoup, dbus and gvfs. LOUD=1 shows what they all say.
// =============================================================================
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { all, check, film, finish, hear, heard, helper, home, job, over, put, start, tell, text } from "./files-try.mjs";
import { PretendCloud } from "./pretend-cloud.mjs";

const drive = join(home, "Miracle Drive"), films = join(drive, "Films"), still = time => new Promise(done => setTimeout(done, time));
const names = files => files.map(file => `${file.name}${file.away ? " (away)" : ""}`).sort();

// --- before there is one ---------------------------------------------------------------------------
start();
await hear(one => one.can, "that it is there");
let cloud = (await hear(one => one.cloud, "that there is no Miracle Drive")).cloud;
check("without the service nothing is shown", cloud, { root: "", state: "", lost: "", disk: "", chooses: false, waits: false, rows: [] });
put(join(films, "Dawn.mov"), "dawn", "2026-12-22T06:12:40Z");
tell({ look: films });
check("its folder is one like all others", names((await hear(one => one.list === films, "Films")).files), ["Dawn.mov"]);
fs.rmSync(films, { recursive: true });
await hear(one => one.list === films && one.wrong === "gone", "that Films is gone");
tell({ leave: films });

// --- the left column, and what is in a folder --------------------------------------------------------------
const pretend = await PretendCloud.start({ root: drive, runtime: process.env.AQUARIUS_SYNC_RUNTIME, store: join(process.env.MIRACLE_TRY, "store") });
pretend.put("Films/Dawn.mov", { text: "dawn" });
pretend.put("Films/Moon rise.mov", { text: "moon rise", here: false, day: "2026-12-22T18:40:10.700Z" });
pretend.put("Films/Raw/A001.mov", { text: "a001", here: false });
pretend.put("Films/Raw/A002.mov", { text: "a002!", here: false });
pretend.put("Story worlds/Map.png", { text: "map" });
pretend.put("Family channel/Lake.mov", { text: "lake", here: false });
cloud = (await hear(one => one.cloud?.rows.length === 3, "its folders")).cloud;
check("its folders are shown, and which of them are here", cloud.rows.map(row => [row.name, row.path, row.here, row.mark?.state ?? ""]),
    [["Films", films, true, "partly"], ["Story worlds", join(drive, "Story worlds"), true, ""], ["Family channel", join(drive, "Family channel"), false, ""]]);
heard.length = 0;
tell({ look: films });
let list = await hear(one => one.list === films, "Films");
check("what is only in Miracle Drive is in the list, too", names(list.files), ["Dawn.mov", "Moon rise.mov (away)", "Raw (away)"]);
const moon = pretend.named("Films/Moon rise.mov"), raw = pretend.named("Films/Raw");
check("as a file like the others", list.files.find(file => file.name === "Moon rise.mov"), { path: join(films, "Moon rise.mov"), name: "Moon rise.mov", folder: false, kind: "video", size: 9,
    changed: Date.parse("2026-12-22T18:40:10Z") / 1000, away: true, id: moon.id, version: moon.version });
check("and a folder says what it holds", list.files.find(file => file.folder).holds, { files: 2, bytes: 9 });
await still(300);
check("and it isn't told twice", heard.filter(one => one.list || one.changed || one.marks).length, 0);

// --- a folder that isn't here at all -----------------------------------------------------------------------------
const lake = join(drive, "Family channel");
tell({ look: lake });
list = await hear(one => one.list === lake, "a folder that isn't here");
check("a folder that isn't here opens as well", [list.wrong ?? "", list.away, names(list.files)], ["", true, ["Lake.mov (away)"]]);
tell({ look: join(films, "Raw") });
check("and one in a folder that is here", names((await hear(one => one.list === join(films, "Raw"), "Raw")).files), ["A001.mov (away)", "A002.mov (away)"]);
tell({ look: join(drive, "Nothing") });
check("one that nobody has is gone", (await hear(one => one.list === join(drive, "Nothing"), "Nothing")).wrong, "gone");

// --- a project whose folders are in it ------------------------------------------------------------------------------
const rowsOf = async (folder, what, fits = () => true) => (await hear(one => one.inside === folder && fits(one.rows), what)).rows.map(row => [row.name, row.count, row.away ?? false, row.mark?.state ?? ""]);
tell({ inside: drive });
check("a project's folders in the order of the work, and how much is in them", await rowsOf(drive, "the folders of a project"),
    [["Films", 3, false, "partly"], ["Family channel", 1, true, ""], ["Story worlds", 1, false, ""]]);
tell({ inside: lake });
check("a project that isn't here isn't gone", [(await hear(one => one.inside === lake, "a project that isn't here")).wrong ?? ""], [""]);
put(join(drive, "Story worlds/Lore.md"));
check("a new file counts", (await rowsOf(drive, "the new number"))[2], ["Story worlds", 2, false, ""]);
fs.rmSync(join(drive, "Story worlds/Lore.md"));
await rowsOf(drive, "the old number");
tell({ outside: lake });

// --- it comes, and goes ---------------------------------------------------------------------------------------------
moon.kept = true;
Object.assign(moon, { done: 3 });
heard.length = 0;
pretend.changed();
check("what is on its way says how far it is", (await hear(one => one.marks === films, "the marks")).of, { "Moon rise.mov": { state: "coming", doneBytes: 3, totalBytes: 9 } });
check("also in the left column", (await hear(one => one.cloud, "the left column")).cloud.rows[0].mark, { state: "coming", files: 1, doneBytes: 7, totalBytes: 13 });
check("and the list stays as it is", heard.filter(one => one.changed).length, 0);
heard.length = 0;
pretend.arrive("Films/Moon rise.mov");
pretend.changed();
const come = await hear(one => one.changed === films, "the clip");
check("when it has come, it is the same file in the same place", [come.files, come.gone],
    [[{ path: join(films, "Moon rise.mov"), name: "Moon rise.mov", folder: false, kind: "video", size: 9, changed: Date.parse("2026-12-22T18:40:10Z") / 1000 }], []]);
check("and has no mark any more", (await hear(one => one.marks === films, "the marks")).of, {});
check("a project counts the same", heard.filter(one => one.inside).every(one => one.rows[0].count === 3), true);
await still(1200);
check("nothing blinked", heard.filter(one => one.changed).length, 0);
heard.length = 0;
pretend.leave(moon);
pretend.changed();
const went = await hear(one => one.changed === films, "that it left");
check("what leaves this computer stays in the list", [names(went.files), went.gone], [["Moon rise.mov (away)"], []]);
await still(1200);
check("and that didn't blink either", heard.filter(one => one.changed).length, 0);

// --- what it looks like ------------------------------------------------------------------------------------------------
const clip = join(process.env.MIRACLE_TRY, "clip.mov"), photo = join(process.env.MIRACLE_TRY, "photo.jpg");
const make = (...words) => spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", ...words], { stdio: "ignore" }).status === 0;
const isMade = make("testsrc2=size=1280x720:rate=24000/1001:duration=30", "-g", "48", "-b:v", "20M", "-pix_fmt", "yuv420p", clip) && make("testsrc2=size=1600x1200", "-frames:v", "1", photo);
if (isMade && !helper.errors.includes("can't be made here")) {
    for (const [name, from] of [["Clouds.mov", clip], ["Photo.jpg", photo], ["Take 1.R3D", photo], ["Take 1.mov", clip]])
        pretend.put(`Films/${name}`, { from, here: false });
    heard.length = 0;
    pretend.changed();
    const far = Object.fromEntries((await hear(one => one.changed === films, "the clips")).files.map(file => [file.name, file]));
    pretend.streamed = 0;
    tell({ about: [far["Clouds.mov"], far["Photo.jpg"], far["Take 1.R3D"]] });
    const about = async (name, fits = one => one.picture !== "") => hear(one => one.about === far[name].path && fits(one), `what ${name} looks like`);
    const clouds = await about("Clouds.mov", one => one.seconds > 0);
    check("a clip that isn't here has a picture and a length", [fs.existsSync(clouds.picture), clouds.seconds], [true, 30]);
    check("a photo has one, too", fs.existsSync((await about("Photo.jpg")).picture), true);
    check("a camera's own format is shown by its small copy", (await about("Take 1.R3D", one => one.seconds > 0)).seconds, 30);
    const before = pretend.streamed;
    tell({ large: far["Clouds.mov"].path, ...far["Clouds.mov"] });
    check("the large one was made in the same go", [fs.existsSync((await hear(one => one.large, "a large picture")).picture), pretend.streamed - before], [true, 0]);
    tell({ facts: far["Clouds.mov"].path, ...far["Clouds.mov"] });
    const facts = await hear(one => one.facts, "what is known about it");
    check("and it says what it is", [facts.seconds, facts.width, facts.height, facts.rate], [30, 1280, 720, 24000 / 1001]);
    // It comes, and what was made stays.
    const now = pretend.streamed;
    pretend.named("Films/Clouds.mov").kept = true;
    pretend.arrive("Films/Clouds.mov");
    pretend.changed();
    const here = (await hear(one => one.changed === films && one.files.some(file => file.name === "Clouds.mov" && !file.away), "the clip")).files.find(file => file.name === "Clouds.mov");
    heard.length = 0;
    tell({ about: [here] });
    const same = await about("Clouds.mov", one => one.seconds > 0);
    check("when it comes, it has all that already", [same.picture, same.seconds, pretend.streamed - now], [clouds.picture, 30, 0]);
} else {
    console.log("  SKIP no ffmpeg or no GNOME here, so nothing has a picture");
}
tell({ added: moon.path ?? join(films, "Moon rise.mov"), id: moon.id });
check("it says on which device it was added", (await hear(one => one.added, "where it is from")).device, "Phone");

// --- nobody is signed in, or the service is gone -------------------------------------------------------------------------
const stands = async (fits, what) => (await hear(one => one.cloud && fits(one.cloud), what)).cloud, nothing = { root: "", lost: "", disk: "", chooses: false, waits: false, rows: [] };
heard.length = 0;
pretend.signedIn = false;
pretend.changed();
check("nobody is signed in", await stands(one => one.state === "out", "that nobody is signed in"), { root: "", state: "out", ...nothing });
pretend.ask = { server: pretend.nearby[0].server, link: "", email: null, state: "waiting", expiresAt: "", why: null };
pretend.changed();
await still(300);
check("a code for a phone is nothing to wait for", heard.filter(one => one.cloud).length, 0);
pretend.ask = { ...pretend.ask, email: "jonah@example.com" };
pretend.changed();
check("but an account is", (await stands(() => true, "that somebody waits")).waits, true);
pretend.signIn("jonah@example.com", "Neo", true);
pretend.changed();
cloud = await stands(one => one.rows.length > 0, "the folders");
check("somebody is in, and hasn't chosen yet what stays", [cloud.root, cloud.state, cloud.chooses, cloud.waits], [drive, "", true, false]);
await pretend.close();
check("the service is gone, and somebody is still signed in", await stands(one => one.state !== "", "that it doesn't answer"), { root: "", state: "none", ...nothing });
await pretend.open();
check("and it is back", (await stands(one => one.rows.length > 0, "the folders again")).rows, cloud.rows);

await finish();
