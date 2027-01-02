// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// unfinished.js: puts right what was left half done
// =============================================================================
// A part of worker.js. A file gets its real name when it is whole. Until then it
// lies there as
//
//   .miracle-1a2b3c4d.part               it is being written
//   .miracle-1a2b3c4d.old.Tower.mov      put aside until the new one has arrived, on a
//                                        drive without a Trash
//
// If the computer stops in the middle of that, or somebody pulls the drive out, one of
// these stays behind. So every folder in which something is half done is written down,
// and gets tidied at the next start, or when its drive is back.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { complain } from "../talk.js";
import { children, fileOf } from "./folders.js";

const store = Gio.File.new_for_path(`${GLib.get_user_state_dir()}/miracleos/files-unfinished.json`);
const LONG = 60 * 86400;                // a drive that is away for longer isn't waited for
const now = () => Math.round(Date.now() / 1000);

let marks = new Map();                  // folder: since when
try {
    marks = new Map(Object.entries(JSON.parse(new TextDecoder().decode(store.load_contents(null)[1]))));
} catch {
    // Everything was finished.
}
function keep() {
    try {
        if (marks.size === 0) {
            if (store.query_exists(null))
                store.delete(null);
            return;
        }
        GLib.mkdir_with_parents(store.get_parent().get_path(), 0o700);
        store.replace_contents(JSON.stringify(Object.fromEntries(marks)), null, false, Gio.FileCreateFlags.PRIVATE, null);
    } catch (error) {
        complain(error);
    }
}
export function mark(path) {
    if (!path || marks.has(path))
        return;
    marks.set(path, now());
    keep();
}
export function unmark(path) {
    if (marks.delete(path))
        keep();
}

// `settle` gives a file its name back, and `inUse` says whether a job is busy there.
export async function tidy(settle, inUse) {
    for (const [path, since] of [...marks]) {
        if (inUse(path))
            continue;
        const folder = fileOf(path);
        let done = now() - since > LONG;
        try {
            for await (const some of children(folder, "standard::name", null)) {
                for (const name of some.map(info => info.get_name())) {
                    if (inUse(path))
                        return;         // a job began here, and what it writes is not old
                    const [, end] = name.match(/^\.miracle-[0-9a-f]{8}\.(part$|old\.)/) ?? [];
                    if (end === "part")
                        folder.get_child(name).delete(null);
                    else if (end)
                        await settle(folder.get_child(name), folder, name.slice(22), false);
                    done ||= !!end;
                }
            }
        } catch {
            // Its drive isn't there, or is locked.
        }
        // A folder without anything in it can also be the place where the drive was.
        if (done)
            unmark(path);
    }
}
