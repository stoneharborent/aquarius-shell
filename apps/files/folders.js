// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// folders.js: what is in a folder, and which places there are
// =============================================================================
// A part of worker.js. A folder that a window shows is watched, and only what
// changes is told again, so nothing jumps while somebody is working in it.
//
// A file is { path, name, folder, kind, size, changed } and, only where it is so,
// { hidden, link, writing, from (where it was before the Trash), real (its own path) }.
// A path is a path, except in the Trash: there it is "trash:///name".
//
// In a folder of Miracle Drive there is also what isn't on this computer: { away: true,
// id, version }, and for a folder { holds: { files, bytes } }. Its path is the one it will
// have when it comes, so then it stays where it is, with the same date and picture.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { complain, later, say, script, wait, within } from "../talk.js";
import * as Cloud from "./cloud.js";

export const plan = script(import.meta.url.replace(/[^/]+$/, "plan.js"), ["signOf", "smallOnes", "plainKey", "freeName", "nameOnDrive", "opposite", "isInside", "parentOf", "nameOf",
    "rateOf", "nikonFacts", "redFacts", "moment", "projectOrder", "driveName", "driveIn", "cardIn", "wordFor", "shortName"]);
export const places = script(import.meta.url.replace(/apps\/files\/[^/]+$/, "miracle/places.js"), ["kindOfType", "kindOfEnding", "ending"]);

export const HOME = GLib.get_home_dir();
export const BIN = "trash:///";
export const PART = /^\.miracle-[0-9a-f]{8}\.(part$|old\.)/;     // what is still being copied
export const fileOf = path => path.startsWith("/") ? Gio.File.new_for_path(path) : Gio.File.new_for_uri(path);
export const pathOf = file => file.get_uri_scheme() === "trash" ? file.get_uri() : file.get_path() ?? file.get_uri();
export const isGone = error => error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND) ?? false;
// A drive that has fallen asleep takes up to ten seconds to wake up, and one on the network can
// take a minute. Some of GLib's jobs would hold up everything else here for as long, for example to
// watch a folder. So a drive is asked for something first in a way that doesn't, and once it has
// answered the others are quick.
export const knock = (file, stop = null) => later(file, "query_info_async", "standard::type", Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, stop).catch(() => null);
// An error of the card or the drive itself. GLib has no kind of its own for that, only the words.
export const isBroken = error => error.message?.includes(GLib.strerror(5)) ?? false;
export const isStopped = error => error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED) ?? false;

export const LOOK = "standard::name,standard::display-name,standard::type,standard::is-hidden,standard::is-backup,standard::is-symlink,standard::fast-content-type,standard::size,standard::target-uri,time::modified,trash::orig-path,trash::deletion-date";
const ZIPS = /^application\/(zip|gzip|x-(7z-)?compressed(-tar)?|x-(tar|rar|xz|bzip2?|zstd)|vnd\.rar|x-.*-compressed-tar)$/;

const WHY = [[Gio.IOErrorEnum.NOT_FOUND, "gone"], [Gio.IOErrorEnum.PERMISSION_DENIED, "closed"], [Gio.IOErrorEnum.NOT_DIRECTORY, "file"]];

