// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pictures.js: the small picture of a file, and how long a clip is
// =============================================================================
// The small pictures are the ones every other app here uses too, and GNOME's own program
// makes them, locked away from everything else. Anything that reads a clip is a program of
// its own: a broken file that brings it down doesn't take the helper along.
//
// What is only in Miracle Drive has them too. Of a clip only the few parts are read that
// it takes. They are put where they belong once the file is here, so they are made once.
//
// A file is asked for as { from: path, type, when: changed }, in seconds, and one that is
// only in Miracle Drive also has its { id, size }.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import * as Cloud from "./cloud.js";
import { complain, inTurn, later, run } from "./talk.js";

let small = null, Pixbuf = null;
export let wide = null;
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
export const typeOf = path => Gio.content_type_guess(path, null)[0];
export const changedOf = path => Gio.File.new_for_path(path).query_info("time::modified", Gio.FileQueryInfoFlags.NONE, null).get_modification_date_time().to_unix();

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
export async function lengthOf({ from: path, when: changed, id }) {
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
export const PLAIN = /^image\/(png|jpeg|webp|gif|bmp|svg\+xml)$/;
// A file that changes while its picture is being made is asked for again. Both lie in the same
// place and say when the file was changed, so the second one begins when the first is done.
export const pictureOf = (by, maker = small) => inTurn(by.from, () => madeOf(by, maker));
async function madeOf(by, maker) {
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
export const MOST = 40 * 1024 * 1024;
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
