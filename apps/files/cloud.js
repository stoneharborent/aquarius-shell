// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// cloud.js: Miracle Drive, that keeps folders the same on all of somebody's devices
// =============================================================================
// A part of worker.js. A service of its own (aquarius-sync) carries the files to and
// fro in the background, and its folder is one like all others, so Files sees for itself
// what lies in it. What it can't see there it asks the service: what is only in Miracle
// Drive, and how far the files are that are on their way. If there is no service, or
// nobody has signed in, Files looks as if all this didn't exist.
//
// The service writes down where it listens (control.json). On a line that stays open
// ("/events") it says when something is different, and then we ask again.
//
//   says  {"cloud": { root, state, lost, disk, rows: [{ id, name, path, here, mark }] }}
//         root is "" when there is nothing to show, state one of "" "offline" "signIn"
//         "moving" "away" "noRoom". When it is "away", `lost` is the folder that isn't where
//         it belongs, its own or one in it, and `disk` the drive with that, if anybody knows.
//         Marks are the service's own: { state, files, doneBytes, totalBytes, holder, reason }.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { complain, later, say, wait } from "../talk.js";
import { plan } from "./folders.js";

let Soup = null;
try {
    ({ default: Soup } = await import("gi://Soup?version=3.0"));
} catch {
    printerr("Miracle Drive can't be asked without libsoup");
}
const card = Gio.File.new_for_path(`${GLib.getenv("AQUARIUS_SYNC_RUNTIME") ?? `${GLib.get_user_runtime_dir()}/aquarius-sync`}/control.json`);
// Nothing of this ever leaves this computer, so no proxy may see it. The line that stays
// open tells at least every 25 seconds that it is still there.
const session = Soup && new Soup.Session({ proxy_resolver: null, max_conns_per_host: 16, timeout: 60 });
const words = new TextDecoder();

let at = null;                          // { url, token }: where the service listens
let status = null;                      // how it says it is, null while it doesn't answer
let stop = null;                        // ends the line that is open now
export let root = "";                   // its folder, "" if there is none
export const holds = path => root !== "" && (path === root || path.startsWith(`${root}/`));
// Whether it can fetch something now.
export const isConnected = () => status?.connected === true;

// --- asking ----------------------------------------------------------------------------------
async function send(method, path, body, end = null) {
    if (!at)
        throw new Error("Miracle Drive isn't there");
    const message = Soup.Message.new(method, `${at.url}${path}`);
    message.request_headers.append("Authorization", `Bearer ${at.token}`);
    if (body)
        message.set_request_body_from_bytes("application/json", new GLib.Bytes(new TextEncoder().encode(JSON.stringify(body))));
    const stream = await later(session, "send_async", message, GLib.PRIORITY_DEFAULT, end);
    return [message.status_code, stream];
}
// What the service answers. If it can't do it, the error has its reason and `status`:
// 404 gone, 409 it can't be done like that, 502 or 503 the server doesn't answer.
export async function ask(method, path, body) {
    const [code, stream] = await send(method, path, body), all = Gio.MemoryOutputStream.new_resizable();
    await later(all, "splice_async", stream, Gio.OutputStreamSpliceFlags.CLOSE_SOURCE | Gio.OutputStreamSpliceFlags.CLOSE_TARGET, GLib.PRIORITY_DEFAULT, null);
    const answer = JSON.parse(words.decode(all.steal_as_bytes().toArray()));
    if (code !== 200)
        throw Object.assign(new Error(answer.error), { status: code });
    return answer;
}
// An address for one file, that only programs of this person can use. They can look into it
// anywhere, and only what they read is fetched. "proxy" is the small copy, if it has one.
export const link = async (id, prefer = "original") => (await ask("POST", "/link", { id, prefer })).url;
// All of it, into a file on this computer.
export async function fetch(id, to, end = null, prefer = "original") {
    const message = Soup.Message.new("GET", await link(id, prefer)), stream = await later(session, "send_async", message, GLib.PRIORITY_DEFAULT, end);
    if (message.status_code !== 200)
        throw Object.assign(new Error("Miracle Drive doesn't give it"), { status: message.status_code });
    const out = await later(to, "create_async", Gio.FileCreateFlags.NONE, GLib.PRIORITY_DEFAULT, end);
    await later(out, "splice_async", stream, Gio.OutputStreamSpliceFlags.CLOSE_SOURCE | Gio.OutputStreamSpliceFlags.CLOSE_TARGET, GLib.PRIORITY_DEFAULT, end);
}

