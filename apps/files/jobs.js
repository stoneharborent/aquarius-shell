// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// jobs.js: copying, moving, the Trash, and going back
// =============================================================================
// A part of worker.js, and the part that can lose somebody's footage. So:
//
//   - A copy is made under a hidden name and only gets its real one when it is
//     whole. Whatever has a real name is complete.
//   - Nothing is ever written over. "Replace" puts the old one in the Trash, and only
//     once the new one is there.
//   - Moving to another drive is copying first. What was there before goes away at
//     the very end, once the drive has everything, and only if all of it arrived and
//     nobody wrote in it since.
//   - Everything that was done is written down in steps, so it can be undone.
//
// One big job runs at a time, because two of them only make a drive slower.
// tests/files-worker-tests.mjs does all of this for real, with real folders.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { complain, later, say, wait, within } from "../talk.js";
import { BIN, LOOK, children, entry, fileOf, isGone, isStopped, kindOf, knock, pathOf, plan } from "./folders.js";
import * as Unfinished from "./unfinished.js";

const { FileCopyFlags: How, FileType: Type, IOErrorEnum: Wrong } = Gio;
const LINKS = Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, NORMAL = GLib.PRIORITY_DEFAULT;
const WISH = "standard::name,standard::type,standard::size,standard::is-symlink,time::modified,time::modified-usec";
const is = (error, ...kinds) => kinds.some(kind => error.matches?.(Wrong, kind));
const isFolder = info => info.get_file_type() === Type.DIRECTORY;
// Another one means that somebody wrote in it.
const stamp = info => info ? [info.get_size(), info.get_attribute_uint64("time::modified"), info.get_attribute_uint32("time::modified-usec")].join() : "gone";
async function infoOf(file, wish = WISH) {
    try {
        return await later(file, "query_info_async", wish, LINKS, NORMAL, null);
    } catch (error) {
        if (isGone(error))
            return null;
        throw error;
    }
}

// --- a job, and what the window hears of it ---------------------------------------------
const jobs = new Map();
let count = 0;

class Stopped extends Error {}
class Over extends Error {}             // it makes no sense to go on

// What the window needs to say "9 clips" or "“Dawn”". For the word a look at some of
// them is enough.
async function look(path) {
    const name = GLib.path_get_basename(path), folder = path.startsWith("/") && (await knock(fileOf(path)))?.get_file_type() === Type.DIRECTORY;
    return { name, folder, kind: folder ? "folder" : kindOf(name, Gio.content_type_guess(name, null)[0]) };
}
async function called(files) {
    const some = await Promise.all(files.slice(0, 200).map(look));
    return { number: files.length, word: plan.wordFor(some), first: some.length > 0 ? plan.shortName(some[0]) : "" };
}

function begin(kind, files, to = "") {
    const job = { id: ++count, kind, to, files, state: "waiting", all: 0, done: 0, number: files.length, word: "files", first: "", at: 0,
        name: files.length > 0 ? GLib.path_get_basename(files[0]) : "", began: 0, told: 0,
        stop: new Gio.Cancellable(), wrong: [], steps: [], rule: {}, leaving: [], gone: new Set(), drives: [], half: new Set() };
    jobs.set(job.id, job);
    return job;
}
function tell(job, state) {
    const now = GLib.get_monotonic_time();
    // Ten times a second is as much as anybody can see.
    if (job.quiet || !state && now - job.told < 100000)
        return;
    job.told = now;
    job.state = state ?? job.state;
    const { id, kind, to, all, done, number, skipped, word, first, at, name, wrong, made, need, pulled } = job;
    say({ job: { id, kind, state: job.state, to, all, done, number, skipped, word, first, at, name, wrong, made, need, pulled, seconds: job.began ? (now - job.began) / 1e6 : 0 } });
}
export const busy = () => jobs.size > 0;
// Whether one of them has something to do in this folder, or below it.
export const uses = folder => [...jobs.values()].some(job => [job.to, ...job.files].some(path => plan.isInside(path, folder)));

