// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// keep.js: what of Miracle Drive lies on this computer, and how far that is
// =============================================================================
// A part of worker.js. "Bring it here" and "Only in your Drive", and the two cards that say
// how much is still on its way, to this computer and from it. The service does all of that
// by itself, also when no window is open any more. So a card is not a job of ours: nothing
// waits for it, nothing breaks off when Files ends, and there is only one of each.
//
//   says  {"job": { id: "fetch" or "send", kind: the same, state, ... }}, as in jobs.js.
//         state "far": your Drive can't be reached, and it goes on once it can be
//         {"leaves": [path], number, word, first, stays: [{ path, reason }]}
//         {"ready": path}               what somebody wanted to open has come, after a while
// =============================================================================
import GLib from "gi://GLib";

import { complain, say } from "../talk.js";
import * as About from "./about.js";
import * as Cloud from "./cloud.js";
import { called } from "./jobs.js";

const now = () => GLib.get_monotonic_time() / 1e6;
const wish = (files, keep) => Cloud.ask("POST", "/keep", { ids: files.filter(file => file.id).map(file => file.id), paths: files.filter(file => !file.id).map(file => file.path), keep });

// --- a card ----------------------------------------------------------------------------------
// `left` is what there still is to do. It can become more on the way, and that is added.
const card = kind => ({ kind, number: 0, word: "files", first: "", left: 0, done: 0, began: now(), last: now(), told: "" });
function count(one, left) {
    one.done += Math.max(0, one.left - left);
    one.left = left;
    // The time in which nothing could come says nothing about how long the rest takes.
    if (one.isFar)
        one.began += now() - one.last;
    one.last = now();
    one.isFar = !Cloud.isConnected();
}
function tell(one, state = one.isFar ? "far" : "busy") {
    const { kind, done, left, number, word, first, wrong = [], need } = one, was = one.told;
    const job = { id: kind, kind, state, to: "", all: done + left, done, number, word, first, at: 0, name: "", wrong, need, made: [] };
    if (was !== (one.told = JSON.stringify(job)))
        say({ job: { ...job, seconds: one.last - one.began } });
}

// --- to this computer ----------------------------------------------------------------------------
let coming = null;                      // a card, with files: Map(path, file), folders: Map(folder, { watch, found, skip }), opens: Map(path, since when)

export async function bring(files, opens = false) {
    try {
        await wish(files, true);
    } catch (error) {
        await refuse(files, error);
        return;
    }
    coming ??= Object.assign(card("fetch"), { files: new Map(), folders: new Map(), opens: new Map() });
    const one = coming;
    for (const file of files) {
        one.files.set(file.path, file);
        if (opens)
            one.opens.set(file.path, now());
    }
    for (const folder of new Set(files.map(file => GLib.path_get_dirname(file.path)))) {
        const part = one.folders.get(folder);
        if (part) {
            // An answer that is on its way was given before somebody asked for this.
            Object.assign(part, { found: undefined, skip: part.watch.asking ? 1 : 0 });
            Cloud.again(part.watch).catch(complain);
            continue;
        }
        const fresh = { found: undefined, skip: 0 };
        one.folders.set(folder, fresh);
        fresh.watch = Cloud.watch(folder, found => {
            if (fresh.skip-- > 0)
                return;
            Object.assign(fresh, { found, skip: 0 });
            look();
        });
    }
    // The answers can come before it is known what these are.
    one.number = one.files.size;
    Object.assign(one, await called([...one.files.keys()]));
    if (one === coming)
        look();
}
const markOf = (found, path) => found?.away.find(far => far.path === path)?.mark ?? found?.marks[GLib.path_get_basename(path)];
function look() {
    const one = coming;
    if (!one || [...one.folders.values()].some(part => part.found === undefined))
        return;
    const short = [];
    let left = 0, comes = false;
    for (const path of one.files.keys()) {
        const { state, totalBytes, doneBytes } = markOf(one.folders.get(GLib.path_get_dirname(path)).found, path) ?? {};
        if (state === "coming" || state === "noRoom")
            left += totalBytes - doneBytes;
        else if (one.opens.has(path))
            come(one, path);
        comes ||= state === "coming";
        if (state === "noRoom")
            short.push(path);
    }
    count(one, left);
    if (comes) {
        tell(one);
        return;
    }
    end();
    // What doesn't fit comes by itself as soon as there is room.
    if (short.length > 0)
        Object.assign(one, { wrong: short.map(path => ({ path, why: "noRoom" })), need: left });
    tell(one, "done");
}
// By itself something only opens while somebody is still waiting for it.
function come(one, path) {
    const since = one.opens.get(path);
    one.opens.delete(path);
    if (now() - since < 15)
        About.open([path], "");
    else
        say({ ready: path });
}
function end() {
    for (const { watch } of coming.folders.values())
        Cloud.unwatch(watch);
    coming = null;
}
// Nothing more of it has to come. What has come stays.
export async function stop(kind) {
    const one = coming;
    if (kind !== "fetch" || !one)
        return;
    end();
    tell(one, "stopped");
    const files = [...one.files.values()];
    try {
        await wish(files, "here");
    } catch {
        // One of them may be gone by now, and then none of them would stop.
        for (const file of files)
            await wish([file], "here").catch(() => {});
    }
}
// It leaves this computer once Miracle Drive has all of it for certain.
export async function letGo(files) {
    const paths = files.map(file => file.path);
    try {
        say({ leaves: paths, ...await called(paths), stays: (await wish(files, false)).stays });
    } catch (error) {
        await refuse(files, error);
    }
}
async function refuse(files, error) {
    const paths = files.map(file => file.path);
    say({ job: { id: "keep", kind: "keep", state: "done", to: "", all: 0, done: 0, ...await called(paths), at: 0, name: "", wrong: [{ path: paths[0], why: error.status === 404 ? "gone" : "far" }], made: [], seconds: 0 } });
}

// --- from this computer -----------------------------------------------------------------------------
// What is copied into Miracle Drive is safe when it is here, but only there it is on all devices.
let going = null;
async function send(status) {
    const { toSend, uploading } = status ?? {};
    if (!toSend || !Cloud.isConnected()) {
        if (going?.told)
            tell(going, toSend ? "stopped" : "done");
        going = null;
        return;
    }
    const one = going ??= card("send");
    count(one, toSend.bytes);
    Object.assign(one, uploading.length === toSend.files ? await called(uploading.map(file => file.path)) : { number: toSend.files, word: "files", first: "" });
    // Saving a script takes no time, and nobody has to hear of that.
    if (one === going && now() - one.began > 2)
        tell(one);
}
Cloud.listen({
    status: status => {
        look();
        send(status).catch(complain);
    },
});