export function kindOf(name, type) {
    const kind = places.kindOfType(type);
    return kind !== "other" ? kind : ZIPS.test(type) ? "zip" : places.kindOfEnding(places.ending(name));
}
export function entry(file, info) {
    const inside = info.get_file_type() === Gio.FileType.DIRECTORY, name = info.get_display_name();
    const out = { path: pathOf(file), name, folder: inside, kind: inside ? "folder" : kindOf(name, info.get_attribute_string("standard::fast-content-type") ?? ""),
        size: inside ? 0 : info.get_size(), changed: info.get_modification_date_time()?.to_unix() ?? 0 };
    if (info.get_is_hidden() || info.get_is_backup())
        out.hidden = true;
    if (info.get_is_symlink())
        out.link = true;
    const from = info.get_attribute_byte_string("trash::orig-path");
    if (from) {
        out.from = from;
        out.name = GLib.path_get_basename(from);
        out.hidden = false;
        out.changed = info.get_deletion_date()?.to_unix() ?? out.changed;
        const real = info.get_attribute_string("standard::target-uri");
        if (real)
            out.real = Gio.File.new_for_uri(real).get_path();
    }
    return out;
}
// The same for something that is only in Miracle Drive.
function awayEntry({ id, path, kind, files, sizeBytes, changedMs, versionId }) {
    const name = GLib.path_get_basename(path), folder = kind === "folder";
    return { path, name, folder, kind: folder ? "folder" : kindOf(name, Gio.content_type_guess(name, null)[0]), size: folder ? 0 : sizeBytes, changed: Math.floor((changedMs ?? 0) / 1000),
        ...(name.startsWith(".") || name.endsWith("~")) && { hidden: true }, away: true, id, ...!folder ? { version: versionId } : files !== undefined && { holds: { files, bytes: sizeBytes } } };
}
// Everything in a folder, a few hundred at a time.
export async function* children(folder, wish, stop, flags = Gio.FileQueryInfoFlags.NONE) {
    const all = await later(folder, "enumerate_children_async", wish, flags, GLib.PRIORITY_DEFAULT, stop);
    try {
        for (;;) {
            const some = await later(all, "next_files_async", 200, GLib.PRIORITY_DEFAULT, stop);
            if (some.length === 0)
                return;
            yield some;
        }
    } finally {
        all.close_async(GLib.PRIORITY_DEFAULT, null, null);
    }
}
// The same, and nothing is missing without a word. GLib leaves out what it can't ask about: a file on a card
// or a drive that is dying, maybe a folder with all the clips in it, or one with a name that can't be opened
// here, like "Vol. 1." on a drive from a Mac. But their names are known, so those are read once more. Then
// each of them is asked about by itself, and `odd` hears if that fails: (error, info), and all that
// `info` has are the NAMES. An error of the folder itself comes at the end, after everything that could be read.
const NAMES = "standard::name,standard::display-name,standard::type";       // what GLib knows without asking about each file
function nameOf(info) {
    try {
        return info.get_name();
    } catch {
        return null;                    // in letters that this century doesn't use, see whoever asks
    }
}
export async function* everything(folder, wish, stop, flags, odd) {
    const told = new Set(), gone = new Set();
    let wrong = null;
    const listed = async function* (what) {
        try {
            yield* children(folder, what, stop, flags);
        } catch (error) {
            wrong = error;
        }
    };
    const others = async () => {
        const out = [];
        for await (const some of listed(NAMES))
            out.push(...some.filter(info => nameOf(info) !== null && !told.has(nameOf(info))));
        return out;
    };
    for await (const some of listed(wish)) {
        some.forEach(info => told.add(nameOf(info)));
        yield some;
    }
    // A phone tells everything at once, and takes its time for it.
    if (folder.is_native() && !(wrong && (isStopped(wrong) || WHY.some(([kind]) => wrong.matches?.(Gio.IOErrorEnum, kind))))) {
        wrong = null;
        for (const info of await others()) {
            try {
                yield [await later(folder.get_child(info.get_name()), "query_info_async", wish, flags, GLib.PRIORITY_DEFAULT, stop)];
            } catch (error) {
                if (isStopped(error))
                    throw error;
                if (isGone(error))
                    gone.add(info.get_name());
                else
                    await odd(error, info);
            }
        }
        // Somebody has just deleted it. Or it is still there.
        for (const info of gone.size > 0 ? await others() : [])
            if (gone.has(info.get_name()))
                await odd(new Error("name"), info);
    }
    if (wrong)
        throw wrong;
}
// Whether its folder has something with that name, also if that can't be opened.
export async function isListed(file) {
    try {
        for await (const some of children(file.get_parent(), NAMES, null))
            if (some.some(info => nameOf(info) === file.get_basename()))
                return true;
    } catch {
        // Then the folder is gone, too.
    }
    return false;
}

// --- a folder that somebody looks at -----------------------------------------------------
// `files` is what lies on the disk, `away` what is only in Miracle Drive, `told` what the
// window knows. Names that may be different now are in `changed` until somebody looks.
const seen = new Map();                 // path: { count, stop, files, away, told, changed, writing, cloud, inside, here, slow, wrong }