// Somebody pulled a drive out. The folder where it was can still be there, and then the
// rest would go to the computer's own drive without a word.
async function diskNow(path) {
    try {
        return (await later(fileOf(path), "query_info_async", "id::filesystem", Gio.FileQueryInfoFlags.NONE, NORMAL, null)).get_attribute_string("id::filesystem");
    } catch {
        return "";
    }
}
async function stillThere(job) {
    const now = await Promise.all(job.drives.map(drive => diskNow(drive.path))), gone = job.drives.find((drive, at) => now[at] !== drive.disk);
    if (!gone)
        return;
    job.pulled = { name: gone.name, to: gone.path === job.to };
    throw new Over("unplugged");
}

const REASONS = new Map([[Wrong.NOT_FOUND, "gone"], [Wrong.PERMISSION_DENIED, "closed"], [Wrong.READ_ONLY, "locked"], [Wrong.NOT_SUPPORTED, "cannot"]]);
async function fail(job, file, error) {
    if (error instanceof Over || error instanceof Stopped)
        throw error;
    if (isStopped(error))
        throw new Stopped();
    if (is(error, Wrong.NO_SPACE))
        throw new Over("full");
    await stillThere(job);
    job.wrong.push({ path: pathOf(file), why: [...REASONS].find(([kind]) => is(error, kind))?.[1] ?? error.message });
}
// Runs one. Big ones wait for each other.
let line = Promise.resolve();
async function carry(job, big, work) {
    const before = big ? line : null;
    let free = () => {};
    if (big)
        line = new Promise(done => free = done);
    // A drive that is asleep says later what these are.
    await within(called(job.files).then(words => Object.assign(job, words)), 500);
    tell(job, "waiting");
    await before;
    let end = "done";
    const awake = big ? await stayAwake() : 0;
    try {
        if (job.stop.is_cancelled())
            throw new Stopped();
        job.began = GLib.get_monotonic_time();
        tell(job, "busy");
        await work();
    } catch (error) {
        if (error instanceof Stopped || isStopped(error)) {
            end = "stopped";
        } else {
            if (!(error instanceof Over))
                complain(error);
            job.wrong.push({ path: job.to || job.files[0] || "", why: error.message });
        }
    }
    jobs.delete(job.id);
    if (!job.pulled?.to)
        [...job.half].filter(path => !inUse(path)).forEach(Unfinished.unmark);
    job.made ??= job.steps.filter(step => step[0] !== "binned").map(step => step[0] === "moved" ? step[2] : step[1]);
    remember(job);
    tell(job, end);
    sleepAgain(awake);
    free();
}
export function stop(id) {
    const job = jobs.get(id);
    if (!job)
        return;
    job.stop.cancel();
    job.answer?.({ how: "stop" });
    if (job.state === "waiting") {
        tell(job, "stopped");
        job.quiet = true;
    }
}
export const stopAll = () => [...jobs.keys()].forEach(stop);

// The computer doesn't fall asleep in the middle of a camera card.
const session = ["org.gnome.SessionManager", "/org/gnome/SessionManager", "org.gnome.SessionManager"];
async function stayAwake() {
    try {
        const answer = await later(Gio.DBus.session, "call", ...session, "Inhibit", new GLib.Variant("(susu)", ["miracleos-files", 0, "Files is copying", 4]), null, Gio.DBusCallFlags.NO_AUTO_START, 1000, null);
        return answer.deepUnpack()[0];
    } catch {
        return 0;
    }
}
function sleepAgain(awake) {
    if (awake)
        Gio.DBus.session.call(...session, "Uninhibit", new GLib.Variant("(u)", [awake]), null, Gio.DBusCallFlags.NONE, 1000, null, null);
}

