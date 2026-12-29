// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// disk.js: reading and writing notes
// =============================================================================
// A part of worker.js. These rules keep every word safe:
//
//   - A file only gets its name, or its new words, when all of it is written.
//   - Nothing is written if nothing is different, and a new file never takes the place
//     of another one.
//   - What a file holds says whether somebody changed it. The time on it doesn't: some
//     programs that carry files around set it as they like.
//   - What goes, goes to the Trash.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { complain, later, script, within } from "../talk.js";

const beside = file => import.meta.url.replace(/apps\/notes\/[^/]+$/, file);
export const note = script(beside("apps/notes/note.js"), ["linksIn", "relink", "show", "about", "plain", "seek", "isNote", "stemOf", "nameFor", "isMade"]);
export const both = script(beside("apps/notes/both.js"), ["together", "renamed", "between"]);
const { freeName } = script(beside("apps/files/plan.js"), ["freeName"]);
const { kindOfEnding, ending } = script(beside("miracle/places.js"), ["kindOfEnding", "ending"]);
export const kindOf = path => kindOfEnding(ending(path));

const { FileCopyFlags: How, FileType: Type, IOErrorEnum: Wrong } = Gio, NORMAL = GLib.PRIORITY_DEFAULT, LINKS = Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS;
const WISH = "standard::name,standard::type,standard::is-symlink,standard::size,time::modified,time::modified-usec,time::changed,time::changed-usec";
const HALF = /^\.miracle-[0-9a-f]{8}\.note$/;       // what isn't whole yet
const GLIBS = /^\.goutputstream-/;       // the same, when GLib writes new words into a file
const writing = new Set();              // those that we are writing now
const at = path => Gio.File.new_for_path(path);
const is = (error, ...kinds) => kinds.some(kind => error.matches?.(Wrong, kind));
export const isGone = error => is(error, Wrong.NOT_FOUND, Wrong.NOT_DIRECTORY);
export const isFull = error => is(error, Wrong.NO_SPACE);
export const isLocked = error => is(error, Wrong.READ_ONLY, Wrong.PERMISSION_DENIED);
export const isFolder = path => GLib.file_test(path, GLib.FileTest.IS_DIR);
export const isThere = path => GLib.file_test(path, GLib.FileTest.EXISTS);
// Can something be written there? A drive from a Mac can often only be read.
export function isOpen(path) {
    try {
        return at(path).query_info("access::can-write", Gio.FileQueryInfoFlags.NONE, null).get_attribute_boolean("access::can-write");
    } catch {
        return false;
    }
}
export const sizeOf = path => {
    try {
        return at(path).query_info("standard::size", Gio.FileQueryInfoFlags.NONE, null).get_size();
    } catch {
        return -1;
    }
};
// A drive can hang, sometimes for minutes, and whoever asks it then hangs as well. So this is for
// everything on a drive: somebody else asks, and we go on. Gives null if there is nothing.
export const ask = path => later(at(path), "query_info_async", "standard::type,standard::size,time::modified", Gio.FileQueryInfoFlags.NONE, NORMAL, null)
    .then(info => ({ isFolder: info.get_file_type() === Type.DIRECTORY, size: info.get_size(), changed: info.get_attribute_uint64("time::modified") }), () => null);
// Doesn't wait for it any longer than this. Then there is no answer, not even null.
export const inTime = answer => within(answer, 3000);
// Do two files hold the same? Large ones are read in parts.
export async function areSame(a, b) {
    const [mine, theirs] = await Promise.all([a, b].map(ask));
    if (mine?.size !== theirs?.size)
        return false;
    const [one, other] = await Promise.all([a, b].map(async path => {
        const sum = new GLib.Checksum(GLib.ChecksumType.SHA256), stream = await later(at(path), "read_async", NORMAL, null);
        try {
            for (let bytes; (bytes = await later(stream, "read_bytes_async", 1048576, NORMAL, null)).get_size() > 0;)
                sum.update(bytes.toArray());
        } finally {
            stream.close_async(NORMAL, null, null);
        }
        return sum.get_string();
    }));
    return one === other;
}
export const nameOf = path => GLib.path_get_basename(path);
export const folderOf = path => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
export const join = (...parts) => parts.filter(part => part !== "").join("/");
export const isIn = (path, folder) => path.startsWith(`${folder}/`);
// Two names that some drives can't keep apart, "Tower.md" and "tower.md".
export const alike = name => name.normalize("NFC").toLowerCase();