export function look(path) {
    const now = seen.get(path);
    if (now) {
        now.count++;
        if (now.wrong)
            lost(path, now, now.wrong);
        else if (now.ready || now.slow)
            tell(path, now);
        return;
    }
    const one = { count: 1, stop: new Gio.Cancellable(), files: new Map(), away: new Map(), told: new Map(), marks: "{}", changed: new Set(), writing: new Set(), timer: 0, inside: false, here: true,
        ready: false, slow: false, wrong: "" };
    seen.set(path, one);
    one.cloud = Cloud.watch(path, found => heard(path, one, found));
    begin(path, one).catch(complain);
}
async function begin(path, one) {
    const turn = one.turn = {}, counts = () => one.turn === turn && !one.stop.is_cancelled();
    const work = knock(fileOf(path), one.stop).then(() => counts() && (watch(path, one), read(path, one)));
    // Nobody has to look at an empty window without a word.
    if (await within(work.then(() => true), 1500) === undefined && counts() && one.files.size === 0) {
        one.slow = true;
        one.wrong = "";
        tell(path, one);
    }
    await work;
}
function watch(path, one) {
    one.watch?.cancel();
    one.writing.clear();
    try {
        one.watch = fileOf(path).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
        one.watch.connect("changed", (_watch, file, other, what) => {
            if (file.equal(fileOf(path))) {
                if ([Gio.FileMonitorEvent.DELETED, Gio.FileMonitorEvent.UNMOUNTED, Gio.FileMonitorEvent.MOVED_OUT].includes(what))
                    vanished(path, one).catch(complain);
                else if (what === Gio.FileMonitorEvent.CREATED && !one.here)
                    begin(path, one).catch(complain);
                return;
            }
            for (const each of [file, other])
                if (each && each.has_parent(fileOf(path)) && !PART.test(each.get_basename()))
                    one.changed.add(each.get_basename());
            // While something is being written it changes all the time.
            const writing = what === Gio.FileMonitorEvent.CHANGED;
            one.writing[writing ? "add" : "delete"](file.get_basename());
            soon(path, one, writing ? 900 : 120);
        });
    } catch {
        // Somewhere far away, where nobody tells us what changes.
    }
}
// What is only in Miracle Drive, in a folder that somebody looks at.
export const awayAt = path => seen.get(GLib.path_get_dirname(path))?.away.get(GLib.path_get_basename(path));
export function leave(path) {
    const one = seen.get(path);
    if (!one || --one.count > 0)
        return;
    seen.delete(path);
    one.stop.cancel();
    one.watch?.cancel();
    Cloud.unwatch(one.cloud);
    if (one.timer)
        GLib.source_remove(one.timer);
}
function lost(path, one, wrong = "gone") {
    one.files.clear();
    one.told.clear();
    one.wrong = wrong;
    say({ list: path, files: [], wrong });
}
// The folder isn't on the disk any more. In Miracle Drive it may have left only this computer.
async function vanished(path, one) {
    one.files.clear();
    if (await isAway(path, one))
        tell(path, one);
    else if (seen.get(path) === one)
        lost(path, one);
}
async function isAway(path, one) {
    await Promise.race([Cloud.again(one.cloud), wait(3000)]);
    one.here = !one.inside;
    return one.inside && seen.get(path) === one;
}
function tell(path, one, more = one.slow) {
    one.told = new Map([...one.away, ...one.files]);
    say({ list: path, files: [...one.told.values()], ...!one.here && { away: true }, ...more && { more }, ...one.slow && one.told.size === 0 && { wrong: "slow" }, ...one.odd && { odd: one.odd } });
    if (one.marks !== "{}")
        say({ marks: path, of: JSON.parse(one.marks) });
}
// Tells what is different now, of these names.
function update(path, one, names) {
    const files = [], gone = [];
    for (const name of names) {
        const now = one.files.get(name) ?? one.away.get(name), before = one.told.get(name);
        if (JSON.stringify(now) === JSON.stringify(before))
            continue;
        if (now) {
            one.told.set(name, now);
            files.push(now);
        } else {
            one.told.delete(name);
            gone.push(before.path);
        }
    }
    if (files.length + gone.length > 0)
        say({ changed: path, files, gone });
}
// What Miracle Drive knows of it, each time that may be different. Null: it isn't in there.
function heard(path, one, found) {
    const before = one.away, marks = { ...found?.marks };
    one.inside = found !== null;
    one.away = new Map();
    for (const each of found?.away ?? []) {
        const file = awayEntry(each);
        one.away.set(file.name, file);
        if (each.mark.state !== "away")
            marks[file.name] = each.mark;
    }
    const was = one.marks;
    one.marks = JSON.stringify(marks);
    if (found && (one.wrong || !one.here && found.isHere)) {
        one.here = true;
        begin(path, one).catch(complain);
    } else if (one.ready) {
        // What isn't away any more has come. It is on the disk, and only that isn't told yet.
        for (const name of before.keys())
            if (!one.away.has(name))
                one.changed.add(name);
        update(path, one, one.away.keys());
        if (one.changed.size > 0)
            soon(path, one, 0);
        if (one.marks !== was)
            say({ marks: path, of: marks });
    }
}
async function read(path, one) {
    const folder = fileOf(path), found = new Map();
    let told = GLib.get_monotonic_time();
    one.odd = 0;
    one.reading = true;
    // What can't be read any more is shown all the same. Or a card with all its clips in one folder
    // like that would look empty.
    const broken = (_error, info) => {
        info.set_size(0);
        info.set_is_hidden(info.get_name().startsWith("."));
        ["standard::is-symlink", "standard::is-backup"].forEach(one => info.set_attribute_boolean(one, false));
        found.set(info.get_name(), entry(folder.get_child(info.get_name()), info));
    };
    try {
        for await (const some of everything(folder, LOOK, one.stop, Gio.FileQueryInfoFlags.NONE, broken)) {
            for (const info of some) {
                try {
                    if (!PART.test(info.get_name()))
                        found.set(info.get_name(), entry(folder.get_child(info.get_name()), info));
                } catch {
                    one.odd++;          // a name in letters that this century doesn't use
                }
            }
            // A slow drive shows what it has so far.
            if (!one.ready && GLib.get_monotonic_time() - told > 400000) {
                told = GLib.get_monotonic_time();
                one.files = found;
                tell(path, one, true);
            }
        }
        one.here = true;
        // Or what isn't here would jump in a moment later.
        await Cloud.settled(one.cloud);
    } catch (error) {
        if (isStopped(error))
            return;
        const usual = WHY.find(([kind]) => error.matches?.(Gio.IOErrorEnum, kind))?.[1], wrong = usual ?? (isBroken(error) ? "broken" : error.message);
        // On a drive that is dying, some of it is worth more than nothing.
        if ((usual || found.size === 0) && (wrong !== "gone" || !await isAway(path, one)))
            return seen.get(path) === one && lost(path, one, wrong);
    } finally {
        one.reading = one.slow = false;
    }
    if (seen.get(path) !== one)
        return;
    one.files = found;
    one.ready = true;
    one.wrong = "";
    tell(path, one);
}
function soon(path, one, time) {
    const when = GLib.get_monotonic_time() + time * 1000;
    if (one.timer && one.when <= when)
        return;
    if (one.timer)
        GLib.source_remove(one.timer);
    one.when = when;
    one.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, time, () => {
        one.timer = 0;
        refresh(path, one).catch(complain);
        return GLib.SOURCE_REMOVE;
    });
}
async function refresh(path, one) {
    if (!one.ready || one.reading)
        return soon(path, one, 200);
    const names = [...one.changed];
    one.changed.clear();
    if (names.length > 300)
        return read(path, one);
    const folder = fileOf(path);
    let isLess = false;
    for (const name of names) {
        const file = folder.get_child(name);
        try {
            const now = entry(file, await later(file, "query_info_async", LOOK, Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, one.stop));
            if (one.writing.has(name))
                now.writing = true;
            one.files.set(name, now);
        } catch (error) {
            if (isStopped(error))
                return;
            if (isGone(error))
                isLess = one.files.delete(name) || isLess;
        }
    }
    // In Miracle Drive it may only have left this computer.
    if (isLess && one.inside)
        await Promise.race([Cloud.again(one.cloud), wait(1000)]);
    update(path, one, names);
}

