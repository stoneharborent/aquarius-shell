// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/files/plan.js, actually run: would you find your clip, and is it safe?
// =============================================================================
// A folder that is copied into itself, a second clip that takes the name of the
// first, an undo that puts things somewhere else: nobody should find out about
// that with their own footage. Run it with:  node tests/files-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "apps/files/plan.js"), "utf8").replace(/^\.pragma library$/m, "");
const p = vm.createContext({});
vm.runInContext(source, p, { filename: "apps/files/plan.js" });

let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}
const file = (name, more) => ({ path: `/f/${name}`, name, folder: false, kind: "video", size: 1, changed: 1, ...more });

// --- what something is ----------------------------------------------------------------
check("the folders of a project", ["Footage", "Sound", "Scripts", "Exports", "Stills", "Day 2"].map(p.signOf), ["film", "sound", "page", "download", "photo", "folder"]);
check("a camera folder, but not a cameo", ["Cam A", "Camera B", "Cameo"].map(p.signOf), ["film", "film", "folder"]);
check("the folders of Miracle Drive", ["Films", "Family channel", "Music", "Thumbnails", "Story worlds", "Archive"].map(p.signOf), ["film", "video", "sound", "photo", "book", "folder"]);
check("a word in another one is something else", ["Worldwide", "Folklore", "Reeling", "Facebook"].map(p.signOf), ["folder", "folder", "folder", "folder"]);
check("a RED clip is a folder", [p.isClip(file("A001_C001.RDC", { folder: true })), p.isClip(file("A001.RDM", { folder: true }))], [true, false]);
check("what they are together", [[file("a")], [file("a"), file("b", { kind: "image" })], [file("b", { kind: "image" })], [file("d", { folder: true })], []].map(p.wordFor), ["clips", "files", "photos", "folders", "files"]);
check("which of them one app can open", [["a.mov", "b.MP4"], ["a.pdf", "b.PDF"], ["a.fountain", "b.pdf"], ["a.mov", "b.wav"]].map(names => p.alike(names.map(name => file(name, { kind: { mov: "video", MP4: "video", wav: "audio" }[name.slice(2)] || "text" })))), [true, true, false, false]);
check("the small one next to a clip", p.smallOnes("DSC_0012.R3D").slice(0, 2), ["DSC_0012.MP4", "DSC_0012.mp4"]);
check("a clip is not its own small one", p.smallOnes("DSC_0012.MOV").includes("DSC_0012.MOV"), false);
check("an MP4 has none", p.smallOnes("DSC_0012.MP4"), []);

// --- how it is written -------------------------------------------------------------------
check("sizes", [0, 1, 999, 1000, 6.2e9, 9.96e9, 214e9, 999.6e9, 2e12].map(p.sizeText), ["0 bytes", "1 byte", "999 bytes", "1 KB", "6.2 GB", "10 GB", "214 GB", "1 TB", "2 TB"]);
check("lengths", [0, 18, 64, 3730, 59.6].map(p.lengthText), ["0:00", "0:18", "1:04", "1:02:10", "1:00"]);
check("frames a second", ["24000/1001", "25/1", "60000/1001", "0/0"].map(rate => p.rateText(p.rateOf(rate))), ["23.98", "25", "59.94", ""]);
check("pictures", [[3840, 2160, 24000 / 1001], [4096, 2160, 24], [6144, 3240, 25], [1920, 1080, 30], [1920, 816, 24], [2160, 3840, 30], [6048, 4032, 0], [2704, 1520, 60], [0, 0, 0]].map(one => p.pictureText(...one)),
    ["4K, 23.98", "4K, 24", "6K, 25", "1080p, 30", "1920 x 816, 24", "4K, 30", "6048 x 4032", "2.7K, 60", ""]);
check("cameras", ["NIKON ZR\0\0", "KOMODO-X", "V-RAPTOR XL", "iPhone 17 Pro", "Canon EOS R5", "", undefined].map(p.cameraText), ["ZR", "Komodo-X", "V-Raptor XL", "iPhone 17 Pro", "EOS R5", "", ""]);
check("scenes", ["Scene 4, take 3.mov", "S04_T03.mov", "sc12a-tk2", "scene 7.mp4", "S01E02.mkv", "Tower, close.mov", "Days 4 to 5", "class4 t3x"].map(p.sceneOf),
    [{ scene: "4", take: "3" }, { scene: "4", take: "3" }, { scene: "12A", take: "2" }, { scene: "7", take: "" }, { scene: "", take: "" }, { scene: "", take: "" }, { scene: "", take: "" }, { scene: "", take: "" }]);