// The way from a folder to a file, as it stands in a link: "../Stills/Tower.jpg".
export function wayTo(path, folder) {
    const from = folder.split("/"), to = path.split("/");
    while (from.length > 0 && to.length > 1 && from[0] === to[0]) {
        from.shift();
        to.shift();
    }
    return [...from.map(() => ".."), ...to].join("/");
}

// --- one after the other ------------------------------------------------------------------
// Whatever changes something waits until the one before is done, so two of them never
// have the same note in their hands.
let line = Promise.resolve();
export function turn(work) {
    const mine = line.then(work);
    line = mine.catch(() => {});
    return mine;
}

// --- words and bytes -------------------------------------------------------------------------
const printOf = bytes => GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, bytes);
// Some programs put a mark before the first letter that says how all of them are written.
const MARKS = [["utf-8", 0xef, 0xbb, 0xbf], ["utf-16le", 0xff, 0xfe], ["utf-16be", 0xfe, 0xff]];
function wordsIn(bytes) {
    const [way, ...mark] = MARKS.find(([, ...all]) => all.every((byte, n) => bytes[n] === byte)) ?? ["utf-8"], rest = bytes.subarray(mark.length);
    // Files from long ago have their letters in another way. Once somebody changes one, it
    // is written like all the others.
    try {
        return { text: new TextDecoder(way, { fatal: true }).decode(rest), marked: way === "utf-8" && mark.length > 0 };
    } catch {
        return { text: new TextDecoder("windows-1252").decode(rest), marked: false };
    }
}
const bytesOf = (text, marked) => new TextEncoder().encode(marked ? `\ufeff${text}` : text);
const stampOf = info => ["modified", "changed"].flatMap(what => [info.get_attribute_uint64(`time::${what}`), info.get_attribute_uint32(`time::${what}-usec`)]).concat(info.get_size()).join();
const timeOf = info => info.get_attribute_uint64("time::modified") * 1000 + Math.floor(info.get_attribute_uint32("time::modified-usec") / 1000);

// A note as it is now: { text, marked, print, changed, stamp }, or null if there is none.
export async function read(path) {
    try {
        // The time comes first. If somebody writes in between, it is looked at once more.
        const info = await later(at(path), "query_info_async", WISH, Gio.FileQueryInfoFlags.NONE, NORMAL, null);
        const [, bytes] = await later(at(path), "load_contents_async", null);
        return { ...wordsIn(bytes), print: printOf(bytes), changed: timeOf(info), stamp: stampOf(info) };
    } catch (error) {
        if (isGone(error) || is(error, Wrong.IS_DIRECTORY))
            return null;
        throw error;
    }
}