// --- the folders of a project, and how much is in each -----------------------------------
// `own` are the ones on the disk. In a project of Miracle Drive there can be more that are
// only there, and all of them are told together, each time that something is different.
const insides = new Map();              // path: { count, watches, timer, cloud, found, own, wrong, told, counts, turn }

export function inside(path) {
    const now = insides.get(path);
    if (now) {
        now.count++;
        now.told = "";
        count(path, now).catch(complain);
        return;
    }
    const one = { count: 1, watches: new Map(), timer: 0, found: null, own: null, wrong: "", told: "", counts: 0, turn: 0 };
    insides.set(path, one);
    one.cloud = Cloud.watch(path, found => {
        one.found = found;
        tellRows(path, one).catch(complain);
    });
    count(path, one).catch(complain);
}
export function outside(path) {
    const one = insides.get(path);
    if (!one || --one.count > 0)
        return;
    insides.delete(path);
    Cloud.unwatch(one.cloud);
    for (const watch of one.watches.values())
        watch.cancel();
    if (one.timer)
        GLib.source_remove(one.timer);
}
async function namesIn(path) {
    const names = new Set();
    try {
        for await (const some of children(fileOf(path), "standard::name,standard::is-hidden", null))
            some.filter(info => !info.get_is_hidden()).forEach(info => names.add(info.get_name()));
    } catch {
        // Closed for us, or not here.
    }
    return names;
}
async function count(path, one) {
    const rows = [], wish = "standard::name,standard::display-name,standard::type,standard::is-hidden", mine = ++one.counts;
    let wrong = "";
    try {
        for await (const some of children(fileOf(path), wish, null))
            for (const info of some)
                if (info.get_file_type() === Gio.FileType.DIRECTORY && !info.get_is_hidden())
                    rows.push({ name: info.get_display_name(), path: GLib.build_filenamev([path, info.get_name()]), count: 0 });
        for (const row of rows.slice(0, 40))
            row.count = (await namesIn(row.path)).size;
    } catch (error) {
        wrong = isGone(error) ? "gone" : error.message;
    }
    if (mine !== one.counts)
        return;                         // it is already being counted again
    Object.assign(one, { own: rows, wrong });
    await Cloud.settled(one.cloud);
    await tellRows(path, one);
    if (insides.get(path) !== one)
        return;
    for (const each of [path, ...rows.slice(0, 40).map(row => row.path)]) {
        if (one.watches.has(each))
            continue;
        try {
            const watch = fileOf(each).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
            watch.connect("changed", (_watch, _file, _other, what) => {
                if (one.timer || [Gio.FileMonitorEvent.CHANGED, Gio.FileMonitorEvent.CHANGES_DONE_HINT, Gio.FileMonitorEvent.ATTRIBUTE_CHANGED].includes(what))
                    return;
                one.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
                    one.timer = 0;
                    count(path, one).catch(complain);
                    return GLib.SOURCE_REMOVE;
                });
            });
            one.watches.set(each, watch);
        } catch {
            // Then the number is right again the next time.
        }
    }
}
async function tellRows(path, one) {
    if (one.own === null)
        return;                         // the disk is still being read
    const turn = ++one.turn, marks = one.found?.marks ?? {}, all = one.own.map(row => ({ ...row, mark: marks[GLib.path_get_basename(row.path)] }));
    for (const { id, name, path: there, kind, mark } of one.found?.away ?? [])
        if (kind === "folder" && !name.startsWith(".") && !all.some(row => row.path === there))
            all.push({ name, path: there, count: 0, away: true, id, mark: mark.state === "away" ? undefined : mark });
    // What isn't here counts, too. The disk is read after that: what is just coming is then on
    // one side or on both, but never on none.
    await Promise.all(all.slice(0, 40).filter(row => row.away || ["coming", "noRoom", "partly", "leaving"].includes(row.mark?.state)).map(async row => {
        const away = (await Cloud.folder(row.path))?.away ?? [], names = await namesIn(row.path);
        away.filter(each => !each.name.startsWith(".")).forEach(each => names.add(each.name));
        row.count = names.size;
    }));
    if (insides.get(path) !== one || turn !== one.turn)
        return;
    const wrong = one.wrong === "gone" && one.found ? "" : one.wrong, said = { inside: path, rows: plan.projectOrder(all), ...wrong && { wrong } };
    if (one.told !== (one.told = JSON.stringify(said)))
        say(said);
}

