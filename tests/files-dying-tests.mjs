// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/files: a memory card or a drive that is dying, and names that can't be opened
// =============================================================================
// One bad spot on a card, and a folder with all its clips can't be opened any more, or some of
// them aren't in it. The parts that Files is built on leave those out, and call the copy done.
// So Files looks for them itself, and says what it can't know.
//
//   node tests/files-dying-tests.mjs /dev/shm
//
// The folder at the end is on another drive than the home folder. A bad spot can't be made without
// special rights, so it is pretended here. It needs gjs, dbus and gvfs. LOUD=1 shows what they all say.
// =============================================================================
import fs from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

import { all, check, film, finish, hear, home, job, program, put, root, start, tell, text } from "./files-try.mjs";

const other = fs.mkdtempSync(join(process.argv[2] || "/dev/shm", "miracle-dying-")), base = process.env.MIRACLE_TRY;
// What has a path of more than 4095 letters can't be asked about either, although its folder knows the name.
let deep = other;
while (deep.length < 3700)
    deep = join(deep, "d".repeat(200));
const card = join(deep, "EOS_DIGITAL"), long = "x".repeat(4096 - card.length), short = path => basename(path).replace(long, "...");
process.on("exit", () => {
    // From close by, the way to them is short enough.
    if (fs.existsSync(card))
        fs.renameSync(card, join(other, "x"));
    fs.rmSync(other, { recursive: true, force: true });
});

// What the system says of its drives. Its notes are in a file, and so is when the card was plugged in.
const notes = join(base, "notes"), asked = join(base, "asked"), bad = join(base, "bad"), mounted = "@1798500000";
program("findmnt", `for last; do :; done; case "$last" in ${other}*) set card1 '${other}';; *) set disk1 /;; esac; echo '{"filesystems": [{"source": "/dev/'$1'", "target": "'$2'"}]}'`);
program("lsblk", 'for last; do :; done; name=$(basename "$last"); printf "%s\\n" "$name" "${name%1}"');
program("systemctl", `for last; do :; done; [ "$last" = '${other}' ] && echo '${mounted}'`);
program("journalctl", `echo "$*" > '${asked}'; cat '${notes}' 2> /dev/null`);
program("sync", `[ ! -e '${bad}' ]`);
const note = (...lines) => fs.writeFileSync(notes, lines.map(line => `${line}\n`).join(""));

// GLib leaves out what it can't ask about, unless somebody only wants the names. With "broken" in its name that is
// because of an error here, and with a dot at the end because Linux doesn't open such a name on the drives of a Mac.
const worker = join(base, "worker.js");
fs.writeFileSync(worker, `
import Gio from "gi://Gio";
import GLib from "gi://GLib";
const File = Object.getPrototypeOf(Gio.File.new_for_path("/")), Files = Gio.FileEnumerator.prototype, ask = File.query_info_finish, open = File.enumerate_children_finish, next = Files.next_files_finish;
const look = file => {
    if (file.get_basename().endsWith("."))
        throw new GLib.Error(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND, "No such file or directory");
    if (file.get_basename().includes("broken"))
        throw new GLib.Error(Gio.IOErrorEnum, Gio.IOErrorEnum.FAILED, "Error when getting information: Input/output error");
};
File.query_info_finish = function (result) {
    look(this);
    return ask.call(this, result);
};
File.enumerate_children_finish = function (result) {
    look(this);
    return open.call(this, result);
};
Files.next_files_finish = function (result) {
    return next.call(this, result).filter(info => !info.has_attribute("standard::size") || !/broken|\\.$/.test(info.get_name()));
};
await import("${pathToFileURL(join(root, "apps/files/worker.js"))}");
`);
start("apps/files/worker.js", worker);
await hear(one => one.can, "that it is there");
const fine = one => [one.state, one.wrong], DONE = ["done", []], wrong = one => one.wrong.map(({ path, why }) => [short(path), why]).sort();

// --- what can't be asked about -------------------------------------------------------------------------------
put(join(card, "C0001.MOV"), "one");
process.chdir(card);
fs.writeFileSync(`C0002${long}.MOV`, "two");
fs.mkdirSync(`100NIKON${long}`);
fs.writeFileSync("C0003.MOV", "three");
fs.mkdirSync("Sound");
fs.writeFileSync("Sound/C0003.WAV", "a sound");
tell({ look: card });
let list = await hear(one => one.list === card && !one.more, "what is on the card");
check("a folder that can't be opened is shown all the same, and so is a clip", list.files.map(file => [short(file.path), file.folder, file.kind, file.size]).sort(),
    [["100NIKON...", true, "folder", 0], ["C0001.MOV", false, "video", 3], ["C0002....MOV", false, "video", 0], ["C0003.MOV", false, "video", 5], ["Sound", true, "folder", 0]]);
fs.utimesSync(`C0002${long}.MOV`, new Date(), new Date());
fs.appendFileSync("C0003.MOV", "!");
list = await hear(one => one.changed === card, "that a clip is another one now");
check("they stay in the list when something happens to them", [list.files.map(file => short(file.path)), list.gone], [["C0003.MOV"], []]);
process.chdir("/");
tell({ leave: card });
let one = await job({ copy: [card], to: film });
check("a copy brings all that can be read", [all(join(film, "EOS_DIGITAL")), text(join(film, "EOS_DIGITAL/C0003.MOV"))], [["C0001.MOV", "C0003.MOV", "Sound", "Sound/C0003.WAV"], "three!"]);
check("and says what is missing", [one.state, one.wrong.map(each => short(each.path)).sort()], ["done", ["100NIKON...", "C0002....MOV"]]);
one = await job({ move: [card], to: join(film, "..") });
check("nothing that couldn't be read is lost by moving the rest", [one.wrong.map(each => short(each.path)).sort(), fs.readdirSync(card).map(short).sort()], [["100NIKON...", "C0002....MOV"], ["100NIKON...", "C0002....MOV"]]);