// --- writing --------------------------------------------------------------------------------------
// Somebody else has written in a note while we did. What we have doesn't fit to it any more.
export class Late extends Error {}
export const isLate = error => error instanceof Late;
// Does it again then, with what is there now.
export async function inPeace(work) {
    for (let n = 1; ; n++) {
        try {
            return await work();
        } catch (error) {
            if (!isLate(error) || n === 5)
                throw error;
        }
    }
}
// Words into a new file, and right down to the disk. GLib only does that with a file that is
// there already, so first there is an empty one.
async function fill(file, bytes) {
    await later(await later(file, "create_async", Gio.FileCreateFlags.NONE, NORMAL, null), "close_async", NORMAL, null);
    const stream = await later(file, "replace_async", null, false, Gio.FileCreateFlags.NONE, NORMAL, null);
    try {
        for (let from = 0; from < bytes.length;)
            from += await later(stream, "write_bytes_async", new GLib.Bytes(bytes.subarray(from)), NORMAL, null);
    } catch (error) {
        // Closed the usual way it would be taken for whole. (That is also why this isn't one call
        // of replace_contents_async: on a full disk it leaves half a file in the place of the old one.)
        const never = new Gio.Cancellable();
        never.cancel();
        await later(stream, "close_async", NORMAL, never).catch(() => {});
        throw error;
    }
    await later(stream, "close_async", NORMAL, null);
}
// A note that is copied keeps its time, so the newest one is still the newest.
function setTime(file, time) {
    try {
        const info = new Gio.FileInfo();
        info.set_attribute_uint64("time::modified", Math.floor(time / 1000));
        info.set_attribute_uint32("time::modified-usec", time % 1000 * 1000);
        file.set_attributes_from_info(info, Gio.FileQueryInfoFlags.NONE, null);
    } catch {
        // Then it is from now.
    }
}
// Something new for a file that is there. It is whole before it takes the place of the old one,
// so whatever happens, one of both is there. GLib can do that as well, but if there is no room for
// a second file, it empties the first one and writes into that. `stamp` is from when we read it.
async function renew(path, bytes, time, stamp = "") {
    let real = path;
    for (let n = 0; n < 20 && GLib.file_test(real, GLib.FileTest.IS_SYMLINK); n++)
        real = GLib.canonicalize_filename(GLib.file_read_link(real), folderOf(real));
    if (!isOpen(real))
        throw new Gio.IOErrorEnum({ code: Wrong.PERMISSION_DENIED, message: `${real} can only be read` });
    await through(folderOf(real), async part => {
        await fill(part, bytes);
        try {
            at(real).copy_attributes(part, How.NOFOLLOW_SYMLINKS, null);     // who may read it, and its tags
        } catch {
            // This drive has no such things.
        }
        setTime(part, time || Date.now());
    }, async part => {
        const now = stamp === "" ? "" : await later(at(real), "query_info_async", WISH, Gio.FileQueryInfoFlags.NONE, NORMAL, null).then(stampOf, () => "gone");
        if (now !== stamp)
            throw new Late(`somebody else has just written ${real}`);
        await later(part, "move_async", at(real), How.OVERWRITE | How.NOFOLLOW_SYMLINKS | How.NO_FALLBACK_FOR_MOVE, NORMAL, null, null);
    });
}
// New words for a note that is there. `like` is how it was read.
export const write = (path, text, like, time) => renew(path, bytesOf(text, like?.marked), time, like?.stamp);
export const namesIn = async folder => {
    const names = [];
    try {
        for await (const some of children(folder))
            names.push(...some.map(info => info.get_name()));
    } catch (error) {
        if (!isGone(error))
            throw error;
    }
    return names;
};
// A name that is free in all of these folders, also on a drive that takes "tower.md" and
// "Tower.md" for the same.
export async function freeIn(folders, name) {
    const taken = (await Promise.all(folders.map(namesIn))).flat().map(alike);
    return freeName(name, false, wish => taken.includes(alike(wish)));
}
// Gives something that is whole its name, in the same folder. If there is one with that
// name already, both stay. Gives back its name.
async function settle(file, folder, name, exactly = false) {
    for (;;) {
        const free = exactly ? name : await freeIn([folder], name);
        try {
            await later(file, "move_async", at(join(folder, free)), How.NOFOLLOW_SYMLINKS | How.NO_FALLBACK_FOR_MOVE, NORMAL, null, null);
            return free;
        } catch (error) {
            if (exactly || !is(error, Wrong.EXISTS))
                throw error;
        }
    }
}
// Folders that are missing are made. Only the project on a drive has to be there already: if it
// isn't, somebody has just pulled the drive out, and everything would go to the wrong place.
export const onDrives = new Set();
function ready(folder) {
    const drive = [...onDrives].find(root => isIn(folder, root));
    if (drive && !isFolder(drive))
        throw new Gio.IOErrorEnum({ code: Wrong.NOT_FOUND, message: `${drive} has just gone` });
    if (isFolder(folder))
        return;
    try {
        at(folder).make_directory_with_parents(null);
    } catch (error) {
        if (!is(error, Wrong.EXISTS))
            throw error;
    }
}
// First it is written under a hidden name, and then `place` gives it the real one.
async function through(folder, make, place) {
    ready(folder);
    const half = `.miracle-${GLib.uuid_string_random().slice(0, 8)}.note`, part = at(join(folder, half));
    writing.add(half);
    try {
        await make(part);
        return await place(part);
    } catch (error) {
        await later(part, "delete_async", NORMAL, null).catch(() => {});     // maybe it never got that far
        throw error;
    } finally {
        writing.delete(half);
    }
}
// A new note. Gives the name it got.
export const create = (folder, name, text, like = null, time = 0) => through(folder, async part => {
    await fill(part, bytesOf(text, like?.marked));
    if (time)
        setTime(part, time);
}, part => settle(part, folder, name));
// A copy of a picture, a sound or a clip.
export const copy = (from, folder, name = nameOf(from)) => through(folder, part =>
    later(at(from), "copy_async", part, How.TARGET_DEFAULT_PERMS, NORMAL, null, null), part => settle(part, folder, name));