// --- the line that stays open ----------------------------------------------------------------
// Somebody who never signed in has no service and no card, and then nothing here ever runs.
async function follow(end) {
    for (let misses = 0; ; misses++) {
        try {
            at = JSON.parse(words.decode((await later(card, "load_contents_async", end))[1]));
            const [code, stream] = await send("GET", "/events", null, end);
            if (code !== 200)
                throw new Error(`it answers ${code}`);
            const lines = new Gio.DataInputStream({ base_stream: stream });
            for (let what = ""; ;) {
                const [line] = await later(lines, "read_line_async", GLib.PRIORITY_DEFAULT, end);
                if (line === null)
                    break;
                const text = words.decode(line);
                if (text.startsWith("event: "))
                    what = text.slice(7);
                else if (text.startsWith("data: ") && what === "status")
                    hearStatus(JSON.parse(text.slice(6)));
                else if (text.startsWith("data: ") && what === "changed")
                    soon();
                misses = 0;
            }
        } catch {
            // It isn't there, or it has just gone.
        }
        if (end.is_cancelled())
            return;
        // One that was only started again is back in a moment, and nothing has to jump.
        if (misses >= 2)
            hearStatus(null);
        await wait(Math.min(300 * 2 ** misses, 10000));
        if (end.is_cancelled())
            return;
    }
}
function open() {
    stop?.cancel();
    stop = new Gio.Cancellable();
    if (card.query_exists(null))
        follow(stop).catch(complain);
    else
        hearStatus(null);
}
let watching = null;
export function begin() {
    if (!Soup)
        return;
    watching = card.monitor_file(Gio.FileMonitorFlags.NONE, null);
    watching.connect("changed", (_watch, _file, _other, what) => {
        if ([Gio.FileMonitorEvent.CREATED, Gio.FileMonitorEvent.CHANGES_DONE_HINT, Gio.FileMonitorEvent.DELETED].includes(what))
            open();
    });
    open();
}

// Over when it is known for the first time whether there is a Miracle Drive here.
let hasStarted = null;
const started = new Promise(done => hasStarted = done);
// Hears how it is each time that the service says something about that.
let listener = () => {};
export const listen = hear => listener = hear;
const isBusy = now => now !== null && (now.toSend || now.downloading || now.leaving || now.uploading.length > 0 || now.waitingToSettle > 0);
function hearStatus(now) {
    const before = status, was = root;
    status = now;
    root = now?.signedIn && now.state !== "moving" ? now.root : "";
    hasStarted();
    if (root !== was || now?.location?.available !== before?.location?.available) {
        for (const one of watched)
            one.elsewhere = false;
        everything();
    } else if (isBusy(now) || isBusy(before)) {
        soon();
    } else {
        tell();
    }
    listener(now);
}

// --- folders that somebody looks at --------------------------------------------------------------
const watched = new Set();              // { path, hear, first, elsewhere, asking, again }