check("a name without its ending", [p.shortName(file("Hands.mov")), p.shortName(file("notes.txt", { kind: "other" })), p.shortName(file("Day.1", { folder: true }))], ["Hands", "notes.txt", "Day.1"]);
check("time that is left", [p.timeLeft(50, 100, 10), p.timeLeft(50, 100, 1), p.timeLeft(0, 100, 10), p.timeLeft(100, 100, 10)], [10, 0, 0, 0]);

// --- the order -------------------------------------------------------------------------------
const names = files => files.map(one => one.name);
const some = [file("Clip 10", { size: 5, changed: 1 }), file("clip 9", { size: 9, changed: 3 }), file("Élan", { size: 1, changed: 2 }), file("Zebra", { folder: true, changed: 9 }), file("day 2", { folder: true, changed: 1 })];
check("by name, folders first", names(p.order(some, "name", false)), ["day 2", "Zebra", "clip 9", "Clip 10", "Élan"]);
check("turned round, folders are still first", names(p.order(some, "name", true)), ["Zebra", "day 2", "Élan", "Clip 10", "clip 9"]);
check("the newest first", names(p.order(some, "new", false)), ["Zebra", "day 2", "clip 9", "Élan", "Clip 10"]);
check("the largest first, folders by name", names(p.order(some, "size", false)), ["day 2", "Zebra", "clip 9", "Clip 10", "Élan"]);
check("the longest first", names(p.order(some.slice(0, 3), "length", false, one => one.size)), ["clip 9", "Clip 10", "Élan"]);
check("very long numbers", names(p.order([file("20261227184000000000001"), file("20261227184000000000000")], "name", false)), ["20261227184000000000000", "20261227184000000000001"]);

// --- choosing ---------------------------------------------------------------------------------
const paths = ["a", "b", "c", "d", "e"];
check("one click", p.pick(paths, ["a", "b"], "a", "d", "only"), { chosen: ["d"], from: "d" });
check("one more", p.pick(paths, ["a"], "a", "d", "also"), { chosen: ["a", "d"], from: "d" });
check("one less", p.pick(paths, ["a", "d"], "a", "a", "also"), { chosen: ["d"], from: "a" });
check("up to here, backwards", p.pick(paths, ["d"], "d", "b", "until"), { chosen: ["b", "c", "d"], from: "d" });
check("from something that is gone", p.pick(paths, [], "x", "b", "until"), { chosen: ["b"], from: "b" });
// Three across, seven files: 0 1 2 / 3 4 5 / 6
check("the arrow keys", [p.step(4, "up", 3, 7, 2), p.step(4, "down", 3, 7, 2), p.step(6, "down", 3, 7, 2), p.step(1, "up", 3, 7, 2), p.step(6, "right", 3, 7, 2), p.step(0, "left", 3, 7, 2), p.step(-1, "right", 3, 7, 2)], [1, 6, 6, 1, 6, 0, 0]);
check("whole pages", [p.step(6, "above", 3, 7, 2), p.step(1, "below", 3, 7, 2), p.step(3, "above", 3, 7, 2), p.step(2, "last", 3, 7, 2), p.step(0, "first", 3, 0, 2)], [0, 6, 0, 6, -1]);
const words = ["Dawn", "Hands", "Horizon", "Élan", "Tower"];
check("typing a letter", [p.jump(words, "h", -1), p.jump(words, "h", 1), p.jump(words, "h", 2), p.jump(words, "hh", 1)], [1, 2, 1, 2]);
check("typing more", [p.jump(words, "ho", 1), p.jump(words, "e", 0), p.jump(words, "x", 0), p.jump([], "a", -1), p.jump(words, "", 0)], [2, 3, -1, -1, -1]);
check("a frame round two rows", p.framed(100, 50, 300, 200, 3, 152, 164, 138, 106, 7), [0, 1, 3, 4]);
check("between the tiles is nothing", p.framed(140, 110, 150, 160, 3, 152, 164, 138, 106, 7), []);