// Right down to the disk. A drive that is pulled out a moment later has it, and a copy that is
// about to be thrown away was really copied.
export const down = path => later(Gio.Subprocess.new(["sync", path], Gio.SubprocessFlags.NONE), "wait_check_async", null);
// Something of ours goes to another folder. On the same drive it only gets another name there.
export async function bring(from, folder, name = nameOf(from)) {
    ready(folder);
    try {
        return await settle(at(from), folder, name);
    } catch (error) {
        if (!is(error, Wrong.NOT_SUPPORTED))
            throw error;
    }
    const now = await copy(from, folder, name);
    await down(join(folder, now));
    await erase(from);
    return now;
}
// The same note in another place, byte for byte. If something with that name is there that
// wasn't there before (`isNew`), nothing is written and it says so. `stamp` is from the old one.
export async function carry(from, to, isNew, stamp) {
    const info = await later(at(from), "query_info_async", WISH, Gio.FileQueryInfoFlags.NONE, NORMAL, null), [, bytes] = await later(at(from), "load_contents_async", null);
    if (!isNew && isThere(to))
        await renew(to, bytes, timeOf(info), stamp);
    else
        await through(folderOf(to), async part => {
            await fill(part, bytes);
            setTime(part, timeOf(info));
        }, part => settle(part, folderOf(to), nameOf(to), true));
}
export const isTaken = error => is(error, Wrong.EXISTS);
// Is something in the way of this new name? If only the capitals are others, it can be the note
// itself.
export const isFree = (from, to) => alike(from) === alike(to) ? [-1, idOf(from)].includes(idOf(to)) : !isThere(to);
// Another name, or another folder on the same drive.
export async function move(from, to) {
    const folder = folderOf(to);
    ready(folder);
    if (alike(from) === alike(to) && isFree(from, to)) {
        await later(at(from), "move_async", at(to), How.OVERWRITE | How.NOFOLLOW_SYMLINKS | How.NO_FALLBACK_FOR_MOVE, NORMAL, null, null);
        return nameOf(to);
    }
    return settle(at(from), folder, nameOf(to));
}
function idOf(path) {
    try {
        return at(path).query_info("id::file", LINKS, null).get_attribute_string("id::file");
    } catch {
        return -1;
    }
}
export const erase = path => later(at(path), "delete_async", NORMAL, null).catch(error => {
    if (!isGone(error))
        throw error;
});

// A folder, if nothing is in it any more.
export const eraseEmpty = path => GLib.rmdir(path) === 0;
const isRealFolder = path => at(path).query_file_type(LINKS, null) === Type.DIRECTORY;
// A folder of ours with all that is in it.
export async function eraseAll(path) {
    for (const name of await namesIn(path))
        await (isRealFolder(join(path, name)) ? eraseAll : erase)(join(path, name));
    eraseEmpty(path);
}
// What was never finished in a folder that only we write into, and in all that are in it.
export async function sweep(path, isHalf = name => HALF.test(name) || GLIBS.test(name)) {
    for (const name of await namesIn(path)) {
        if (isRealFolder(join(path, name)))
            await sweep(join(path, name));
        else if (isHalf(name) && !writing.has(name))
            await erase(join(path, name));
    }
}

// Some drives have no Trash. Then the one of this computer keeps it, in `spare` until then.
export async function bin(path, spare) {
    try {
        await later(at(path), "trash_async", NORMAL, null);
    } catch (error) {
        if (isGone(error))
            return;
        if (!is(error, Wrong.NOT_SUPPORTED))
            throw error;
        const name = await copy(path, spare);
        await later(at(join(spare, name)), "trash_async", NORMAL, null).catch(complain);
        await erase(path);
    }
}

// --- what lies in a folder ------------------------------------------------------------------------
async function* children(folder) {
    const all = await later(at(folder), "enumerate_children_async", WISH, Gio.FileQueryInfoFlags.NONE, NORMAL, null);
    try {
        for (;;) {
            const some = await later(all, "next_files_async", 200, NORMAL, null);
            if (some.length === 0)
                return;
            yield some;
        }
    } finally {
        all.close_async(NORMAL, null, null);
    }
}
const DEEP = 8, MOST = 5000;