// Something has that name already. `rule` keeps an answer that is meant for all. One that
// was given for files that look the same doesn't count for one that looks different: a
// camera that began at 0001 again has new clips with old names.
async function ask(job, target, there, info) {
    const about = one => ({ folder: isFolder(one), size: one.get_size(), changed: one.get_modification_date_time()?.to_unix() ?? 0 });
    const old = about(there), fresh = about(info), both = old.folder && fresh.folder;
    // Cards count the time in steps of two seconds.
    const alike = !old.folder && !fresh.folder && old.size === fresh.size && Math.abs(old.changed - fresh.changed) <= 2;
    const rule = both ? job.rule.folders : (alike && job.rule.alike) || job.rule.files;
    if (rule)
        return rule;
    const { how, all } = await new Promise(done => {
        job.answer = done;
        say({ ask: { id: job.id, kind: job.kind, name: target.get_basename(), path: pathOf(target), folders: both, alike, old, fresh, many: job.number > 1 || job.deep } });
        tell(job, "asking");
    });
    job.answer = null;
    if (how === "stop")
        throw new Stopped();
    if (all)
        job.rule[both ? "folders" : alike ? "alike" : "files"] = how;
    tell(job, "busy");
    return how;
}
export const answer = (id, how, all) => jobs.get(id)?.answer?.({ how, all });

// --- hidden names while it isn't whole ----------------------------------------------------
const hidden = (folder, end) => folder.get_child(`.miracle-${GLib.uuid_string_random().slice(0, 8)}.${end}`);
const inUse = path => [...jobs.values()].some(job => job.half.has(path));
function note(job, folder) {
    job.half.add(folder.get_path());
    Unfinished.mark(folder.get_path());
}
export const tidy = () => Unfinished.tidy(settle, inUse);

// --- names ---------------------------------------------------------------------------------
const free = (folder, name, inside, twin) => plan.freeName(name, inside, wish => folder.get_child(wish).query_exists(null), twin);

// Gives something its name, on the same drive. Never over something else: if there
// is one with that name in the meantime, both stay. Gives back where it is now.
async function settle(file, folder, name, inside) {
    for (let wish = name; ; wish = free(folder, name, inside)) {
        const target = folder.get_child(wish);
        try {
            await later(file, "move_async", target, How.NOFOLLOW_SYMLINKS | How.NO_FALLBACK_FOR_MOVE, NORMAL, null, null);
            return target;
        } catch (error) {
            if (!is(error, Wrong.EXISTS, Wrong.WOULD_MERGE))
                throw error;
        }
    }
}
const isElsewhere = error => is(error, Wrong.NOT_SUPPORTED, Wrong.WOULD_RECURSE);

// --- copying ---------------------------------------------------------------------------------
// Its name on the other side.
const nameFor = (info, target) => target.strict ? plan.nameOnDrive(info.get_name()) : info.get_name();

// Everything is asked before the first byte moves, so nobody has to stay with a
// big card. Gives { how }: "" if the name is free, "twin" for a copy beside itself,
// "both", "replace", "skip", or "into" for two folders that become one. Then `inside` has the same for all that
// lies in them, by name. Folders in those become one too: only files are asked about.
async function foresee(job, from, info, folder, target, inside) {
    const old = folder.get_child(nameFor(info, target)), there = await infoOf(old);
    if (!there || from.equal(old))
        return { how: there ? "twin" : "" };
    const both = isFolder(there) && isFolder(info), how = both && inside ? "replace" : await ask(job, old, there, info);
    if (how !== "replace" || !both)
        return { how, there };
    const all = new Map();
    job.deep = true;
    try {
        for await (const some of children(from, WISH, job.stop, LINKS))
            for (const one of some)
                all.set(one.get_name(), await foresee(job, from.get_child(one.get_name()), one, old, target, true));
    } catch (error) {
        if (error instanceof Stopped || isStopped(error))
            throw error;                // the rest is told when it is copied
    }
    return { how: "into", inside: all };
}
// How much it is all together, so the window can say how far it is.
async function weigh(job, file, info, target, answer) {
    if (answer?.how === "skip")
        return;
    if (!isFolder(info)) {
        job.all += info.get_size();
        if (target.small && info.get_size() >= 4294967295)
            job.wrong.push({ path: pathOf(file), why: "large" });
        return;
    }
    try {
        for await (const some of children(file, WISH, job.stop, LINKS))
            for (const one of some)
                await weigh(job, file.get_child(one.get_name()), one, target, answer?.inside?.get(one.get_name()));
    } catch (error) {
        if (isStopped(error))
            throw error;                // the rest is told when it is copied
    }
}
async function weight(job, file, info) {
    const scale = { stop: job.stop, all: 0 };
    if (job.all > 0)
        await weigh(scale, file, info, {});
    return scale.all;
}

