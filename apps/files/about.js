// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// about.js: what a file looks like, how long it is, and which apps can open it
// =============================================================================
// A part of worker.js. The small pictures are the ones every other app here uses
// too, and GNOME's own program makes them, locked away from everything else.
// Anything that reads a clip is a program of its own: a broken file that brings
// it down doesn't take the window along.
// =============================================================================
import Gio from "gi://Gio";
import GioUnix from "gi://GioUnix";
import GLib from "gi://GLib";

import { complain, later, run, say, wait } from "../talk.js";
import { kindOf, knock, places, plan } from "./folders.js";

let small = null, wide = null;
try {
    const { default: GnomeDesktop } = await import("gi://GnomeDesktop?version=4.0");
    // 512 points wide, because on the screen of a Mac every point is four. And 1024 for the
    // one that somebody looks at. GNOME throws the oldest away when they take too much room.
    const { DesktopThumbnailFactory: Maker, DesktopThumbnailSize: Size } = GnomeDesktop;
    small = Maker.new(Size.XLARGE);
    wide = Maker.new(Size.XXLARGE);
} catch {
    printerr("small pictures of videos can't be made here");
}
let Exif = null;
try {
    ({ default: Exif } = await import("gi://GExiv2"));
} catch {
    // Then a photo doesn't tell which camera made it.
}
const lives = path => GLib.file_test(path, GLib.FileTest.IS_REGULAR);

// Next to a clip in a camera's own format lies a small one, and that one can be
// shown on any computer.
function smallOne(path) {
    const folder = GLib.path_get_dirname(path);
    return plan.smallOnes(GLib.path_get_basename(path)).map(name => `${folder}/${name}`).find(lives) ?? "";
}
const isRaw = path => /\.(r3d|nev|braw|crm)$/i.test(path);

// --- how long clips are, kept so that a big folder is only read once ------------------
const store = Gio.File.new_for_path(`${GLib.get_user_cache_dir()}/miracleos/lengths.json`);
let lengths = new Map();                // path: [when it was changed, seconds]
let dirty = false;
try {
    lengths = new Map(Object.entries(JSON.parse(new TextDecoder().decode(store.load_contents(null)[1]))));
} catch {
    // The first time there is nothing yet.
}
export function keepLengths() {
    if (!dirty)
        return;
    dirty = false;
    try {
        GLib.mkdir_with_parents(store.get_parent().get_path(), 0o700);
        store.replace_contents(JSON.stringify(Object.fromEntries([...lengths].slice(-6000))), null, false, Gio.FileCreateFlags.PRIVATE, null);
    } catch (error) {
        complain(error);
    }
}
GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 20, () => {
    keepLengths();
    return GLib.SOURCE_CONTINUE;
});
async function lengthOf(path, changed) {
    const known = lengths.get(path);
    if (known?.[0] === changed)
        return known[1];
    const seconds = Number((await run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], 15)).trim()) || 0;
    lengths.delete(path);               // so that the last ones used stay
    lengths.set(path, [changed, Math.round(seconds)]);
    dirty = true;
    return Math.round(seconds);
}

// --- a picture of what is in it ------------------------------------------------------------
// The picture itself will do if nothing makes a small one of it.
const PLAIN = /^image\/(png|jpeg|webp|gif|bmp|svg\+xml)$/;
async function pictureOf(path, type, changed, maker = small) {
    const plain = PLAIN.test(type) ? path : "";
    if (!maker)
        return plain;
    const uri = GLib.filename_to_uri(path, null), ready = maker.lookup(uri, changed);
    if (ready)
        return ready;
    if (!maker.can_thumbnail(uri, type, changed))
        return plain;
    const made = await later(maker, "generate_thumbnail_async", uri, type, null);
    await later(maker, "save_thumbnail_async", made, uri, changed, null);
    return maker.lookup(uri, changed) ?? "";
}
// What a file is shown by, and the time that belongs to it.
function shownBy(own, real, changed) {
    const from = isRaw(own) && smallOne(own) || own;
    return [from, typeOf(from), from === own && !real ? changed : changedOf(from)];
}
const typeOf = path => Gio.content_type_guess(path, null)[0];
const changedOf = path => Gio.File.new_for_path(path).query_info("time::modified", Gio.FileQueryInfoFlags.NONE, null).get_modification_date_time().to_unix();

