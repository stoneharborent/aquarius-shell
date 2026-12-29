// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// voice.js: recording what somebody says
// =============================================================================
// A part of worker.js. ear.js does the recording, in a program of its own. Until it is over,
// the sound lies in a folder of ours, together with where it belongs:
//
//   ~/.local/state/miracleos/notes/.recording/5f0c21ab/
//     to.json                       {"to": "film/Tower.md", "moment": "2026-12-28 18.31"}
//     Voice 2026-12-28 18.31.m4a
//
// Whoever puts it away takes the sound out first and then calls gone(). So if the computer goes
// off in the middle of it, leftOver() finds it the next time.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { later, sleepAgain, stayAwake, wait } from "../talk.js";
import { COPIES } from "./couch.js";
import * as Disk from "./disk.js";

const { join } = Disk;
const TALKS = join(COPIES, ".recording"), EAR = import.meta.url.replace(/[^/]+$/, "ear.js");
const FIRST = 30000, SOON = 7000;       // who says nothing for so long never will

class Talk {
    constructor(home, { to = "", moment = "" }, name) {
        Object.assign(this, { home, to, moment, path: join(home, name) });
    }
    gone() {
        return Disk.eraseAll(this.home);
    }
}

// Records until stop() or drop(). `heard({ loud, long })` comes twenty times a second.
export class Recording extends Talk {
    constructor(to, moment, heard) {
        super(join(TALKS, GLib.uuid_string_random().slice(0, 8)), { to, moment }, `Voice ${moment}.m4a`);
        Object.assign(this, { heard, child: null, timer: 0, isStopped: false, isDropped: false });
        // { saved: seconds, why }, or { wrong: why } if there is nothing. See ear.js.
        this.over = this.run().finally(() => this.late(0));
    }
    async run() {
        GLib.mkdir_with_parents(this.home, 0o700);
        GLib.file_set_contents(join(this.home, "to.json"), new TextEncoder().encode(JSON.stringify({ to: this.to, moment: this.moment })));
        const { STDIN_PIPE, STDOUT_PIPE } = Gio.SubprocessFlags;
        this.child = Gio.Subprocess.new(["gjs", "-m", Gio.File.new_for_uri(EAR).get_path(), this.path], STDIN_PIPE | STDOUT_PIPE);
        this.late(FIRST);
        const awake = stayAwake("miracleos-notes", "Notes is recording");
        try {
            const last = await this.listen();
            // It has said its last word. Putting everything away can take it half a minute.
            this.late(1000);
            await later(this.child, "wait_async", null);
            return this.isDropped ? { wrong: "" } : last;
        } finally {
            sleepAgain(await awake);
        }
    }
    async listen() {
        const lines = new Gio.DataInputStream({ base_stream: this.child.get_stdout_pipe() });
        let long = 0;
        for (;;) {
            const [line] = await later(lines, "read_line_async", GLib.PRIORITY_DEFAULT, null);
            let said = null;
            try {
                said = JSON.parse(new TextDecoder().decode(line));
            } catch {
                // It was ended in the middle of a word.
            }
            // It fell over, or we ended it because it hung. What is in the file can still be heard.
            if (!said)
                return long > 0 ? { saved: long, why: "gone" } : { wrong: "none" };
            this.late(SOON);
            if (said.ready)
                continue;
            if (said.long === undefined)
                return said;
            long = said.long;
            if (!this.isStopped)
                this.heard(said);
        }
    }
    // If nothing comes for so long, it is ended.
    late(time) {
        if (this.timer)
            GLib.source_remove(this.timer);
        this.timer = time && GLib.timeout_add(GLib.PRIORITY_DEFAULT, time, () => {
            this.timer = 0;
            this.child.force_exit();
            return GLib.SOURCE_REMOVE;
        });
    }
    stop() {
        if (this.isStopped)
            return;
        this.isStopped = true;
        this.late(SOON);
        this.child?.get_stdin_pipe().close_async(GLib.PRIORITY_DEFAULT, null, null);
    }
    drop() {
        this.isStopped = this.isDropped = true;
        this.child?.force_exit();
    }
}

// What was recorded when the computer went off, or the whole program. If another helper is still
// at it, its file gets longer all the time, and it isn't ours.
export async function leftOver() {
    const found = new Map();
    for (const id of await Disk.namesIn(TALKS)) {
        const home = join(TALKS, id), name = (await Disk.namesIn(home)).find(one => one.endsWith(".m4a")) ?? "";
        let about = {};
        try {
            about = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(join(home, "to.json"))[1]));
        } catch {
            // Then it is a loose idea.
        }
        found.set(new Talk(home, about, name), name === "" ? 0 : Disk.sizeOf(join(home, name)));
    }
    if (found.size === 0)
        return [];
    await wait(3000);
    const over = [...found].filter(([one, size]) => one.path === one.home || Disk.sizeOf(one.path) === size);
    await Promise.all(over.filter(([, size]) => size === 0).map(([one]) => one.gone()));
    return over.filter(([, size]) => size > 0).map(([one]) => one);
}