async function copyFile(job, from, info, folder, name, makeRoom) {
    const part = hidden(folder, "part"), before = job.done, was = job.moving ? stamp(await infoOf(from)) : "";
    note(job, folder);
    // GLib can tell how far it is, but not safely to a helper like this one.
    const watch = GLib.timeout_add(NORMAL, 200, () => {
        later(part, "query_info_async", "standard::size", LINKS, NORMAL, null).then(now => {
            if (job.done >= before && job.name === from.get_basename())
                job.done = Math.max(job.done, before + Math.min(now.get_size(), info.get_size()));
            tell(job);
        }).catch(() => {});
        return GLib.SOURCE_CONTINUE;
    });
    try {
        await later(from, "copy_async", part, How.NOFOLLOW_SYMLINKS | (job.plain ? How.TARGET_DEFAULT_PERMS : 0), NORMAL, job.stop, null);
        const now = await infoOf(part), after = await infoOf(from);
        if (!info.get_is_symlink() && now?.get_size() !== after?.get_size())
            throw new Error("changed");
        await makeRoom?.();
        const at = await settle(part, folder, name, false);
        if (job.moving)
            job.leaving.push({ file: from, at, was });
        job.done = before + info.get_size();
        tell(job);
        return at;
    } catch (error) {
        job.done = before;
        await later(part, "delete_async", NORMAL, null).catch(() => {});    // it may never have got that far
        throw error;
    } finally {
        GLib.source_remove(watch);
    }
}

// Copies or moves one thing into a folder, and says whether all of it arrived.
// `answer` comes from foresee(). What lies in a new folder has none, and isn't
// written down either: going back takes the whole folder.
async function put(job, from, info, folder, target, answer) {
    if (job.stop.is_cancelled())
        throw new Stopped();
    await stillThere(job);
    const old = folder.get_child(nameFor(info, target)), name = old.get_basename(), how = answer?.how;
    job.name = from.get_basename();
    tell(job);
    if (how === "skip")
        return false;
    if (![Type.DIRECTORY, Type.REGULAR, Type.SYMBOLIC_LINK].includes(info.get_file_type())) {
        job.wrong.push({ path: pathOf(from), why: "cannot" });
        return false;
    }
    let aside = null;
    const makeRoom = async () => aside = await away(job, old, folder);
    try {
        // A file that is copied, or comes from another drive, arrives first. Then the old one
        // is still there when somebody stops it in the middle.
        const first = how === "replace" && !isFolder(info) && !(job.moving && await diskOf(from) === target.disk);
        if (how === "replace" && !first)
            await makeRoom();
        const own = how === "both" || how === "twin" ? free(folder, name, isFolder(info), how === "twin" ? job.twin : "") : name;
        const whole = await bringOver(job, from, info, folder, own, target, answer, first ? makeRoom : null);
        if (aside && whole)
            await erase(job, aside, answer.there);
        else if (aside)
            await settle(aside, folder, name, isFolder(answer.there));
        return whole;
    } catch (error) {
        if (aside)
            await settle(aside, folder, name, isFolder(answer.there));
        throw error;
    }
}
async function bringOver(job, from, info, folder, name, target, answer, makeRoom = null) {
    const inside = isFolder(info), into = answer?.how === "into";
    if (job.moving && !into && !makeRoom) {
        try {
            const at = await settle(from, folder, name, inside);
            job.steps.push(["moved", pathOf(from), pathOf(at)]);
            job.done += await weight(job, at, info);
            return true;
        } catch (error) {
            if (!isElsewhere(error))
                throw error;
        }
    }
    if (!inside) {
        const at = await copyFile(job, from, info, folder, name, makeRoom);
        if (answer)
            job.steps.push(["made", pathOf(at), pathOf(from)]);
        return true;
    }

    const at = folder.get_child(name);
    if (!into) {
        await later(at, "make_directory_async", NORMAL, null);
        if (answer)
            job.steps.push(["made", pathOf(at), pathOf(from)]);
    }
    let whole = true;
    try {
        for await (const some of children(from, WISH, job.stop, LINKS)) {
            for (const one of some) {
                const file = from.get_child(one.get_name());
                try {
                    whole = await put(job, file, one, at, target, into ? answer.inside.get(one.get_name()) ?? { how: "" } : null) && whole;
                } catch (error) {
                    await fail(job, file, error);
                    whole = false;
                }
            }
        }
    } catch (error) {
        await fail(job, from, error);
        whole = false;
    }
    if (!into) {
        // The day it was filmed, not the day it was copied.
        const day = new Gio.FileInfo();
        day.set_attribute_uint64("time::modified", info.get_attribute_uint64("time::modified"));
        await later(at, "set_attributes_async", day, LINKS, NORMAL, null).catch(() => {});
    }
    if (job.moving && whole)
        job.leaving.push({ file: from, at });
    return whole;
}