// --- every other place ---------------------------------------------------------------------
export const drives = Gio.VolumeMonitor.get();
const own = {};
for (const [key, which] of Object.entries({ documents: "DOCUMENTS", downloads: "DOWNLOAD", videos: "VIDEOS", pictures: "PICTURES", music: "MUSIC", desktop: "DESKTOP" })) {
    const folder = GLib.get_user_special_dir(GLib.UserDirectory[`DIRECTORY_${which}`]);
    // One that was thrown away points at the home folder.
    if (folder && folder !== HOME)
        own[key] = folder;
}
export const idOf = thing => thing.get_uuid?.() || thing.get_identifier?.("unix-device") || thing.get_root?.().get_uri() || thing.get_name();

// What a drive was formatted as. Only the system's own program for drives knows that.
async function formatOf(volume) {
    const name = GLib.path_get_basename(volume.get_identifier("unix-device") ?? "").replace(/[^A-Za-z0-9]/g, sign => `_${sign.charCodeAt(0).toString(16).padStart(2, "0")}`);
    try {
        return (await later(Gio.DBus.system, "call", "org.freedesktop.UDisks2", `/org/freedesktop/UDisks2/block_devices/${name}`, "org.freedesktop.DBus.Properties", "Get",
            new GLib.Variant("(ss)", ["org.freedesktop.UDisks2.Block", "IdType"]), null, Gio.DBusCallFlags.NONE, 2000, null)).recursiveUnpack()[0];
    } catch {
        return "";                      // a phone, or a place on the network
    }
}
// How much room is on it, and whether a camera wrote on it.
async function roomOn(folder) {
    const root = fileOf(folder), room = { size: 0, free: 0, card: "" };
    try {
        const info = await later(root, "query_filesystem_info_async", "filesystem::size,filesystem::free,filesystem::readonly", GLib.PRIORITY_DEFAULT, null);
        room.size = info.get_attribute_uint64("filesystem::size");
        room.free = info.get_attribute_uint64("filesystem::free");
        room.locked = info.get_attribute_boolean("filesystem::readonly");
        const folders = [];
        for await (const some of children(root, "standard::name,standard::type", null)) {
            folders.push(...some.filter(each => each.get_file_type() === Gio.FileType.DIRECTORY).map(each => each.get_name()));
            if (folders.length > 400)
                break;
        }
        room.card = plan.cardIn(folders);
    } catch {
        // A phone that is locked doesn't say much.
    }
    return room;
}
// The program that keeps the Trash looks for one on every drive first, so it can take as long
// as they do. Once it has said how much is in there, it can also tell what changes.
// The watch is exported so that it is kept. Something that no function uses is cleared away after
// a while, and then nobody would hear about the Trash any more.
export let binWatch = null;
async function inBin() {
    const bin = fileOf(BIN), count = () => later(bin, "query_info_async", "trash::item-count", Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, null);
    try {
        let info = await count();
        if (!binWatch) {
            binWatch = bin.monitor_directory(Gio.FileMonitorFlags.NONE, null);
            binWatch.connect("changed", placesSoon);
            info = await count();
        }
        return info.get_attribute_uint32("trash::item-count");
    } catch {
        return -1;                      // this computer has no Trash
    }
}
// What each of them said last, and who hasn't answered yet. If somebody wants to know it
// again in the meantime, it is asked once more after that.
const answers = new Map(), waiting = new Map();
function ask(who, question) {
    const now = waiting.get(who), one = now ?? {};
    one.again = true;
    one.answer ??= (async () => {
        while (one.again) {
            one.again = false;
            answers.set(who, await question());
        }
        waiting.delete(who);
    })();
    waiting.set(who, one);
    return one.answer;
}