// From now on `hear` gets what Miracle Drive knows of this folder, each time that it may be
// different, or null if the folder isn't in it. `first` is over after the first time.
export function watch(path, hear) {
    const one = { path, hear, elsewhere: false, asking: null, again: false };
    watched.add(one);
    one.first = again(one);
    return one;
}
export const unwatch = one => watched.delete(one);
// Over when it is known what Miracle Drive has in this folder. Nobody waits for that longer
// than a moment, and not at all in a folder that isn't in it.
export async function settled(one, most = 300) {
    await Promise.race([started, wait(most)]);
    if (holds(one.path))
        await Promise.race([one.first, wait(most)]);
}
// Asks right now, and is over when `hear` has got the answer.
export function again(one) {
    one.again = true;
    return one.asking ??= (async () => {
        await null;                     // `asking` is set first
        while (one.again && !one.elsewhere && watched.has(one)) {
            one.again = false;
            const found = await folder(one.path);
            if (found !== undefined && watched.has(one))
                one.hear(found);
            // Most folders have nothing to do with it, and are asked about only once.
            one.elsewhere = found === null && !holds(one.path);
        }
        one.asking = null;
    })();
}
// What has these words in its name and isn't on this computer, in this folder and below it. Or
// everywhere, if Miracle Drive lies somewhere in the folder.
export async function search(words, path, isInside) {
    await started;
    const found = await folder(path);
    if (!found && !(root !== "" && isInside(root, path)))
        return [];
    const [word] = [...words].sort((one, other) => other.length - one.length), items = await ask("GET", `/search?q=${encodeURIComponent(word)}${found?.id ? `&under=${found.id}` : ""}`);
    // A folder can also be reached through a link, and then its path is another one.
    const own = found?.id ? (await ask("GET", `/item?id=${found.id}`)).item.path : root, there = found ? found.path : root;
    return items.filter(one => one.modifiedMs === null).map(one => ({ ...one, path: `${there}${one.path.slice(own.length)}` }));
}
// What it knows of a folder. Null: the folder isn't in it. Nothing: it can't say right now.
export async function folder(path) {
    await started;
    if (status?.state === "moving")
        return undefined;
    if (root === "" || !path.startsWith("/"))
        return null;
    try {
        const found = await ask("GET", `/folder?path=${encodeURIComponent(path)}`);
        return found.isInside ? found : null;
    } catch (error) {
        return error.status === 404 ? null : undefined;
    }
}

// All the questions together, at most once a second.
let timer = 0, last = 0;
function soon() {
    if (timer)
        return;
    const ago = (GLib.get_monotonic_time() - last) / 1000;
    timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.max(20, 1000 - ago), () => {
        timer = 0;
        everything();
        return GLib.SOURCE_REMOVE;
    });
}
function everything() {
    last = GLib.get_monotonic_time();
    for (const one of watched)
        again(one).catch(complain);
    locations().catch(complain);
}

// --- its part in the left column --------------------------------------------------------------------
let rows = [], told = "", counting = 0;
async function locations() {
    const mine = ++counting;
    if (status?.state === "moving") {
        tell();
        return;                         // nobody can say anything now, and all of it comes along
    }
    let all = [];
    if (root !== "" && status.location.available) {
        try {
            const [items, own] = await Promise.all([ask("GET", "/items"), ask("GET", "/folder")]), away = new Map(own.away.map(one => [one.id, one]));
            all = items.filter(one => one.kind === "folder").map(({ id, path }) => {
                const far = away.get(id), name = GLib.path_get_basename(path), mark = far ? far.mark : own.marks[name];
                return { id, name, path, here: !far, ...mark && mark.state !== "away" && { mark } };
            });
        } catch (error) {
            if (!error.status)
                return;                 // it is just being started again
        }
    }
    if (mine === counting) {
        rows = all;
        tell();
    }
}
function stateOf({ state, mustSignIn, location, connected, noRoom }) {
    if (state === "moving")
        return "moving";
    if (!location.available)
        return "away";
    return mustSignIn ? "signIn" : !connected && state !== "starting" ? "offline" : noRoom ? "noRoom" : "";
}
// Which drive has to be plugged in. A folder in it can be a link to one of its own.
function diskOf({ drive, missing }) {
    if (!missing)
        return drive ?? "";
    try {
        return plan.driveIn(Gio.File.new_for_path(missing).query_info("standard::symlink-target", Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null).get_symlink_target());
    } catch {
        return "";
    }
}
function tell() {
    const there = status?.signedIn === true, state = there ? stateOf(status) : "", isLost = state === "away";
    const cloud = { root: there ? status.root : "", state, lost: isLost ? status.location.missing ?? status.root : "", disk: isLost ? diskOf(status.location) : "", rows: there ? rows : [] };
    if (told !== (told = JSON.stringify(cloud)))
        say({ cloud });
}