// What the other side can take.
async function about(folder) {
    const info = await later(folder, "query_filesystem_info_async", "filesystem::free,filesystem::type", NORMAL, null).catch(() => null);
    const kind = info?.get_attribute_as_string("filesystem::type") ?? "";
    return { free: info?.has_attribute("filesystem::free") ? info.get_attribute_uint64("filesystem::free") : -1, disk: await diskOf(folder),
        small: /^(msdos|vfat)/.test(kind), strict: /^(msdos|vfat|exfat|ntfs|fuseblk|smb|cifs)/.test(kind) };
}
async function driveOf(path) {
    const file = fileOf(path), mount = await later(file, "find_enclosing_mount_async", NORMAL, null).catch(() => null);
    return { path, disk: await diskNow(path), name: mount?.get_name() || file.get_basename() };
}
const diskOf = async file => (await infoOf(file, "id::filesystem"))?.get_attribute_string("id::filesystem") ?? "";

// `twin` is what a copy beside the first one is called, see freeName().
export async function transfer(kind, wished, to, twin = "") {
    // To move something to where it already is does nothing.
    const paths = kind === "move" ? wished.filter(path => plan.parentOf(path) !== to) : wished;
    if (paths.length === 0)
        return;
    const job = begin(kind, paths, to), folder = fileOf(to), from = GLib.path_get_dirname(paths[0]);
    Object.assign(job, { moving: kind === "move", twin });
    await carry(job, true, async () => {
        const target = await about(folder);
        let sources = [];
        job.drives = [await driveOf(to), await driveOf(from)].filter(drive => drive.disk !== "");
        let far = false;
        for (const path of paths) {
            const file = fileOf(path), info = await infoOf(file);
            // A folder in itself would never end.
            if (!info || isFolder(info) && plan.isInside(to, path)) {
                job.wrong.push({ path, why: info ? "inside" : "gone" });
                continue;
            }
            sources.push([file, info, await foresee(job, file, info, folder, target, false)]);
            far ||= await diskOf(file) !== target.disk;
        }
        // What is left out isn't counted as copied.
        const wanted = sources.filter(source => source[2].how !== "skip");
        if (wanted.length < sources.length) {
            Object.assign(job, await called(wanted.map(([file]) => pathOf(file))), { skipped: sources.length - wanted.length });
            sources = wanted;
        }
        if (sources.length === 0)
            return;
        // On the same drive moving takes no time at all.
        if (kind === "copy" || far) {
            tell(job, "counting");
            for (const [file, info, answer] of sources)
                await weigh(job, file, info, target, answer);
            if (job.wrong.some(one => one.why === "large"))
                return;
            if (far && target.free >= 0 && job.all > target.free) {
                job.need = job.all - target.free;
                throw new Over("full");
            }
            job.plain = far && (await about(sources[0][0].get_parent())).strict;
            job.began = GLib.get_monotonic_time();
        }
        tell(job, "busy");
        for (const [file, info, answer] of sources) {
            job.at++;
            try {
                await put(job, file, info, folder, target, answer);
            } catch (error) {
                await fail(job, file, error);
            }
        }
        if (far)
            await finish(job, to);
        await letGo(job);
    });
}
// Let go with the mouse: on the same drive that moves it, on another one it copies.
export async function drop(paths, to) {
    const disk = await diskOf(fileOf(to)), there = await Promise.all(paths.map(path => diskOf(fileOf(path))));
    await transfer(there.every(one => one === disk) ? "move" : "copy", paths, to);
}
// Until here a part of it may only be in the memory of the computer. "Done" has to
// mean that somebody can unplug the drive.
async function finish(job, path) {
    tell(job, "ending");
    await later(Gio.Subprocess.new(["sync", "-f", path], Gio.SubprocessFlags.STDERR_SILENCE), "wait_check_async", job.stop);
}
// What was moved to another drive, or a folder that is empty now.
async function letGo(job) {
    for (const { file, was } of job.leaving) {
        const path = pathOf(file);
        try {
            // Somebody can save a script again while the rest is still on its way.
            const now = was && await infoOf(file);
            if (now && stamp(now) !== was) {
                job.wrong.push({ path, why: "newer" });
                continue;
            }
            await later(file, "delete_async", NORMAL, null);
            job.gone.add(path);
        } catch (error) {
            if (!is(error, Wrong.NOT_EMPTY))
                await fail(job, file, error);
            else if (!job.wrong.some(one => plan.isInside(one.path, path)))
                job.wrong.push({ path, why: "filled" });
        }
    }
    // Going back brings it to the old drive then, and not to the Trash. If a part of a folder
    // had to stay, the rest of it comes back in pieces.
    job.steps = job.steps.flatMap(([what, at, from]) => {
        if (what !== "made" || !from)
            return [[what, at, from]];
        if (job.gone.has(from))
            return [["moved", from, at]];
        const pieces = [];
        for (const one of job.leaving.map(each => ({ path: pathOf(each.file), at: pathOf(each.at) })).reverse())
            if (job.gone.has(one.path) && plan.isInside(one.path, from) && !pieces.some(piece => plan.isInside(one.path, piece[1])))
                pieces.push(["moved", one.path, one.at]);
        return [[what, at, from], ...pieces];
    });
}