function plugged() {
    const out = [];
    for (const mount of drives.get_mounts()) {
        const folder = mount.get_root().get_path(), volume = mount.get_volume();
        // Not the folder through which apps in a sandbox get their files.
        if (folder && !mount.is_shadowed() && folder !== `${GLib.get_user_runtime_dir()}/doc` && !out.some(one => one.folder === folder))
            out.push({ id: idOf(volume ?? mount), folder, name: mount.get_name(), size: 0, free: 0, card: "", lets: mount.can_eject() || mount.can_unmount() });
    }
    return out;
}
// The system opens a drive that comes from a Mac by itself, as a folder that can only
// be read, and that one is in the list already. What is left here is the bare drive, or
// macOS on the disk inside a Mac, and nobody should open those.
async function closed() {
    const out = [];
    for (const volume of drives.get_volumes())
        if (!volume.get_mount() && volume.can_mount() && await formatOf(volume) !== "apfs")
            out.push({ id: idOf(volume), folder: "", name: volume.get_name(), size: 0, free: 0, card: "", lets: false });
    return out;
}
let asked = 0;
let known = [];                         // the drives, as the window knows them
export const told = id => known.find(drive => drive.id === id) ?? { id, name: "", card: "" };
export async function tellPlaces() {
    const mine = ++asked, all = [...plugged(), ...await closed()];
    const tellAll = () => {
        if (mine !== asked)
            return;
        known = all.map(one => ({ ...one, ...one.folder && answers.get(one.id) })).map(one => ({ ...one, name: plan.driveName(one.name, one.card) }));
        const there = Object.entries(own).filter(([, folder]) => GLib.file_test(folder, GLib.FileTest.IS_DIR));
        say({ places: { home: HOME, own: Object.fromEntries(there), drives: known, bin: answers.get(BIN) ?? 0 } });
    };
    // One that is asleep doesn't hold up the others: they are told now, and it once it answers.
    const each = [[BIN, inBin], ...all.filter(one => one.folder).map(one => [one.id, () => roomOn(one.folder)])];
    if (await within(Promise.all(each.map(one => ask(...one))), 300) === undefined)
        each.forEach(([who]) => waiting.get(who)?.answer.then(tellAll));
    tellAll();
}
let telling = 0;
function placesSoon() {
    if (!telling)
        telling = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
            telling = 0;
            tellPlaces().catch(complain);
            return GLib.SOURCE_REMOVE;
        });
}
for (const what of ["mount-added", "mount-removed", "mount-changed", "volume-added", "volume-removed", "volume-changed"])
    drives.connect(what, placesSoon);
