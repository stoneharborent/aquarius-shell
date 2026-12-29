// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// cloud.js: Miracle Drive, that keeps folders the same on all of somebody's devices
// =============================================================================
// A service of its own (aquarius-sync) carries the files to and fro in the background, and
// this is how a helper asks it: the one of Files, and the one of the page in Settings. On a
// computer without it, everything looks as if it didn't exist.
//
// The service writes down where it listens (control.json). On a line that stays open
// ("/events") it says how it is, and when something is different. Then we ask again.
//
//   import * as Cloud from "../cloud.js";
//   Cloud.listen({ different: () => show() });
//   Cloud.begin();
//   const items = await Cloud.ask("GET", "/items");
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { complain, later, script, wait } from "./talk.js";

const { driveIn } = script(import.meta.url.replace(/[^/]+$/, "files/plan.js"), ["driveIn"]);
let Soup = null;
try {
    ({ default: Soup } = await import("gi://Soup?version=3.0"));
} catch {
    printerr("Miracle Drive can't be asked without libsoup");
}
const card = Gio.File.new_for_path(`${GLib.getenv("AQUARIUS_SYNC_RUNTIME") ?? `${GLib.get_user_runtime_dir()}/aquarius-sync`}/control.json`);
// Where it keeps who is signed in. We never read that, only whether it is there.
const member = `${GLib.getenv("AQUARIUS_SYNC_STATE") ?? `${GLib.get_user_state_dir()}/aquarius-sync`}/session.json`;
const units = ["/usr/lib/systemd/user", "/etc/systemd/user", `${GLib.get_user_config_dir()}/systemd/user`].map(folder => `${folder}/aquarius-sync.service`);
const isThere = path => GLib.file_test(path, GLib.FileTest.EXISTS);
// Nothing of this ever leaves this computer, so no proxy may see it. The line that stays
// open tells at least every 25 seconds that it is still there.
const session = Soup && new Soup.Session({ proxy_resolver: null, max_conns_per_host: 16, timeout: 60 });
const words = new TextDecoder();

let at = null;                          // { url, token }: where the service listens
let stop = null;                        // ends the line that is open now
export let status = null;               // how it says it is, null while it doesn't answer
export let root = "";                   // its folder, "" if there is none
export let lately = "";                 // the same, but also while it doesn't answer
const isIn = (path, folder) => folder !== "" && (path === folder || path.startsWith(`${folder}/`));
export const holds = path => isIn(path, root);
export const owns = path => isIn(path, lately);
// Whether it can fetch something now.
export const isConnected = () => status?.connected === true;
// Whether somebody is signed in, also while the service isn't running.
export const isSignedIn = () => status ? status.signedIn : isThere(member);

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
// As long as nobody has signed in there is no card, and then nothing here ever runs.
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
                else if (text.startsWith("data: ") && what === "notice")
                    listeners.forEach(one => one.notice?.(JSON.parse(text.slice(6))));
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
    if (!Soup) {
        hasStarted();
        return;
    }
    watching = card.monitor_file(Gio.FileMonitorFlags.NONE, null);
    watching.connect("changed", (_watch, _file, _other, what) => {
        if ([Gio.FileMonitorEvent.CREATED, Gio.FileMonitorEvent.CHANGES_DONE_HINT, Gio.FileMonitorEvent.DELETED].includes(what))
            open();
    });
    open();
}

// --- who hears of it ---------------------------------------------------------------------------
// Over when it is known for the first time whether there is a Miracle Drive here.
let hasStarted = null;
export const started = new Promise(done => hasStarted = done);
// `status` is told each time how it is now, or null while the service doesn't answer.
// `different` means that it is time to ask again, at most once a second. Both are also told
// whether it is another Drive than before, or it came or went, and that they hear right away.
// `notice` gets what the service has to say to somebody, { kind, text }.
const listeners = [];
export const listen = hear => listeners.push(hear);

const isBusy = now => now !== null && (now.toSend || now.downloading || now.leaving || now.uploading.length > 0 || now.waitingToSettle > 0);
function hearStatus(now) {
    const before = status, was = root;
    status = now;
    root = now?.signedIn && now.state !== "moving" ? now.root : "";
    if (now && now.state !== "moving")
        lately = root;
    hasStarted();
    const isNew = root !== was || now?.location?.available !== before?.location?.available;
    if (isNew)
        different(true);
    else if (isBusy(now) || isBusy(before))
        soon();
    for (const one of listeners)
        one.status?.(now, isNew);
}
let timer = 0, last = 0;
function soon() {
    if (timer)
        return;
    const ago = (GLib.get_monotonic_time() - last) / 1000;
    timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.max(20, 1000 - ago), () => {
        timer = 0;
        different(false);
        return GLib.SOURCE_REMOVE;
    });
}
function different(isNew) {
    last = GLib.get_monotonic_time();
    for (const one of listeners)
        one.different?.(isNew);
}

// --- what is wrong with it -----------------------------------------------------------------------
// In one word: "" "offline" "signIn" "moving" "away" "noRoom", or "out" if nobody has signed in
// here, and "none" if somebody has, but the service doesn't answer. When it is "away", `lost`
// is the folder that isn't where it belongs, its own or one in it, and `disk` the drive with
// that, if anybody knows.
export function trouble() {
    if (!status?.signedIn)
        return { state: isSignedIn() ? "none" : status || card.query_exists(null) || units.some(isThere) ? "out" : "", lost: "", disk: "" };
    const { state, mustSignIn, location, connected, noRoom } = status;
    if (state !== "moving" && !location.available)
        return { state: "away", lost: location.missing ?? status.root, disk: diskOf(location) };
    return { state: state === "moving" ? "moving" : mustSignIn ? "signIn" : !connected && state !== "starting" ? "offline" : noRoom ? "noRoom" : "", lost: "", disk: "" };
}
// Which drive has to be plugged in. A folder in it can be a link to one of its own.
function diskOf({ drive, missing }) {
    if (!missing)
        return drive ?? "";
    try {
        return driveIn(Gio.File.new_for_path(missing).query_info("standard::symlink-target", Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null).get_symlink_target());
    } catch {
        return "";
    }
}