// Only for what somebody can see. A new list takes the place of the old one.
let wanted = [];
let busy = 0;
export function about(files) {
    wanted = files;
    while (busy < 2 && wanted.length > 0)
        next();
}
async function next() {
    const { path, real, changed } = wanted.shift();
    busy++;
    let picture = "", seconds = 0;
    try {
        await knock(Gio.File.new_for_path(real ?? path));
        const [from, type, when] = shownBy(real ?? path, real, changed), kind = kindOf(from, type);
        try {
            picture = await pictureOf(from, type, when);
        } catch {
            // Then it keeps the drawing of its kind.
        }
        if (kind === "video" || kind === "audio") {
            say({ about: path, changed, picture, seconds: 0 });
            seconds = await lengthOf(from, when);
        }
    } catch (error) {
        complain(error);                // it was thrown away in the meantime
    }
    say({ about: path, changed, picture, seconds });
    busy--;
    if (wanted.length > 0)
        next();
}

// A sharp one of the file that somebody looks at. Who walks past many of them gets the last.
let looked = null, looking = false;
export async function large(path, real, changed) {
    looked = { path, real, changed };
    if (looking)
        return;
    looking = true;
    while (looked) {
        const one = looked;
        looked = null;
        try {
            await knock(Gio.File.new_for_path(one.real ?? one.path));
            const [from, type, when] = shownBy(one.real ?? one.path, one.real, one.changed);
            say({ large: one.path, changed: one.changed, picture: PLAIN.test(type) ? from : await pictureOf(from, type, when, wide) });
        } catch {
            // Then the small one stays.
        }
    }
    looking = false;
}

// Somebody wants to unplug a drive: nothing on it is read any more.
export async function letGo(folder) {
    const on = path => plan.isInside(path, folder);
    wanted = wanted.filter(({ path, real }) => !on(real ?? path));
    if (shown && on(Gio.File.new_for_uri(shown.uri).get_path() ?? ""))
        await unpeek();
}

// --- everything about one file ---------------------------------------------------------------
function bytesOf(path) {
    const stream = Gio.File.new_for_path(path).read(null);
    const read = (from, count) => {
        stream.seek(from, GLib.SeekType.SET, null);
        return stream.read_bytes(count, null).toArray();
    };
    return { read, close: () => stream.close(null) };
}
function cameraOf(path, size) {
    const bytes = bytesOf(path);
    try {
        return /\.r3d$/i.test(path) ? plan.redFacts(bytes.read) : /\.(mov|mp4|nev)$/i.test(path) ? plan.nikonFacts(bytes.read, size) : {};
    } finally {
        bytes.close();
    }
}
async function filmFacts(path) {
    const found = JSON.parse(await run(["ffprobe", "-v", "error", "-print_format", "json", "-show_entries",
        "format=duration:format_tags:stream=codec_type,width,height,avg_frame_rate,r_frame_rate:stream_tags=creation_time:stream_disposition=attached_pic:stream_side_data=rotation", path], 15) || "{}");
    const film = (found.streams ?? []).find(one => one.codec_type === "video" && !one.disposition?.attached_pic), tags = found.format?.tags ?? {};
    const turned = Math.abs(film?.side_data_list?.find(one => one.rotation)?.rotation ?? 0) % 180 === 90;
    const made = tags["com.apple.quicktime.creationdate"] ?? tags.creation_time ?? film?.tags?.creation_time;
    return {
        seconds: Math.round(Number(found.format?.duration) || 0),
        width: (turned ? film?.height : film?.width) ?? 0, height: (turned ? film?.width : film?.height) ?? 0,
        rate: plan.rateOf(film?.avg_frame_rate ?? "") || plan.rateOf(film?.r_frame_rate ?? ""),
        camera: tags["com.apple.quicktime.model"] ?? tags.model ?? "",
        shot: made ? Date.parse(made) || 0 : 0,
    };
}
function photoFacts(path) {
    const photo = new Exif.Metadata(), text = name => {
        try {
            return photo.try_get_tag_string?.(name) ?? photo.get_tag_string(name) ?? "";
        } catch {
            return "";
        }
    };
    photo.open_path(path);
    return { camera: text("Exif.Image.Model"), shot: plan.moment(text("Exif.Photo.DateTimeOriginal")) };
}
export async function facts(path, real) {
    const file = Gio.File.new_for_path(real ?? path);
    const info = await later(file, "query_info_async", "standard::content-type,standard::size,standard::symlink-target,time::modified,time::created", Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, null);
    const own = file.get_path(), type = info.get_content_type() ?? "", kind = kindOf(GLib.path_get_basename(own), type);
    const out = { facts: path, type: Gio.content_type_get_description(type), changed: info.get_modification_date_time()?.to_unix() ?? 0 };
    if (["video", "audio", "image"].includes(kind)) {
        const small = isRaw(own) && smallOne(own);
        Object.assign(out, await filmFacts(small || own));
        if (kind === "image")
            out.seconds = out.rate = 0;
        // Which camera it was stands in the clip itself, not in its small copy.
        try {
            const more = kind === "video" ? cameraOf(own, info.get_size()) : kind === "image" && Exif ? photoFacts(own) : {};
            for (const [name, value] of Object.entries(more))
                if (value)
                    out[name] = name === "shot" ? plan.moment(value) || value : value;
        } catch {
            // Then nobody knows.
        }
    }
    say(out);
}