// --- Miracle Drive -----------------------------------------------------------------------------------
const half = { doneBytes: 50, totalBytes: 100 };
check("nothing to say about what is in step", [undefined, { state: "partly", files: 3 }, { state: "leaving" }].map(p.signFor), [null, null, null]);
check("an arrow down for what isn't here", [{ state: "away" }, { state: "coming" }].map(p.signFor), [{ glyph: "get", part: -1, warns: false }, { glyph: "get", part: -1, warns: false }]);
check("a ring while it is on its way", [{ state: "coming", ...half }, { state: "sending", doneBytes: 120, totalBytes: 100 }].map(p.signFor), [{ glyph: "get", part: 0.5, warns: false }, { glyph: "send", part: 1, warns: false }]);
check("none for what only waits", [{ state: "edited", ...half }, { state: "waiting", ...half }].map(p.signFor), [{ glyph: "send", part: -1, warns: false }, { glyph: "lock", part: -1, warns: false }]);
check("a warning when it can't go on", [{ state: "noRoom", ...half }, { state: "never", reason: "x" }].map(p.signFor), [{ glyph: "get", part: -1, warns: true }, { glyph: "alert", part: -1, warns: true }]);
check("what isn't here can be seen through", [p.seenOf(file("a"), { state: "sending" }), p.seenOf(file("a", { away: true }), undefined), p.seenOf(file("a", { away: true }), { state: "coming" })], [1, 0.4, 0.72]);
const choices = states => p.choicesFor(states.map(state => state && { state }));
check("what is only there can be brought here", choices(["away"]), { bring: true, let: false });
check("what is here can go, also while it still comes", [choices([""]), choices(["coming"]), choices(["sending"])], [{ bring: false, let: true }, { bring: false, let: true }, { bring: false, let: true }]);
check("and for some of each there are both", [choices(["partly"]), choices(["away", ""])], [{ bring: true, let: true }, { bring: true, let: true }]);
check("nothing for what never gets there, or goes already", choices(["never", "leaving"]), { bring: false, let: false });

// --- where things are ----------------------------------------------------------------------------
const known = [{ name: "Home", folder: "/home/r" }, { name: "Footage", folder: "/home/r/film/Footage" }];
check("the way to a folder", p.trail("/home/r/film/Footage/Day 1", known), [{ name: "Footage", folder: "/home/r/film/Footage" }, { name: "Day 1", folder: "/home/r/film/Footage/Day 1" }]);
check("outside of every place", p.trail("/usr/share", known).map(one => one.folder), ["/", "/usr", "/usr/share"]);
check("a name that only begins the same", p.isInside("/home/r2", "/home/r"), false);
check("the drive it is on", ["/run/media/r/T7 Shield/Film", "/run/media/r", "/home/r/run/media/x/y"].map(p.driveIn), ["T7 Shield", "", ""]);
check("nothing goes into itself", p.goingTo(["/a/b", "/a/c"], "/a/b/d", false), ["/a/c"]);
check("moving to the same folder does nothing", [p.goingTo(["/a/b"], "/a", false), p.goingTo(["/a/b"], "/a", true)], [[], ["/a/b"]]);
check("the folder above", ["/home/r/film/", "/home", "/", "trash:///Old/Day 1", "trash:///Old", "trash:///"].map(p.parentOf), ["/home/r", "/", "/", "trash:///Old", "trash:///", "trash:///"]);