// --- the Trash ------------------------------------------------------------------------------------
const which = async file => (await infoOf(file, "id::file"))?.get_attribute_string("id::file") ?? "";
async function bin(job, file) {
    // In the Trash it gets another name, but it stays the same file.
    const path = pathOf(file), id = await which(file);
    await later(file, "trash_async", NORMAL, null);
    job.steps.push(["binned", path, id]);
}
// Some drives have no Trash. Then the window asks what has to happen with these.
async function binOr(cannot, job, file) {
    try {
        await bin(job, file);
    } catch (error) {
        if (!is(error, Wrong.NOT_SUPPORTED))
            throw error;
        cannot.push(pathOf(file));
    }
}
async function askAbout(cannot) {
    if (cannot.length > 0)
        say({ cannot, ...await called(cannot) });
}
// The one that has to make room. Null if it is in the Trash.
async function away(job, old, folder) {
    try {
        await bin(job, old);
        return null;
    } catch (error) {
        if (isGone(error))
            return null;
        if (!is(error, Wrong.NOT_SUPPORTED))
            throw error;
    }
    const aside = hidden(folder, `old.${old.get_basename()}`);
    note(job, folder);
    return settle(old, folder, aside.get_basename(), false);
}
export function trash(paths) {
    const job = begin("trash", paths), cannot = [];
    return carry(job, false, async () => {
        for (const file of paths.map(fileOf)) {
            job.at++;
            try {
                await binOr(cannot, job, file);
            } catch (error) {
                await fail(job, file, error);
            }
            tell(job);
        }
        if (cannot.length > 0)
            Object.assign(job, await called(job.steps.map(step => step[1])));
        await askAbout(cannot);
    });
}
async function erase(job, file, info) {
    if (isFolder(info) && file.get_uri_scheme() !== "trash")
        for await (const some of children(file, WISH, null, LINKS))
            for (const one of some)
                await erase(job, file.get_child(one.get_name()), one);
    if (job.stop.is_cancelled())
        throw new Stopped();
    await later(file, "delete_async", NORMAL, null);
}
// Gone for good. The window has asked.
export function remove(paths) {
    const job = begin("delete", paths);
    return carry(job, false, async () => {
        for (const file of paths.map(fileOf)) {
            job.at++;
            job.name = file.get_basename();
            tell(job);
            try {
                const info = await infoOf(file);
                if (info)
                    await erase(job, file, info);
            } catch (error) {
                await fail(job, file, error);
            }
        }
    });
}
async function trashed() {
    const out = [];
    for await (const some of children(fileOf(BIN), LOOK, null))
        out.push(...some.map(info => entry(fileOf(BIN).get_child(info.get_name()), info)));
    return out;
}
export async function empty() {
    await remove((await trashed()).map(one => one.path));
    // What was thrown away can't come back any more.
    past = past.filter(one => !one.steps.some(step => step[0] === "binned"));
    ahead = ahead.filter(one => !one.steps.some(step => step[0] === "binned"));
    tellPast();
}
// The one that was thrown away from there. The Trash needs a moment to notice it.
async function found(path, id) {
    for (let n = 0; n < 30; n++) {
        for (const one of (await trashed()).filter(one => one.from === path))
            if (one.real && await which(fileOf(one.real)) === id)
                return one;
        await wait(100);
    }
    return null;
}
async function restore(job, one) {
    const folder = GLib.path_get_dirname(one.from);
    await knock(fileOf(folder));
    GLib.mkdir_with_parents(folder, 0o755);
    const at = await settle(fileOf(one.path), fileOf(folder), GLib.path_get_basename(one.from), one.folder);
    job.steps.push(["made", pathOf(at)]);
}
export function bring(paths) {
    const job = begin("restore", paths);
    return carry(job, false, async () => {
        for (const one of (await trashed()).filter(one => paths.includes(one.path))) {
            job.at++;
            try {
                await restore(job, one);
            } catch (error) {
                await fail(job, fileOf(one.path), error);
            }
        }
    });
}

