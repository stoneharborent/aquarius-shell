// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// sound.js: how long a sound is, and what it looks like
// =============================================================================
// A part of worker.js. A sound is drawn as a row of bars. How high they are is found out here,
// once for every file: 120 signs from "0" (nothing to hear) to "z" (as loud as it gets), from
// its beginning to its end. It is the same measure that ear.js uses while somebody talks, so a
// recording doesn't look like another one once it is over.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { complain, run, say } from "../talk.js";

const BARS = 120, RATE = 8000;
const QUIET = 60;                       // so many decibels below the loudest there is nothing to hear
const store = Gio.File.new_for_path(`${GLib.get_user_cache_dir()}/miracleos/waves.json`);
let known = null;                       // path: [when it was changed, seconds, wave]
let timer = 0;

function load() {
    try {
        known = new Map(Object.entries(JSON.parse(new TextDecoder().decode(store.load_contents(null)[1]))));
    } catch {
        known = new Map();              // the first time there is nothing yet
    }
}
function save() {
    timer ||= GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 2, () => {
        timer = 0;
        try {
            GLib.mkdir_with_parents(store.get_parent().get_path(), 0o700);
            store.replace_contents(JSON.stringify(Object.fromEntries([...known].slice(-2000))), null, false, Gio.FileCreateFlags.PRIVATE, null);
        } catch (error) {
            complain(error);
        }
        return GLib.SOURCE_REMOVE;
    });
}

// Listens to all of it. ffmpeg does that, a program of its own, so a broken file can't take the
// notes with it. It writes down how loud every twentieth of a second is, in decibels.
const HOW = `aresample=${RATE},aformat=sample_fmts=s16:channel_layouts=mono,asetnsamples=n=${RATE / 20}:p=0,` +
    "astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=RMS_level,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level:file=-";
async function listen(path) {
    const text = await run(["nice", "ffmpeg", "-v", "error", "-nostdin", "-i", `file:${path}`, "-map", "0:a:0", "-af", HOW, "-f", "null", "-"], 900);
    const loud = Array.from(text.matchAll(/RMS_level=(\S+)/g), ([, level]) => Math.max(0, Math.min(1, 1 + (level === "-inf" ? -QUIET : Number(level)) / QUIET)) || 0);
    if (loud.length === 0)
        return [0, ""];
    const bars = Array.from({ length: BARS }, (_, n) => {
        let most = 0;
        for (let at = Math.floor(n * loud.length / BARS); at < (n + 1) * loud.length / BARS; at++)
            most = Math.max(most, loud[at]);
        return Math.round(most * 35).toString(36);
    });
    return [Math.round(loud.length / 2) / 10, bars.join("")];
}

// Only for what somebody can see. A new list takes the place of the old one.
let wanted = [], busy = false;
export async function about(files) {
    wanted = files;
    if (busy)
        return;
    busy = true;
    for (let one; (one = wanted.shift());) {
        const { path, changed } = one;
        if (!known)
            load();
        let [when, seconds, wave] = known.get(path) ?? [];
        if (when !== changed) {
            [seconds, wave] = await listen(path);
            known.set(path, [changed, seconds, wave]);
            save();
        }
        say({ about: path, changed, picture: "", seconds, wave });
    }
    busy = false;
}