// --- folders beside each other --------------------------------------------------------------------
check("all of them on the way", p.columns("/home/r", "/home/r/film/Footage", ""), ["/home/r", "/home/r/film", "/home/r/film/Footage"]);
check("and the one that is open from there", [p.columns("/home/r", "/home/r", "/home/r/film"), p.columns("/", "/usr", "/usr/share")], [["/home/r", "/home/r/film"], ["/", "/usr", "/usr/share"]]);
check("in the Trash too", p.columns("trash:///", "trash:///Old", "trash:///Old/Day 1"), ["trash:///", "trash:///Old", "trash:///Old/Day 1"]);
check("a strip that has room stays", [p.slid(0, 900, 660, 440, 660), p.slid(300, 900, 660, 440, 660)], [0, 0]);
check("a longer one goes on to its end", p.slid(0, 700, 1100, 660, 1100), 400);
check("but no further than to where somebody works", p.slid(0, 400, 1100, 440, 1100), 440);
check("and back to there", [p.slid(400, 700, 1100, 220, 440), p.slid(400, 700, 1100, 660, 880)], [220, 400]);
check("a frame over rows", [p.rowsIn(50, 10, 38, 5), p.rowsIn(-20, 30, 38, 5), p.rowsIn(180, 400, 38, 5), p.rowsIn(200, 400, 38, 5)], [[0, 1], [0], [4], []]);

// --- what can be seen of a list ---------------------------------------------------------------------
// Ten rows of 38 with 8 of air around them, and room for four.
const list = (at, more) => ({ count: 10, originY: 0, topMargin: 8, bottomMargin: 8, contentHeight: 380, height: 160, contentY: at, ...more,
    positionViewAtIndex(row) { this.contentY = Math.max(Math.min(this.contentY, row * 38), (row + 1) * 38 - this.height); } });
const brought = (at, row, across = 1) => {
    const one = list(at);
    p.bring(one, row, across, 0);
    return one.contentY;
};
check("from its first air to its last", [p.ends(list(0)), p.ends(list(0, { contentHeight: 76 }))], [[-8, 228], [-8, -8]]);
check("a row that can be seen moves nothing", brought(40, 3), 40);
check("another one comes just into view", [brought(-8, 5), brought(200, 2)], [68, 76]);
check("the first and the last with their air", [brought(100, 0), brought(0, 9)], [-8, 228]);
check("and so does all of their row in a grid", [brought(100, 2, 3), brought(0, 8, 5)], [-8, 228]);
const taken = list => name => list.includes(name);
check("a free name", p.freeName("Tower.mov", false, taken(["Tower.mov", "Tower 2.mov"])), "Tower 3.mov");
check("a name with a number keeps it", p.freeName("Scene 4.mov", false, taken(["Scene 4.mov"])), "Scene 4 2.mov");
check("two endings", p.freeName("cards.tar.gz", false, taken(["cards.tar.gz"])), "cards 2.tar.gz");
check("a folder with a dot", p.freeName("Day.One", true, taken(["Day.One"])), "Day.One 2");
const twins = ["Tower.mov", "Tower copy.mov", "Day 2", "Day 2 copy"];
check("a copy beside the first one", ["Hands.mov", "Tower.mov", "Tower copy.mov", "Day 2 copy"].map(name => p.freeName(name, false, taken(["Hands.mov", ...twins]), "%1 copy")),
    ["Hands copy.mov", "Tower copy 2.mov", "Tower copy 2.mov", "Day 2 copy 2"]);
check("and in other words", [p.freeName("Turm.mov", false, taken(["Turm.mov"]), "Kopie von %1"), p.freeName("$& copy", true, taken(["$& copy"]), "%1 copy")], ["Kopie von Turm.mov", "$& copy 2"]);
check("a hidden file", p.freeName(".profile", false, taken([".profile"])), ".profile 2");
check("what is chosen while renaming", [p.wordsOf("Tower.mov", false), p.wordsOf("Day.One", true), p.wordsOf(".profile", false)], [5, 7, 8]);
check("names that can't be", [p.wrongName(" ", false), p.wrongName("a/b", false), p.wrongName("é".repeat(128), false), p.wrongName("a", true), p.wrongName("Day 1", false)], ["empty", "sign", "long", "taken", ""]);

