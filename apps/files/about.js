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

import { complain, later, run, say } from "../talk.js";
import { children, isStopped, kindOf, places, plan } from "./folders.js";

let maker = null;
try {
    const { default: GnomeDesktop } = await import("gi://GnomeDesktop?version=4.0");
    maker = GnomeDesktop.DesktopThumbnailFactory.new(GnomeDesktop.DesktopThumbnailSize.LARGE);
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
async function pictureOf(path, type, changed) {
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
        const own = real ?? path, from = isRaw(own) && smallOne(own) || own, when = from === own && !real ? changed : changedOf(from);
        const kind = kindOf(from, typeOf(from));
        try {
            picture = await pictureOf(from, typeOf(from), when);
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

// --- where it is used ----------------------------------------------------------------------------
// The edits that know a clip by its name: the projects of our Editor, and edits that
// other apps saved in the folder of the project. The newest first.
const EDITS = /\.(fcpxml|xml|otio|edl|kdenlive|mlt|osp|xges)$/i;
const EDITOR = `${GLib.get_home_dir()}/.openchatcut/project-store-v1`;
let using = null;
async function textOf(path, stop) {
    const [, bytes] = await later(Gio.File.new_for_path(path), "load_contents_async", stop);
    return new TextDecoder().decode(bytes);
}
async function editsIn(folder, stop) {
    const out = [], line = [folder];
    for (let seen = 0; line.length > 0 && seen < 400; seen++) {
        const here = line.shift();
        try {
            for await (const some of children(Gio.File.new_for_path(here), "standard::name,standard::type,standard::size,time::modified", stop, Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS)) {
                for (const info of some) {
                    const name = info.get_name(), path = `${here}/${name}`;
                    if (info.get_file_type() === Gio.FileType.DIRECTORY && !name.startsWith("."))
                        line.push(path);
                    else if (EDITS.test(name) && info.get_size() < 60e6)
                        out.push({ path, name: name.replace(/\.[^.]+$/, ""), changed: info.get_modification_date_time()?.to_unix() ?? 0 });
                }
            }
        } catch (error) {
            if (isStopped(error))
                throw error;
        }
    }
    return out.sort((a, b) => b.changed - a.changed).slice(0, 40);
}
export async function used(path, folder) {
    using?.cancel();
    const stop = using = new Gio.Cancellable(), name = GLib.path_get_basename(path), found = [];
    // The way it can be written in there.
    const ways = [name, encodeURIComponent(name), encodeURI(name), name.replace(/&/g, "&amp;")];
    const look = async one => {
        const text = await textOf(one.path, stop).catch(() => "");
        if (found.length < 3 && !found.includes(one.name) && ways.some(way => text.includes(way)))
            found.push(one.name);
    };
    try {
        const ours = JSON.parse(await textOf(`${EDITOR}/projects.json`, stop).catch(() => "[]"));
        for (const one of Array.isArray(ours) ? ours : [])
            if (one?.id && one.name)
                await look({ path: `${EDITOR}/${encodeURIComponent(`project:${one.id}`)}.json`, name: one.name });
        for (const one of folder ? await editsIn(folder, stop) : [])
            await look(one);
    } catch {
        return;                         // somebody chose something else
    }
    if (!stop.is_cancelled())
        say({ used: path, in: found });
}

// --- opening -----------------------------------------------------------------------------------
// Our own apps for what people make here. Then the one that somebody chose.
const OURS = { video: "aquarius-editor.desktop", script: "aquarius-writer.desktop" };
const SCRIPT = /\.(fountain|fdx)$/i;
const appOf = app => ({ id: app.get_id(), name: app.get_display_name() || app.get_name() });

export function apps(path, real) {
    const own = real ?? path, type = typeOf(own), usual = Gio.AppInfo.get_default_for_type(type, false);
    const first = GioUnix.DesktopAppInfo.new(OURS[SCRIPT.test(path) ? "script" : kindOf(path, type)] ?? "none") ?? usual;
    const told = new Set(), once = app => app?.get_id() && !told.has(app.get_id()) && told.add(app.get_id());
    const all = [first, usual, ...Gio.AppInfo.get_recommended_for_type(type)].filter(once).map(appOf);
    const more = Gio.AppInfo.get_all().filter(app => app.should_show() && app.supports_files()).filter(once).map(appOf);
    say({ apps: path, type, first: first ? appOf(first) : null, usual: usual?.get_id() ?? "", all, more: more.sort((a, b) => a.name.localeCompare(b.name)) });
}
// In a program of its own: what the app prints may not end up between our lines.
export function open(paths, id) {
    const groups = new Map();
    for (const path of paths) {
        const app = id || Gio.AppInfo.get_default_for_type(typeOf(path), false)?.get_id() || "";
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
        Gio.Subprocess.new([...words, ...files], Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
    }
}
export function always(type, id) {
    GioUnix.DesktopAppInfo.new(id)?.set_as_default_for_type(type);
}
// A quick look, like with the space bar on a Mac. The same key ends it.
export async function peek(path) {
    const uri = path.startsWith("/") ? GLib.filename_to_uri(path, null) : path;
    try {
        await later(Gio.DBus.session, "call", "org.gnome.NautilusPreviewer", "/org/gnome/NautilusPreviewer", "org.gnome.NautilusPreviewer2",
            "ShowFile", new GLib.Variant("(ssb)", [uri, "", true]), null, Gio.DBusCallFlags.NONE, 20000, null);
    } catch {
        open([path], "");               // without that program it is opened
    }
}