// Many projects live on a drive that isn't always there. Once it is plugged in, what
// was gone comes back by itself.
drives.connect("mount-added", () => {
    for (const [path, one] of seen)
        if (one.wrong)
            begin(path, one).catch(complain);
    for (const [path, one] of insides) {
        for (const watch of one.watches.values())
            watch.cancel();
        one.watches.clear();
        count(path, one).catch(complain);
    }
});
// The program that keeps the Trash doesn't notice one that is made later, on a
// computer where nobody threw anything away yet.
for (const part of ["files", "info"])
    GLib.mkdir_with_parents(`${GLib.get_user_data_dir()}/Trash/${part}`, 0o700);
export const volumeOf = id => drives.get_volumes().find(volume => idOf(volume) === id);
export const mountOf = id => drives.get_mounts().find(mount => idOf(mount.get_volume() ?? mount) === id);

// --- looking for a name ------------------------------------------------------------------------
let finding = null;
export function find(text, path, hidden) {
    finding?.cancel();
    finding = null;
    const words = plan.plainKey(text).split(/\s+/).filter(word => word !== "");
    if (words.length > 0)
        search(words, text, path, hidden, finding = new Gio.Cancellable()).catch(error => !isStopped(error) && complain(error));
}
async function search(words, text, path, hidden, stop) {
    const line = [fileOf(path)], most = 500;
    let found = [], sum = 0, told = GLib.get_monotonic_time();
    const tellFound = done => {
        if (found.length > 0 || done)
            say({ found: text, in: path, files: found, done });
        found = [];
        told = GLib.get_monotonic_time();
    };
    // What lies close by comes first.
    while (line.length > 0 && sum < most) {
        const folder = line.shift();
        try {
            for await (const some of children(folder, LOOK, stop, Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS)) {
                for (const info of some) {
                    if (!hidden && (info.get_is_hidden() || info.get_is_backup()) || PART.test(info.get_name()))
                        continue;
                    const file = folder.get_child(info.get_name());
                    if (info.get_file_type() === Gio.FileType.DIRECTORY)
                        line.push(file);
                    const name = plan.plainKey(info.get_display_name());
                    if (sum < most && words.every(word => name.includes(word))) {
                        sum++;
                        found.push(entry(file, info));
                    }
                }
                if (GLib.get_monotonic_time() - told > 200000)
                    tellFound(false);
            }
        } catch (error) {
            if (isStopped(error))
                throw error;
            // A folder that is closed for us holds nothing for us either.
        }
    }
    // What is only in Miracle Drive, and there it is known already.
    const far = await Cloud.search(words, path, plan.isInside).catch(() => []);
    for (const one of far.map(awayEntry)) {
        const name = plan.plainKey(one.name), isHidden = `${one.path.slice(path.length)}/`.includes("/.");
        if (sum < most && words.every(word => name.includes(word)) && (hidden || !isHidden && !one.hidden)) {
            sum++;
            found.push(one);
        }
    }
    if (!stop.is_cancelled())
        tellFound(true);
}