check("a name for a drive", [p.nameOnDrive("Scene 4: take 3?"), p.nameOnDrive("the end..."), p.nameOnDrive("Pilot 1/2"), p.nameOnDrive("Tower.mov")], ["Scene 4- take 3-", "the end", "Pilot 1-2", "Tower.mov"]);
check("the folders of a project, in order", p.projectOrder(["Exports", "Day 2", "Scripts", "Day 10", "Sound", "Footage"].map(name => ({ name }))).map(one => one.name), ["Footage", "Sound", "Scripts", "Day 2", "Day 10", "Exports"]);
check("cards from a camera", [["A001_1223AB.RDM", "x"], ["DCIM", "NIKON001"], ["dcim"], ["PRIVATE"], ["Movies"]].map(p.cardIn), ["RED", "Nikon", "Camera", "Camera", ""]);
check("what a drive is called", [p.driveName("64 GB Volume", "Camera"), p.driveName("NIKON ZR  ", "Nikon"), p.driveName("NO NAME", "Nikon"), p.driveName("2.0 TB Volume", ""), p.driveName("Backup drive", "")], ["", "NIKON ZR", "", "", "Backup drive"]);

// --- undoing ----------------------------------------------------------------------------------------
check("the last thing first", p.opposite([["binned", "/a", "7"], ["made", "/a", "/x/a"], ["moved", "/b", "/c"]]), [["move", "/c", "/b"], ["bin", "/a"], ["restore", "/a", "7"]]);

// --- what a camera writes into a clip --------------------------------------------------------------------
const long = (n, count = 4) => Array.from({ length: count }, (_, at) => Math.floor(n / 256 ** (count - 1 - at)) % 256);
const text = words => [...words].map(letter => letter.charCodeAt(0));
const boxed = (name, inside) => [...long(inside.length + 8), ...text(name), ...inside];
const note = (tag, format, count, value) => [...long(tag), ...long(format, 2), ...long(count, 2), ...value];
const notes = [...note(1, 2, 6, text("NIKON\0")), ...note(2, 2, 9, text("NIKON ZR\0")), ...note(0x13, 4, 2, [...long(467), ...long(0)]), ...note(0x12, 2, 20, text("2026:12:23 06:12:40\0"))];
const bytesOf = list => (from, count) => Uint8Array.from(list.slice(from, from + count));
const clip = [...boxed("ftyp", text("qt  ")), ...boxed("wide", []), ...boxed("mdat", new Array(500).fill(7)),
    ...boxed("moov", [...boxed("mvhd", new Array(100).fill(0)), ...boxed("udta", [...boxed("NCDT", [...boxed("NCHD", [1, 2]), ...boxed("NCTG", notes)])])])];
check("a Nikon says what it is", p.nikonFacts(bytesOf(clip), clip.length), { camera: "NIKON ZR", shot: "2026:12:23 06:12:40" });
const large = [...long(1), ...text("mdat"), ...long(16 + 500, 8), ...new Array(500).fill(7)];
check("a large clip has longer lengths", p.box(bytesOf([...large, ...boxed("moov", [1, 2, 3])]), 0, large.length + 11, ["moov"]), [large.length + 8, large.length + 11]);
check("another camera doesn't", p.nikonFacts(bytesOf(boxed("moov", boxed("udta", []))), 16), {});
check("rubbish is not a clip", [p.nikonFacts(bytesOf(new Array(64).fill(0)), 64), p.nikonFacts(bytesOf([]), 0), p.redFacts(bytesOf([]))], [{}, {}, {}]);
const reds = [...text("\0\x0f\x10\0Edge code\0\0"), ...long(4 + 9, 2), ...long(0x1071, 2), ...text("KOMODO-X\0"), ...long(4 + 15, 2), ...long(0x1005, 2), ...text("20261223061240\0")];
const head = [...text("RED2"), ...new Array(0x38).fill(0), 1, 0, 0, 1, ...text("rdi\x01"), ...long(0), ...long(6144), ...long(3240), 0x11, 2, ...long(1001, 2), ...long(24000), ...long(reds.length, 2), ...reds];
const redClip = [...long(head.length + 4), ...head, ...new Array(50).fill(9)];
check("a RED says what it is", p.redFacts(bytesOf(redClip)), { width: 6144, height: 3240, rate: 24000 / 1001, camera: "KOMODO-X", shot: "2026:12:23 06:12:40" });
check("a moment", [new Date(p.moment("2026:12:23 06:12:40")).getHours(), p.moment("0000:00:00 00:00:00"), p.moment("")], [6, 0, 0]);

console.log(`  ${done - failed} of ${done} checks on apps/files/plan.js passed`);
process.exit(failed ? 1 : 0);