// --- opening -----------------------------------------------------------------------------------
// Our own apps for what people make here. Then the one that somebody chose.
const OURS = { video: "aquarius-editor.desktop", script: "aquarius-writer.desktop" };
const SCRIPT = /\.(fountain|fdx)$/i;
const appOf = app => ({ id: app.get_id(), name: app.get_display_name() || app.get_name() });
const oursFor = (path, type) => GioUnix.DesktopAppInfo.new(OURS[SCRIPT.test(path) ? "script" : kindOf(path, type)] ?? "none");

export function apps(path, real) {
    const own = real ?? path, type = typeOf(own), usual = Gio.AppInfo.get_default_for_type(type, false);
    const first = oursFor(path, type) ?? usual;
    const told = new Set(), once = app => app?.get_id() && !told.has(app.get_id()) && told.add(app.get_id());
    const all = [first, usual, ...Gio.AppInfo.get_recommended_for_type(type)].filter(once).map(appOf);
    const more = Gio.AppInfo.get_all().filter(app => app.should_show() && app.supports_files()).filter(once).map(appOf);
    say({ apps: path, type, first: first ? appOf(first) : null, usual: usual?.get_id() ?? "", all, more: more.sort((a, b) => a.name.localeCompare(b.name)) });
}
// What a double click opens: the app that somebody chose for it, or else ours.
function usualFor(path) {
    const type = typeOf(path);
    return Gio.AppInfo.get_default_for_type(type, false) ?? oursFor(path, type);
}
// The window starts it, in a place of its own among the running programs: no app goes down
// together with another one, or with a copy that is still running here.
export function open(paths, id) {
    const groups = new Map();
    for (const path of paths) {
        const app = id || usualFor(path)?.get_id() || "";
        groups.set(app, [...groups.get(app) ?? [], path]);
    }
    for (const [name, files] of groups) {
        const app = GioUnix.DesktopAppInfo.new(name || "none");
        if (!app) {
            say({ closed: files[0] });
            continue;
        }
        // An app of ours that doesn't say so can still be handed a file.
        const words = app.supports_files() || app.supports_uris() ? ["gio", "launch", app.get_filename()] : [app.get_executable()];
        say({ start: [...words, ...files], app: app.get_id().replace(/\.desktop$/, "") });
    }
}
export function always(type, id) {
    GioUnix.DesktopAppInfo.new(id)?.set_as_default_for_type(type);
}
// --- a quick look ------------------------------------------------------------------------------
// Like with the space bar on a Mac. GNOME's own program shows it, and the same key
// ends it. That program has no list of files, so with the arrows it asks us for the
// next one. A new name and the Trash come back to us in the same way.
const LOOK = ["org.gnome.NautilusPreviewer", "/org/gnome/NautilusPreviewer", "org.gnome.NautilusPreviewer2"];
const WAYS = { 2: "up", 3: "down", 4: "left", 5: "right" };
const WISHES = { NavigateTo: "open", Rename: "rename", Trash: "trash" };
let shown = null;                       // what we asked it to show last
let there = false;                      // whether that is still on the screen
let words = "(ssbs)";                   // before GNOME 50 it didn't know the last one