// A folder with notes, and what lies in it. Every name is the way to it from there:
// "Tower.md", "Ideas/Tower.md". look() reads only what is different since the last time.
export class Folder {
    constructor(path, skip = () => false) {
        // `skip` are folders in it that belong to somebody else.
        Object.assign(this, { path, skip, notes: new Map(), files: new Map(), folders: [], watches: new Map(), timer: 0, isWatched: false });
    }
    // Gives { changed: [name], gone: [name] }. With `all` one closed folder in it is an error,
    // because then nobody can say what isn't there any more.
    async look(all = false) {
        const found = new Map(), files = new Map(), folders = [""], changed = [], gone = [];
        for (let n = 0; n < folders.length; n++) {
            const inside = folders[n];
            try {
                for await (const some of children(join(this.path, inside))) {
                    for (const info of some) {
                        const name = join(inside, info.get_name()), last = info.get_name();
                        // The computer went off in the middle of it, or the drive was pulled out. There
                        // is only one of us, so it isn't from somebody who is still writing.
                        if (HALF.test(last) && !writing.has(last) || GLIBS.test(last) && Date.now() - timeOf(info) > 3600000)
                            erase(join(this.path, name)).catch(() => {});
                        if (last.startsWith("."))
                            continue;
                        if (info.get_file_type() === Type.DIRECTORY) {
                            // One that only points to another could lead round in a circle.
                            if (!info.get_is_symlink() && name.split("/").length < DEEP && !this.skip(join(this.path, name)))
                                folders.push(name);
                        } else if (info.get_file_type() === Type.REGULAR && !note.isNote(last)) {
                            files.set(name, { size: info.get_size(), stamp: stampOf(info) });
                        } else if (info.get_file_type() === Type.REGULAR && found.size < MOST) {
                            found.set(name, stampOf(info));
                        }
                    }
                }
            } catch (error) {
                // No folder yet means no notes yet.
                if (!(isGone(error) && inside === "") && all)
                    throw error;
            }
        }
        const line = [...found].filter(([name, stamp]) => this.notes.get(name)?.stamp !== stamp).map(([name]) => name);
        await Promise.all(Array.from({ length: 12 }, async () => {
            for (let name; (name = line.pop()) !== undefined;) {
                const now = await read(join(this.path, name)).catch(error => {
                    if (all)
                        throw error;
                    return null;
                });
                if (!now) {
                    found.delete(name);
                    continue;
                }
                if (this.notes.get(name)?.print !== now.print)
                    changed.push(name);
                this.notes.set(name, now);
            }
        }));
        for (const name of [...this.notes.keys()])
            if (!found.has(name) && this.notes.delete(name))
                gone.push(name);
        Object.assign(this, { files, folders });
        if (this.isWatched)
            this.watch(this.different);
        return { changed: changed.sort(), gone };
    }
    // Tells when something in it is different, a moment later and once for many.
    watch(different) {
        this.different = different;
        this.isWatched = true;
        for (const [path, watch] of this.watches)
            if (!(isFolder(this.path) && this.folders.some(name => join(this.path, name) === path)) && this.watches.delete(path))
                watch.cancel();
        // As long as there is no folder, the nearest one around it is where it will appear.
        let around = this.path, next = "";
        for (; around !== "" && !isFolder(around); around = folderOf(around))
            next = nameOf(around);
        for (const path of next === "" ? this.folders.slice(0, 80).map(name => join(this.path, name)) : [around]) {
            if (this.watches.has(path))
                continue;
            try {
                const watch = at(path).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
                watch.connect("changed", (_watch, ...files) => {
                    const names = files.filter(file => file instanceof Gio.File).map(file => file.get_basename());
                    if (names.some(name => next === "" ? !name.startsWith(".") : name === next))
                        this.soon();
                });
                this.watches.set(path, watch);
            } catch {
                // Somewhere far away, where nobody tells what changes.
            }
        }
    }
    soon(time = 250) {
        if (this.timer || !this.isWatched)
            return;
        this.timer = GLib.timeout_add(NORMAL, time, () => {
            this.timer = 0;
            this.different();
            return GLib.SOURCE_REMOVE;
        });
    }
    unwatch() {
        this.isWatched = false;
        this.watches.forEach(watch => watch.cancel());
        this.watches.clear();
        if (this.timer)
            GLib.source_remove(this.timer);
        this.timer = 0;
    }
}
