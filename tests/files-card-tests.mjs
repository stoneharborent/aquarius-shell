// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/files: a camera card with a bad spot
// =============================================================================
// As real as it gets without breaking one. Linux can pretend that a card reader is plugged in, with
// a spot on its card that can't be read. Here that is in the middle of the folder with the clips.
// On a card in the older format (FAT) some of them are just not there any more then, and neither
// `ls` nor `cp` nor `rsync` says a word. On a newer one (exFAT) the folder can't be opened at all.
//
//   node tests/files-card-tests.mjs
//
// It needs gjs, dbus, gvfs, dosfstools and exfatprogs, a Linux with the module scsi_debug, and somebody who
// may use sudo without being asked. GitHub's computers have that. tests/files-dying-tests.mjs runs anywhere.
// =============================================================================
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { userInfo } from "node:os";
import { basename, join } from "node:path";

import { all, check, film, finish, hear, job, start, tell } from "./files-try.mjs";

const system = (command, input = "") => execFileSync("sudo", ["-n", "sh", "-c", command], { encoding: "utf8", input }), disks = () => fs.readdirSync("/sys/block");
const { uid, gid, username } = userInfo(), there = `/run/media/${username}/EOS_DIGITAL`, dcim = join(there, "DCIM"), clips = join(dcim, "100NIKON"), CLIPS = 300;
const second = async () => new Promise(next => setTimeout(next, 1100));     // the system's notes are told apart by the second
const names = folder => fs.readdirSync(folder).sort(), arrived = () => (all(join(film, "DCIM")) ?? []).filter(name => name.endsWith(".MOV"));
const reasons = one => one.wrong.map(({ path, why, name }) => [basename(path), why, name ?? ""]).sort();

start();
await hear(one => one.can, "that it is there");
for (const [kind, make, spot] of [["vfat", "mkfs.vfat -I -F 32 -s 1 -n EOS_DIGITAL", Buffer.from("C0150   MOV")], ["exfat", "mkfs.exfat -L EOS_DIGITAL", Buffer.from("C0150.MOV", "utf16le")]]) {
    const before = disks();
    system("modprobe scsi_debug dev_size_mb=96 removable=1 medium_error_count=1 && udevadm settle");
    const disk = `/dev/${disks().find(name => !before.includes(name))}`, plug = async () => {
        await second();
        system(`echo 3 > /proc/sys/vm/drop_caches; mkdir -p '${there}' && mount -t ${kind} -o uid=${uid},gid=${gid} ${disk} '${there}'`);
    };
    system(`${make} ${disk}`);
    await plug();
    for (let n = 1; n <= CLIPS; n++) {
        fs.mkdirSync(clips, { recursive: true });
        fs.writeFileSync(join(clips, `C${String(n).padStart(4, "0")}.MOV`), `clip ${n}\n`.repeat(40));
    }
    fs.mkdirSync(join(dcim, "101NIKON"));
    fs.writeFileSync(join(dcim, "101NIKON/C0301.MOV"), "one more");
    system(`umount '${there}'`);
    await plug();
    let one = await job({ copy: [dcim], to: film });
    check(`${kind}: a good card says nothing`, [one.state, one.wrong, arrived().length], ["done", [], CLIPS + 1]);
    await job({ back: "undo" });

    // --- the same card, but one spot of it can't be read any more --------------------------------------------
    system(`umount '${there}'`);
    const sector = execFileSync("sudo", ["-n", "cat", disk], { maxBuffer: 2 ** 28 }).indexOf(spot) / 512 | 0;
    system(`echo ${sector} > /sys/module/scsi_debug/parameters/medium_error_start && echo 2 > /sys/bus/pseudo/drivers/scsi_debug/opts`);
    await plug();
    tell({ look: clips });
    const list = await hear(one => one.list === clips && !one.more, "what is on the card");
    tell({ leave: clips });
    console.log(`  ${kind}: of ${CLIPS} clips, Linux shows ${list.files.length}`);
    const left = kind === "vfat" ? names(clips) : [], WRONG = [["DCIM", "errors", "EOS_DIGITAL"], ...kind === "vfat" ? [] : [["100NIKON", "broken", ""]]].sort();
    check(`${kind}: the folder is what Linux shows of it`, [list.files.length, list.wrong ?? ""], [left.length, kind === "vfat" ? "" : "broken"]);
    check(`${kind}: and that isn't all`, left.length < CLIPS, true);
    one = await job({ copy: [dcim], to: film });
    check(`${kind}: what can be read is copied, and it says that the card has errors`, [one.state, reasons(one), arrived().length], ["done", WRONG, left.length + 1]);
    await job({ back: "undo" });
    one = await job({ move: [dcim], to: film });
    check(`${kind}: nothing is taken off such a card`, [one.state, reasons(one), arrived().length, names(dcim), names(join(dcim, "101NIKON"))], ["done", WRONG, left.length + 1, ["100NIKON", "101NIKON"], ["C0301.MOV"]]);
    await job({ back: "undo" });
    system(`umount '${there}' && rmdir '${there}' && modprobe -r scsi_debug`);
}
await finish();
