// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// talk.js: how the helper of an app talks with its window
// =============================================================================
// The window can't touch files or devices itself, so every app has a helper: a
// small program for gjs. The two send each other one line of JSON at a time.
// The window closes the helper's input when it no longer needs it.
//
//   import { say, later, hear, script } from "../talk.js";
//   hear({ look: folder => say({ list: folder }) });
// =============================================================================
import Gio from "gi://Gio";
import GioUnix from "gi://GioUnix";
import GLib from "gi://GLib";

const loop = new GLib.MainLoop(null, false);
const out = GioUnix.OutputStream.new(1, false);
let alone = false;

export function say(what) {
    if (alone)
        return;
    try {
        out.write_all(`${JSON.stringify(what)}\n`, null);
    } catch {
        alone = true;                   // nobody listens any more
        loop.quit();
    }
}

// Waits for one of GLib's own slow jobs: await later(file, "trash_async", 0, null).
export const later = (object, method, ...args) => new Promise((done, failed) =>
    object[method](...args, (_source, result) => {
        try {
            done(object[`${method.replace(/_async$/, "")}_finish`](result));
        } catch (error) {
            failed(error);
        }
    }));
export const wait = time => new Promise(done => GLib.timeout_add(GLib.PRIORITY_DEFAULT, time, () => {
    done();
    return GLib.SOURCE_REMOVE;
}));
// The answer, or undefined if it takes longer than that. A drive can be asleep.
export const within = (answer, time) => Promise.race([answer, wait(time)]);

// What may only be done once at a time: await inTurn(path, () => ...). The next one waits.
const turns = new Map();
export function inTurn(name, work) {
    const mine = (turns.get(name) ?? Promise.resolve()).then(work, work), over = () => turns.get(name) === mine && turns.delete(name);
    turns.set(name, mine);
    mine.then(over, over);
    return mine;
}

// Runs a program, and gives back what it says. It gets `most` seconds.
export async function run(words, most = 10) {
    const child = Gio.Subprocess.new(words, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
    let late = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, most, () => {
        late = 0;
        child.force_exit();
        return GLib.SOURCE_REMOVE;
    });
    try {
        const [, text] = await later(child, "communicate_utf8_async", null, null);
        return child.get_successful() ? text : "";
    } catch {
        return "";                      // something that isn't text
    } finally {
        if (late > 0)
            GLib.source_remove(late);
    }
}

// The plain JavaScript that the window uses too, with these names from it.
export function script(url, names) {
    const text = new TextDecoder().decode(Gio.File.new_for_uri(url).load_contents(null)[1]).replace(/^\.pragma library$/m, "");
    return new Function(`${text}; return { ${names.join(", ")} };`)();
}

// Every line is an object whose first known name says what has to be done. When
// the window is gone, `last` may still finish something.
export async function hear(orders, last = () => {}) {
    const input = new Gio.DataInputStream({ base_stream: GioUnix.InputStream.new(0, false) });
    const listen = async () => {
        for (;;) {
            const [line] = await later(input, "read_line_async", GLib.PRIORITY_DEFAULT, null);
            if (line === null)
                break;
            try {
                const all = JSON.parse(new TextDecoder().decode(line));
                const what = Object.keys(orders).find(name => name in all);
                // Not waited for: something long may not hold up the next line.
                Promise.resolve(orders[what](all[what], all)).catch(complain);
            } catch (error) {
                complain(error);
            }
        }
        await last();
        loop.quit();
    };
    listen().catch(error => {
        complain(error);
        loop.quit();
    });
    await loop.runAsync();
}
export function complain(error) {
    printerr(`${error.message}\n${error.stack}`);
}