// --- names and new folders ------------------------------------------------------------------------------
export function make(name, path, tag) {
    const job = begin("make", [], path), folder = fileOf(path);
    return carry(job, false, async () => {
        await knock(folder);
        const at = folder.get_child(free(folder, name, true));
        await later(at, "make_directory_async", NORMAL, null);
        job.steps.push(["made", pathOf(at)]);
        say({ made: pathOf(at), tag });
    });
}
// The folders of a project that begins. What is there already stays as it is.
export function makeAll(path, names, tag) {
    const job = begin("make", []);
    return carry(job, false, async () => {
        for (const one of [path, ...names.map(name => `${path}/${name}`)])
            await later(fileOf(one), "make_directory_async", NORMAL, null).catch(error => {
                if (!is(error, Wrong.EXISTS) && GLib.mkdir_with_parents(one, 0o755) !== 0)
                    throw error;
            });
        say({ made: path, tag });
    });
}
export function rename(path, name, tag) {
    const file = fileOf(path), folder = file.get_parent(), target = folder.get_child(name), job = begin("rename", [path]);
    return carry(job, false, async () => {
        const there = await which(target);
        if (there && there !== await which(file)) {
            say({ taken: name, tag });
            return;
        }
        // "tower" and "Tower" are the same file on some drives.
        const at = there && !file.equal(target) ? await settle(await settle(file, folder, hidden(folder, `old.${name}`).get_basename(), false), folder, name, false)
            : await settle(file, folder, name, false);
        job.steps.push(["moved", path, pathOf(at)]);
        say({ renamed: [path, pathOf(at)], tag });
    });
}