const ask = ([name, path, part], method, values, time, flags = Gio.DBusCallFlags.NO_AUTO_START) => later(Gio.DBus.session, "call", name, path, part, method, values, null, flags, time, null);
const failedWith = (error, kinds, ...names) => names.some(name => error.matches?.(kinds, kinds[name]));

Gio.DBus.session.signal_subscribe(null, LOOK[2], null, LOOK[1], null, Gio.DBusSignalFlags.NONE, (bus, sender, path, name, signal, values) => {
    const [value] = values.deepUnpack(), step = signal === "SelectionEvent" ? WAYS[value] : value === shown?.uri ? WISHES[signal] : null;
    if (shown && step)
        say({ step, tag: shown.tag });
});
Gio.DBus.session.signal_subscribe(null, "org.freedesktop.DBus.Properties", "PropertiesChanged", LOOK[1], LOOK[2], Gio.DBusSignalFlags.NONE, (bus, sender, path, name, signal, values) => {
    const { ParentHandle, Visible } = values.recursiveUnpack()[1];
    // GNOME's Files uses the same program. What is shown for one of its windows is not ours.
    if (ParentHandle)
        shown = null;
    if (ParentHandle || Visible === false)
        there = false;
});

// Whether a program has something to do: it uses the processor, or waits for a drive.
async function works(number) {
    const now = () => {
        const [state, ...all] = new TextDecoder().decode(GLib.file_get_contents(`/proc/${number}/stat`)[1]).split(") ").pop().split(" ");
        return { state, spent: Number(all[10]) + Number(all[11]) };     // hundredths of a second
    };
    try {
        const before = now();
        await wait(1000);
        const after = now();
        return after.state === "D" || after.spent - before.spent > 5;
    } catch {
        return false;                   // it is gone
    }
}
// It can get stuck while it closes a small clip (GStreamer 1.28.9 does that), and then its
// window would stand there for good. So it is ended when it says nothing for four seconds
// and does nothing either. A slow computer needs longer than that to show the first clip.
let silent = 0;
async function answers() {
    try {
        await ask([LOOK[0], LOOK[1], "org.freedesktop.DBus.Properties"], "Get", new GLib.Variant("(ss)", [LOOK[2], "Visible"]), 4000);
        silent = 0;
    } catch (error) {
        if (failedWith(error, Gio.DBusError, "SERVICE_UNKNOWN", "NAME_HAS_NO_OWNER"))
            return false;
        if (failedWith(error, Gio.IOErrorEnum, "TIMED_OUT")) {
            const [number] = (await ask(["org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus"], "GetConnectionUnixProcessID", new GLib.Variant("(s)", [LOOK[0]]), 1000)).deepUnpack();
            if (++silent < 8 && await works(number))
                return true;
            silent = 0;
            printerr("the quick look got stuck, and was ended");
            await run(["kill", "-KILL", String(number)]);
            return false;
        }
        silent = 0;                     // that it can't say it is an answer too
    }
    return true;
}
let watched = false;
async function watch() {
    if (watched)
        return;
    watched = true;
    try {
        for (let more = true; more;) {
            more = there;               // and once more after it has closed
            await wait(1000);
            if (!await answers())
                there = more = false;
        }
    } finally {
        watched = false;
    }
}

// `stays`: it is open already, and only shows another file.
export async function peek(path, stays, tag) {
    const uri = path.startsWith("/") ? GLib.filename_to_uri(path, null) : path;
    const show = () => ask(LOOK, "ShowFile", new GLib.Variant(words, [uri, "", !stays, ""].slice(0, words.length - 2)), 20000, Gio.DBusCallFlags.NONE);
    shown = { uri, tag };
    try {
        await answers();
        there = true;
        await show().catch(error => {
            if (!failedWith(error, Gio.DBusError, "INVALID_ARGS"))
                throw error;
            words = "(ssb)";
            return show();
        });
        watch().catch(complain);
    } catch {
        shown = null;
        there = false;
        open([path], "");               // without that program it is opened
    }
}
// Somebody goes on in our window, and it would only stand behind that.
export async function unpeek() {
    if (there)
        await ask(LOOK, "Close", null, 5000).catch(() => {});
}