// --- an error, and a name that isn't for here -------------------------------------------------------------------
const reel = join(other, "Reel"), fill = () => ["A001.mov", "A002 broken.mov", "Day 2 broken/A003.mov", "Vol. 1./A004.mov", "Day 3/A005.mov"].forEach(name => put(join(reel, name), name));
const COPY = ["A001.mov", "Day 3", "Day 3/A005.mov"], ODD = [["A002 broken.mov", "broken"], ["Day 2 broken", "broken"], ["Vol. 1.", "name"]];
fill();
tell({ look: reel });
list = await hear(one => one.list === reel && !one.more, "what is on the drive");
check("both are shown", list.files.map(file => [file.name, file.folder, file.size]).sort(), [["A001.mov", false, 8], ["A002 broken.mov", false, 0], ["Day 2 broken", true, 0], ["Day 3", true, 0], ["Vol. 1.", true, 0]]);
tell({ leave: reel });
tell({ look: join(reel, "Day 2 broken") });
check("and why there is nothing in such a folder", (await hear(one => one.list === join(reel, "Day 2 broken"), "what is in a broken folder")).wrong, "broken");
tell({ leave: join(reel, "Day 2 broken") });
one = await job({ copy: [reel], to: film });
check("each has its own reason", [wrong(one), all(join(film, "Reel"))], [ODD, COPY]);
fs.mkdirSync(join(film, "Sound"));
one = await job({ copy: fs.readdirSync(reel).map(name => join(reel, name)), to: join(film, "Sound") });
check("it is the same for whoever chose all that is in there", [one.state, wrong(one), all(join(film, "Sound"))], ["done", ODD, COPY]);
fs.unlinkSync(join(reel, "A002 broken.mov"));
fs.rmSync(join(reel, "Day 2 broken"), { recursive: true });
fs.rmSync(join(reel, "Vol. 1."), { recursive: true });

// --- a folder that only looks shorter --------------------------------------------------------------------------------
// Nobody can say what is missing in there. But the system has noted that there was something.
const ALL = ["A001.mov", "Day 3", "Day 3/A005.mov"], clear = (...names) => names.forEach(name => fs.rmSync(join(film, name), { recursive: true, force: true }));
clear("Reel", "Sound");
note("sd 0:0:0:0: [card] Asking for cache data failed", "I/O error, dev disk, sector 77 op 0x0:(READ) flags 0x0 phys_seg 1 prio class 2", "I/O error, dev card2, sector 78 op 0x0:(READ) flags 0x0 phys_seg 1 prio class 2",
    "critical target error, dev card, sector 79 op 0x3:(DISCARD) flags 0x800 phys_seg 1 prio class 2", "FAT-fs (card1): Volume was not properly unmounted. Some data may be corrupt. Please run fsck.");
one = await job({ copy: [reel], to: film });
check("errors of another drive don't matter, nor what every drive says", [fine(one), all(join(film, "Reel")), text(asked)], [DONE, ALL, `-kq -o cat --since=${mounted}\n`]);
for (const [who, line] of Object.entries({ "the drive": "critical medium error, dev card, sector 3211 op 0x0:(READ) flags 0x0 phys_seg 1 prio class 2", "the card's own format": "FAT-fs (card1): Directory bread(block 3211) failed" })) {
    clear("Reel");
    note(line);
    one = await job({ copy: [reel], to: film });
    check(`an error of ${who}`, [one.state, one.wrong, all(join(film, "Reel"))], ["done", [{ path: reel, why: "errors", name: basename(other) }], ALL]);
    clear("Reel");
    one = await job({ move: [reel], to: film });
    check("then nothing is taken off it", [wrong(one), all(join(film, "Reel")), all(reel)], [[["Reel", "errors"]], ALL, ALL]);
    one = await job({ back: "undo" });
    check("and going back leaves it alone", [one.wrong, fs.existsSync(join(film, "Reel")), all(reel)], [[], false, ALL]);
}
one = await job({ move: [join(reel, "Day 3")], to: other });
check("on the same drive nothing is copied, so nothing gets lost", [fine(one), all(join(other, "Day 3"))], [DONE, ["A005.mov"]]);
await job({ back: "undo" });
fs.unlinkSync(notes);
one = await job({ move: [reel], to: film });
check("a good drive gives it away", [fine(one), all(join(film, "Reel")), fs.existsSync(reel)], [DONE, ALL, false]);

// --- the disk in the computer, and the other side ---------------------------------------------------------------------
note("BTRFS error (device disk1): bdev /dev/disk1 errs: wr 0, rd 1, flush 0, corrupt 0, gen 0");
const now = Math.floor(Date.now() / 1000);
one = await job({ back: "undo" });
check("going back to a drive is careful, too", [wrong(one), all(join(film, "Reel")), all(reel)], [[["Reel", "errors"]], ALL, ALL]);
const since = Number(text(asked).match(/@(\d+)/)[1]);
check("the disk in the computer is asked about this job only, and it has no name", [one.wrong[0].name ?? null, since >= now && since <= now + 8], [null, true]);
fs.rmSync(reel, { recursive: true });
one = await job({ copy: [join(film, "Reel")], to: home });
check("and not at all when everything stays on it", fine(one), DONE);
fs.unlinkSync(notes);
fs.writeFileSync(bad, "");
one = await job({ move: [join(film, "Reel")], to: other });
check("when the other drive can't keep it, everything stays where it was", [one.wrong, all(join(film, "Reel"))], [[{ path: other, why: "spoiled" }], ALL]);
await finish();