// --- one file for many -------------------------------------------------------------------------------------
let Autoar = null;
try {
    ({ default: Autoar } = await import("gi://GnomeAutoar?version=0.1"));
} catch {
    // Then nothing is packed here, and the window doesn't offer it.
}
export const packs = Autoar !== null;
export function pack(paths, path, name) {
    const job = begin("zip", paths, path), folder = fileOf(path);
    return carry(job, true, async () => {
        tell(job, "counting");
        for (const file of paths.map(fileOf))
            await weigh(job, file, await infoOf(file), {});
        tell(job, "busy");
        const part = hidden(folder, "part"), tool = Autoar.Compressor.new(paths.map(fileOf), part, Autoar.Format.ZIP, Autoar.Filter.NONE, false);
        note(job, folder);
        tool.set_output_is_dest(true);
        tool.connect("progress", (_tool, size) => {
            job.done = Number(size);
            tell(job);
        });
        try {
            await new Promise((done, failed) => {
                tool.connect("completed", () => done());
                tool.connect("cancelled", () => failed(new Stopped()));
                tool.connect("error", (_tool, error) => failed(error));
                tool.start_async(job.stop);
            });
        } catch (error) {
            await later(part, "delete_async", NORMAL, null).catch(() => {});
            throw error;
        }
        job.steps.push(["made", pathOf(await settle(part, folder, `${name}.zip`, false))]);
    });
}

// --- going back -----------------------------------------------------------------------------------------------
let past = [];
let ahead = [];
function remember(job) {
    if (job.steps.length === 0)
        return;
    const one = { kind: job.of ?? job.kind, number: job.number || 1, steps: job.steps };
    if (job.kind === "undo") {
        ahead.push(one);
    } else {
        past = [...past, one].slice(-40);
        if (job.kind !== "redo")
            ahead = [];
    }
    tellPast();
}
function tellPast() {
    const last = list => list.length > 0 ? { kind: list.at(-1).kind, number: list.at(-1).number } : null;
    say({ past: { undo: last(past), redo: last(ahead) } });
}
export async function goBack(way) {
    const from = way === "undo" ? past : ahead;
    if (from.length === 0 || busy())
        return;
    const one = from.pop(), todo = plan.opposite(one.steps), job = begin(way, todo.map(step => step[1])), cannot = [];
    Object.assign(job, { of: one.kind, number: one.number });
    await carry(job, false, async () => {
        for (const [what, path, more] of todo) {
            const file = fileOf(path);
            try {
                if (what === "bin") {
                    await binOr(cannot, job, file);
                } else if (what === "move") {
                    await back(job, file, fileOf(more));
                } else {
                    const one = await found(path, more);
                    if (one)
                        await restore(job, one);
                    else
                        job.wrong.push({ path, why: "gone" });
                }
            } catch (error) {
                await fail(job, file, error);
            }
        }
        await askAbout(cannot);
    });
    tellPast();
}
async function back(job, file, target) {
    const folder = target.get_parent(), info = await infoOf(file);
    if (!info) {
        job.wrong.push({ path: pathOf(file), why: "gone" });
        return;
    }
    await knock(folder);
    GLib.mkdir_with_parents(folder.get_path(), 0o755);
    try {
        job.steps.push(["moved", pathOf(file), pathOf(await settle(file, folder, target.get_basename(), isFolder(info)))]);
    } catch (error) {
        if (!isElsewhere(error))
            throw error;
        // It came from another drive, and goes back there the same careful way.
        job.moving = true;
        const whole = await bringOver(job, file, info, folder, free(folder, target.get_basename(), isFolder(info)), {}, { how: "" });
        await finish(job, folder.get_path());
        if (whole)
            await letGo(job);
        job.leaving = [];
    }
}
