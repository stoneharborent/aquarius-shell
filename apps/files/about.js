// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// about.js: what a file looks like, how long it is, and which apps can open it
// =============================================================================
// A part of worker.js. The small pictures are the ones every other app here uses
// too, and GNOME's own program makes them, locked away from everything else.
// Anything that reads a clip is a program of its own: a broken file that brings
// it down doesn't take the window along.
//
// What is only in Miracle Drive has them too. Of a clip only the few parts are read that
// it takes. They are put where they belong once the file is here, so they are made once.
// =============================================================================
import Gio from "gi://Gio";
import GioUnix from "gi://GioUnix";
import GLib from "gi://GLib";

import { complain, later, run, say, wait } from "../talk.js";
import * as Cloud from "./cloud.js";
import { awayAt, kindOf, places, plan } from "./folders.js";

let small = null, wide = null, Pixbuf = null;
try {
    const { default: GnomeDesktop } = await import("gi://GnomeDesktop?version=4.0");
    // 512 points wide, because on the screen of a Mac every point is four. And 1024 for the
    // one that somebody looks at. GNOME throws the oldest away when they take too much room.
    const { DesktopThumbnailFactory: Maker, DesktopThumbnailSize: Size } = GnomeDesktop;
    small = Maker.new(Size.XLARGE);
    wide = Maker.new(Size.XXLARGE);
    ({ default: { Pixbuf } } = await import("gi://GdkPixbuf"));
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
    const folder = GLib.path_get_dirname(path), all = plan.smallOnes(GLib.path_get_basename(path)).map(name => `${folder}/${name}`);
    return all.find(lives) ?? all.find(awayAt) ?? "";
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
const LITTLE = ["-probesize", "500000"];  // what isn't here comes over the network, so not five million bytes
async function lengthOf({ from: path, when: changed, id }) {
    const known = lengths.get(path);
    if (known?.[0] === changed)
        return known[1];
    const from = id ? [...LITTLE, await Cloud.link(id, "proxy")] : [path];
    const text = await run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", ...from], 15), seconds = Number(text.trim()) || 0;
    if (id && text === "")
        throw new Error("Miracle Drive doesn't give it");
    lengths.delete(path);               // so that the last ones used stay
    lengths.set(path, [changed, Math.round(seconds)]);
    dirty = true;
    return Math.round(seconds);
}

// --- a picture of what is in it ------------------------------------------------------------
// The picture itself will do if nothing makes a small one of it.
const PLAIN = /^image\/(png|jpeg|webp|gif|bmp|svg\+xml)$/;
async function pictureOf(by, maker = small) {
    const { from: path, type, when: changed, id } = by;
    const plain = PLAIN.test(type) && !id ? path : "";
    if (!maker)
        return plain;
    const uri = GLib.filename_to_uri(path, null), ready = maker.lookup(uri, changed);
    if (ready)
        return ready;
    if (!maker.can_thumbnail(uri, type, changed))
        return plain;
    if (id) {
        await fetchPicture(by, uri);
    } else {
        const made = await later(maker, "generate_thumbnail_async", uri, type, null);
        await later(maker, "save_thumbnail_async", made, uri, changed, null);
    }
    return maker.lookup(uri, changed) ?? "";
}
// The same for something that isn't here, in both sizes at once: of a clip one picture from a
// third of it, and the nearest one before that stands on its own. The others need all that
// comes before them. With one thread and without looking at the clock ffmpeg gives us the first
// one it has, and reads no further. Anything else has to come as a whole, so it can't be large.
const MOST = 40 * 1024 * 1024;
async function fetchPicture(by, uri) {
    const { type, when: changed, id, size } = by;
    const part = Gio.File.new_for_path(`${GLib.get_user_cache_dir()}/miracleos/${GLib.uuid_string_random()}`);
    GLib.mkdir_with_parents(part.get_parent().get_path(), 0o700);
    try {
        let made = null;
        if (type.startsWith("video/")) {
            await run(["ffmpeg", "-v", "error", "-nostdin", ...LITTLE, "-threads", "1", "-noaccurate_seek", "-ss", String(await lengthOf(by) / 3), "-i", await Cloud.link(id, "proxy"), "-map", "0:V:0",
                "-frames:v", "1", "-fps_mode", "passthrough", "-vf", "scale=1024:1024:force_original_aspect_ratio=decrease", "-pix_fmt", "rgb24", "-c:v", "png", "-f", "image2pipe", "-y", part.get_path()], 60);
            made = Pixbuf.new_from_file(part.get_path());
        } else if (size <= MOST) {
            await Cloud.fetch(id, part);
            made = await later(wide, "generate_thumbnail_async", part.get_uri(), type, null);
        }
        if (!made)
            return;
        const most = Math.max(made.get_width(), made.get_height()), fit = Math.min(1, 512 / most);
        await later(wide, "save_thumbnail_async", made, uri, changed, null);
        await later(small, "save_thumbnail_async", made.scale_simple(Math.max(1, Math.round(made.get_width() * fit)), Math.max(1, Math.round(made.get_height() * fit)), 2), uri, changed, null);
    } finally {
        await later(part, "delete_async", GLib.PRIORITY_DEFAULT, null).catch(() => {});
    }
}
// What a file is shown by: itself, or its small copy. That one can lie elsewhere than the clip.
function shownBy({ path, real, changed, id, size }) {
    const own = real ?? path, from = isRaw(own) && smallOne(own) || own, type = typeOf(from);
    if (from === own)
        return { from, type, when: real ? changedOf(own) : changed, id, size };
    const far = lives(from) ? null : awayAt(from);
    return { from, type, when: far?.changed ?? changedOf(from), id: far?.id, size: far?.size };
}
const typeOf = path => Gio.content_type_guess(path, null)[0];
const changedOf = path => Gio.File.new_for_path(path).query_info("time::modified", Gio.FileQueryInfoFlags.NONE, null).get_modification_date_time().to_unix();

// Only for what somebody can see. A new list takes the place of the old one. What comes from
// Miracle Drive has a line of its own, so nothing that is here has to wait for it.
const lines = [{ files: [], busy: 0 }, { files: [], busy: 0 }];
export function about(files) {
    for (const [at, line] of lines.entries()) {
        line.files = files.filter(file => at === (file.id ? 1 : 0));
        while (line.busy < 2 && line.files.length > 0)
            next(line);
    }
}
async function next(line) {
    const file = line.files.shift(), { path, changed } = file;
    line.busy++;
    let picture = "", seconds = 0, again = false;
    try {
        const by = shownBy(file), kind = kindOf(by.from, by.type);
        try {
            picture = await pictureOf(by);
        } catch {
            again = Boolean(by.id);     // else it keeps the drawing of its kind
        }
        if (kind === "video" || kind === "audio") {
            say({ about: path, changed, picture, seconds: 0, more: true });
            seconds = await lengthOf(by);
        }
    } catch (error) {
        if (file.id)
            again = true;               // it can't be reached now
        else
            complain(error);            // it was thrown away in the meantime
    }
    say({ about: path, changed, picture, seconds, ...again && { again } });
    line.busy--;
    if (line.files.length > 0)
        next(line);
}

// A sharp one of the file that somebody looks at. Who walks past many of them gets the last.
let looked = null, looking = false;
export async function large(file) {
    looked = file;
    if (looking)
        return;
    looking = true;
    while (looked) {
        const one = looked;
        looked = null;
        try {
            const by = shownBy(one);
            say({ large: one.path, changed: one.changed, picture: PLAIN.test(by.type) && !by.id ? by.from : await pictureOf(by, wide) });
        } catch {
            // Then the small one stays.
        }
    }
    looking = false;
}

// Somebody wants to unplug a drive: nothing on it is read any more.
export async function letGo(folder) {
    const on = path => plan.isInside(path, folder);
    lines[0].files = lines[0].files.filter(({ path, real }) => !on(real ?? path));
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
export async function facts({ path, real, id, changed }) {
    if (id)
        return farFacts(path, id, changed);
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
// What can be told from afar. Which camera it was would take too many questions.
async function farFacts(path, id, changed) {
    const type = typeOf(path), kind = kindOf(path, type), out = { facts: path, type: Gio.content_type_get_description(type), changed };
    try {
        if (["video", "audio"].includes(kind))
            Object.assign(out, await filmFacts(await Cloud.link(id)));
    } catch {
        // It can't be reached now.
    }
    say(out);
}
// Which device something came into Miracle Drive from. Only the server knows that.
export async function added(path, id) {
    try {
        const { added } = await Cloud.ask("GET", id ? `/about?id=${id}` : `/about?path=${encodeURIComponent(path)}`);
        say({ added: path, device: added.device ?? "", at: Math.floor(Date.parse(added.at) / 1000) });
    } catch {
        // Then nothing is said about it.
    }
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

// What is only in Miracle Drive: a clip or a sound plays from there, and anything else comes
// into a file that is gone again later. "" if it is too large for that, or can't come now.
const LOOKS = `${GLib.get_user_cache_dir()}/miracleos/looks`;
async function addressOf({ path, id, version, size }) {
    const by = shownBy({ path, id, size });
    if (["video", "audio"].includes(kindOf(by.from, by.type)))
        return by.id ? Cloud.link(by.id, "proxy") : GLib.filename_to_uri(by.from, null);
    if (size > MOST)
        return "";
    const folder = `${LOOKS}/${version}`, file = Gio.File.new_for_path(`${folder}/${GLib.path_get_basename(path)}`), part = Gio.File.new_for_path(`${folder}/${GLib.uuid_string_random()}`);
    if (!file.query_exists(null)) {
        GLib.mkdir_with_parents(folder, 0o700);
        await Cloud.fetch(id, part);
        await later(part, "move_async", file, Gio.FileCopyFlags.OVERWRITE, GLib.PRIORITY_DEFAULT, null, null);
    }
    return file.get_uri();
}
// What nobody has looked at since yesterday goes.
export async function tidy() {
    await run(["find", LOOKS, "-mindepth", "1", "-mtime", "+0", "-delete"], 30);
}

// `stays`: it is open already, and only shows another file.
export async function peek({ path, stays, tag, ...far }) {
    const mine = shown = { uri: "", tag };
    let uri = "";
    try {
        uri = far.id ? await addressOf({ path, ...far }) : path.startsWith("/") ? GLib.filename_to_uri(path, null) : path;
    } catch {
        // It can't be reached now.
    }
    // Somebody has chosen another one while it came.
    if (shown !== mine)
        return;
    if (uri === "") {
        shown = null;
        say({ unseen: path, why: far.size > MOST ? "large" : "far" });
        return;
    }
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
        // Without that program it is opened. An address is something that only players know.
        if (!far.id || uri.startsWith("file:") || usualFor(path)?.supports_uris())
            open([far.id ? uri : path], "");
        else
            say({ unseen: path, why: "app" });
    }
}
// Somebody goes on in our window, and it would only stand behind that.
export async function unpeek() {
    if (there)
        await ask(LOOK, "Close", null, 5000).catch(() => {});
}
