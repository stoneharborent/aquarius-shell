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
//     nobody wrote in it since. The same is true for what has to be fetched from
//     Miracle Drive, and what lies beside it waits for that.
//   - Everything that was done is written down in steps, so it can be undone.
//   - A folder of Miracle Drive can hold more than what is on this computer. The rest is
//     copied, moved and counted like everything else, or it is said that it wasn't.
//
// One big job runs at a time, because two of them only make a drive slower.
// tests/files-worker-tests.mjs does all of this for real, with real folders.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { complain, later, run, say, wait, within } from "../talk.js";
import * as Cloud from "./cloud.js";
import { BIN, HOME, LOOK, awayAt, children, entry, everything, fileOf, isBroken, isGone, isListed, isStopped, kindOf, knock, pathOf, plan } from "./folders.js";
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
class Far extends Error {}              // Miracle Drive can't be reached

// What the window needs to say "9 clips" or "“Dawn”". For the word a look at some of
// them is enough.
async function look(path) {
    const name = GLib.path_get_basename(path), folder = awayAt(path)?.folder ?? (path.startsWith("/") && (await knock(fileOf(path)))?.get_file_type() === Type.DIRECTORY);
    return { name, folder, kind: folder ? "folder" : kindOf(name, Gio.content_type_guess(name, null)[0]) };
}
export async function called(files) {
    const some = await Promise.all(files.slice(0, 200).map(look));
    return { number: files.length, word: plan.wordFor(some), first: some.length > 0 ? plan.shortName(some[0]) : "" };
}

function begin(kind, files, to = "") {
    const job = { id: ++count, kind, to, files, state: "waiting", all: 0, done: 0, number: files.length, word: "files", first: "", at: 0,
        name: files.length > 0 ? GLib.path_get_basename(files[0]) : "", began: 0, told: 0,
        stop: new Gio.Cancellable(), wrong: [], steps: [], rule: { away: {} }, leaving: [], gone: new Set(), drives: [], half: new Set(), far: 0, asked: new Map() };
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
    const { id, kind, to, all, done, number, skipped, word, first, at, name, wrong, made, need, pulled, kept, shared, partly } = job;
    say({ job: { id, kind, state: job.state, to, all, done, number, skipped, word, first, at, name, wrong, made, need, pulled, kept, shared, partly, seconds: job.began ? (now - job.began) / 1e6 : 0 } });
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
    job.pulled = { name: gone.name, to: gone.to === true };
    throw new Over("unplugged");
}

const REASONS = new Map([[Wrong.PERMISSION_DENIED, "closed"], [Wrong.READ_ONLY, "locked"], [Wrong.NOT_SUPPORTED, "cannot"]]);
const ANSWERS = { 404: "gone", 409: "taken", 502: "far", 503: "far" };     // of Miracle Drive
async function fail(job, file, error) {
    if (error instanceof Over || error instanceof Stopped)
        throw error;
    if (isStopped(error))
        throw new Stopped();
    if (is(error, Wrong.NO_SPACE))
        throw new Over("full");
    await stillThere(job);
    job.wrong.push({ path: pathOf(file), why: isGone(error) ? await missing(file) : [...REASONS].find(([kind]) => is(error, kind))?.[1] ?? ANSWERS[error.status] ?? (isBroken(error) ? "broken" : error.message) });
}
// On a drive from a Mac there may be a name that can't be opened here.
const missing = async file => await isListed(file) ? "name" : "gone";
// Miracle Drive keeps its files in this folder, or in one that lies in it. With another name
// or somewhere else, nothing in it would come to the other devices any more. So it stays.
function stays(job, path) {
    const isNeeded = Cloud.lately !== "" && plan.isInside(Cloud.lately, path);
    if (isNeeded)
        job.wrong.push({ path, why: "needed" });
    return isNeeded;
}
// Runs one. Big ones wait for each other.
let line = Promise.resolve();
async function carry(job, big, work) {
    const before = big ? line : null;
    let free = () => {};
    if (big)
        line = new Promise(done => free = done);
    // A drive that is asleep says later what these are.
    await within(called(job.files).then(({ word, first }) => Object.assign(job, { word, first })), 500);
    tell(job, "waiting");
    await before;
    let end = "done";
    const awake = big ? await stayAwake() : 0;
    try {
        if (job.stop.is_cancelled())
            throw new Stopped();
        job.began = GLib.get_monotonic_time();
        job.since = Math.floor(Date.now() / 1000);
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
    const ruleOf = rules => both ? rules.folders : (alike && rules.alike) || rules.files;
    // What is only in Miracle Drive can't go to the Trash, so nothing ever takes its place.
    const away = !both && idOf(there) !== "", rules = away && ruleOf(job.rule) === "replace" ? job.rule.away : job.rule, rule = ruleOf(rules);
    if (rule)
        return rule;
    const { how, all } = await new Promise(done => {
        job.answer = done;
        say({ ask: { id: job.id, kind: job.kind, name: target.get_basename(), path: pathOf(target), folders: both, alike, away, old, fresh, many: job.number > 1 || job.deep } });
        tell(job, "asking");
    });
    job.answer = null;
    if (how === "stop")
        throw new Stopped();
    if (all)
        rules[both ? "folders" : alike ? "alike" : "files"] = how;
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
// `away` are those that are only in Miracle Drive.
const free = (folder, name, inside, twin, away) => plan.freeName(name, inside, wish => folder.get_child(wish).query_exists(null) || away?.has(wish), twin);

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

// --- what is only in Miracle Drive -------------------------------------------------------------
// Its service does something. One that doesn't answer can't be reached.
const service = (...what) => Cloud.ask(...what).catch(error => {
    throw error.status ? error : new Far("far");
});
// It gets the same `info` as a file, with its id there. So whoever has to do with a folder
// sees all of it, and only the last step is another one.
const idOf = info => info?.get_attribute_string("miracle::id") ?? "";
function infoOfAway({ id, path, kind, sizeBytes, changedMs, versionId }) {
    const info = new Gio.FileInfo(), when = changedMs ?? 0;
    info.set_name(GLib.path_get_basename(path));
    info.set_file_type(kind === "folder" ? Type.DIRECTORY : Type.REGULAR);
    info.set_is_symlink(false);
    info.set_size(kind === "folder" ? 0 : sizeBytes);
    info.set_attribute_uint64("time::modified", Math.floor(when / 1000));
    info.set_attribute_uint32("time::modified-usec", Math.floor(when % 1000) * 1000);
    info.set_attribute_string("miracle::id", id);
    info.set_attribute_string("miracle::version", versionId ?? "");
    return info;
}
// What Miracle Drive knows of a folder, see Cloud.folder(). Null: the folder isn't in it, and
// then nothing in there is either. Each is only asked about once, but for `fresh`.
async function cloudAt(job, path, fresh = false) {
    const ours = Cloud.holds(path);
    let found = job.asked.get(path);
    if (found === undefined && !ours && job.asked.get(plan.parentOf(path)) === null)
        job.asked.set(path, found = null);
    if (found !== undefined && !(fresh && (found || ours)))
        return found;
    for (let tries = 1; ; tries++) {
        found = await Cloud.folder(path);
        if (job.stop.is_cancelled())
            throw new Stopped();
        if (found !== undefined)
            break;
        if (tries === 10)
            throw new Far("far");
        await wait(500);                // it may just be starting again
    }
    job.asked.set(path, found);
    return found;
}
// By the names that they will have here.
async function awayIn(job, folder, fresh) {
    const found = await cloudAt(job, pathOf(folder), fresh);
    return new Map((found?.away ?? []).map(infoOfAway).map(info => [info.get_name(), info]));
}
const known = async (job, file) => await infoOf(file) ?? (await awayIn(job, file.get_parent())).get(file.get_basename()) ?? null;
// Everything in a folder, by name. What comes or leaves in this very moment is in one of the
// two answers, so nothing is missed. Of a card that is dying it is all that can still be read, and `odd` hears
// of the rest: (error, what it is about). Without `odd` it is only a look, to know how much it will be.
async function inside(job, folder, info, odd = null) {
    const before = await awayIn(job, folder, true), all = new Map();
    const files = odd ? everything(folder, WISH, job.stop, LINKS, (error, one) => odd(error, folder.get_child(one.get_name()))) : children(folder, WISH, job.stop, LINKS);
    try {
        for await (const some of files) {
            for (const one of some) {
                try {
                    all.set(one.get_name(), one);
                } catch (error) {
                    await odd?.(error, folder);     // a name in letters that this century doesn't use
                }
            }
        }
    } catch (error) {
        if (error instanceof Over || error instanceof Stopped || isStopped(error))
            throw error;
        if (!idOf(info) || !isGone(error))
            await odd?.(error, folder);
    }
    for (const [name, one] of [...before, ...await awayIn(job, folder, true)])
        if (!all.has(name))
            all.set(name, one);
    return all;
}
// What of this isn't on this computer: { id, files, bytes }, or null if all of it is.
async function restOf(job, file) {
    const info = await known(job, file);
    if (info && !isFolder(info))
        return idOf(info) ? { id: idOf(info), files: 1, bytes: info.get_size() } : null;
    const found = await cloudAt(job, pathOf(file), true);
    return found?.id && (found.notHere.files > 0 || !found.isHere) ? { id: found.id, ...found.notHere } : null;
}
// Whether it lies in Miracle Drive, for what nobody may decide without the service. One that is just
// being started again is back in a moment.
async function isShared(job, path) {
    for (let tries = 1; Cloud.owns(path) && Cloud.root === ""; tries++) {
        if (job.stop.is_cancelled())
            throw new Stopped();
        if (tries === 10)
            throw new Far("far");
        await wait(500);
    }
    return Cloud.owns(path);
}
// The folders that lie directly in Miracle Drive are its main ones. Each belongs to all devices as a
// whole, so when one is only gone here, the service brings it back. It has to hear of what happens to them.
const liesOnTop = path => Cloud.lately !== "" && plan.parentOf(path) === Cloud.lately;
// What it knows of such a folder: { id, path, files, bytes, here, empty }, with how much of it is only
// in Miracle Drive. Null if this is none, or one that it hasn't noticed yet.
async function mainAt(job, file) {
    const path = pathOf(file), found = liesOnTop(path) && await isShared(job, path) ? await cloudAt(job, path, true) : null;
    if (!found && liesOnTop(path) && Cloud.root === "")
        throw new Far("far");           // it has just gone
    return found?.id ? { id: found.id, path, ...found.notHere, here: found.isHere, empty: found.total.files === 0 } : null;
}
const mainOf = info => info?.get_attribute_string("miracle::main") ?? "";
// The same as known(), for something that is to be moved: a main folder that is here has its id with it.
async function toMove(job, file) {
    const info = await known(job, file), main = info && isFolder(info) && !idOf(info) ? await mainAt(job, file) : null;
    if (main)
        info.set_attribute_string("miracle::main", main.id);
    return info;
}
// Something goes into this folder, so it has to be here.
async function ready(job, folder) {
    if (!await knock(folder) && await cloudAt(job, pathOf(folder)))
        GLib.mkdir_with_parents(folder.get_path(), 0o755);
}
// The nearest folder around it that is on this computer.
async function ground(file) {
    while (!await knock(file) && file.get_parent())
        file = file.get_parent();
    return file;
}
// Its bytes, and the day it was filmed.
async function fetch(job, info, to) {
    for (let tries = 1; !Cloud.isConnected(); tries++) {
        if (job.isFar || tries === 10) {
            job.isFar = true;           // the next one doesn't wait for it again
            throw new Far("far");
        }
        await wait(500);
    }
    job.isFar = false;
    try {
        await Cloud.fetch(idOf(info), to, job.stop);
    } catch (error) {
        throw isStopped(error) || is(error, Wrong.NO_SPACE, Wrong.PERMISSION_DENIED, Wrong.READ_ONLY) || error.status === 404 ? error : new Far("far");
    }
    const day = new Gio.FileInfo();
    day.set_attribute_uint64("time::modified", info.get_attribute_uint64("time::modified"));
    day.set_attribute_uint32("time::modified-usec", info.get_attribute_uint32("time::modified-usec"));
    await later(to, "set_attributes_async", day, LINKS, NORMAL, null);
}
// Miracle Drive puts it there by itself, everywhere at once. Without a `parent` it only gets
// another name.
async function moveThere(id, was, folder, name, parent = "") {
    const call = wish => Cloud.ask("POST", "/rename", { id, name: wish });
    let named = name === was;
    try {
        if (!named)
            await call(name);
        named = true;
    } catch (error) {
        // Where it is now, something else has that name.
        if (!parent || error.status !== 409)
            throw error;
    }
    try {
        if (parent)
            await Cloud.ask("POST", "/move", { ids: [id], newParentId: parent });
    } catch (error) {
        if (named && name !== was)
            await call(was).catch(complain);
        throw error;
    }
    named ||= await call(name).then(() => true, () => false);
    return folder.get_child(named ? name : was);
}
// A folder that was made a moment ago has no id yet.
async function parentId(job, folder) {
    for (let tries = 1; tries <= 40; tries++) {
        const found = await cloudAt(job, pathOf(folder), true);
        if (found?.id)
            return found.id;
        await wait(300);
    }
    throw new Far("far");
}

// --- copying ---------------------------------------------------------------------------------
// Its name on the other side.
const nameFor = (info, target) => target.strict ? plan.nameOnDrive(info.get_name()) : info.get_name();

// Everything is asked before the first byte moves, so nobody has to stay with a
// big card. Gives { how }: "" if the name is free, "twin" for a copy beside itself,
// "both", "replace", "skip", or "into" for two folders that become one. Then `inside` has the same for all that
// lies in them, by name. Folders in those become one too: only files are asked about.
async function foresee(job, from, info, folder, target, isDeep) {
    const old = folder.get_child(nameFor(info, target)), there = await known(job, old);
    if (!there || from.equal(old))
        return { how: there ? "twin" : "" };
    const both = isFolder(there) && isFolder(info), how = both && isDeep ? "replace" : await ask(job, old, there, info);
    if (how !== "replace" || !both)
        return { how, there };
    const all = new Map();
    job.deep = true;
    try {
        for (const [name, one] of await inside(job, from, info))
            all.set(name, await foresee(job, from.get_child(name), one, old, target, true));
    } catch (error) {
        if (error instanceof Stopped || isStopped(error))
            throw error;                // the rest is told when it is copied
    }
    return { how: "into", there, inside: all };
}
// How much it is all together, so the window can say how far it is.
async function weigh(job, file, info, target, answer) {
    if (answer?.how === "skip")
        return;
    if (!isFolder(info)) {
        // Moving takes no time and no room on the same drive, or if Miracle Drive does it.
        if (job.moving && (idOf(info) ? target.cloud && answer?.how !== "replace" : !job.across))
            return;
        job.all += info.get_size();
        if (idOf(info))
            job.far += info.get_size();
        if (target.small && info.get_size() >= 4294967295)
            job.wrong.push({ path: pathOf(file), why: "large" });
        return;
    }
    try {
        for (const [name, one] of await inside(job, file, info))
            await weigh(job, file.get_child(name), one, target, answer?.inside?.get(name));
    } catch (error) {
        if (error instanceof Stopped || isStopped(error))
            throw error;                // the rest is told when it is copied
    }
}
async function weight(job, file, info, target) {
    const scale = { stop: job.stop, asked: job.asked, moving: job.moving, across: job.across, all: 0, far: 0, wrong: [] };
    if (job.all > 0)
        await weigh(scale, file, info, target);
    return scale.all;
}

async function copyFile(job, from, info, folder, name, makeRoom) {
    const part = hidden(folder, "part"), before = job.done, was = job.moving ? stamp(await infoOf(from)) : "";
    let far = idOf(info) ? info : null;
    await ready(job, folder);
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
        try {
            if (!far)
                await later(from, "copy_async", part, How.NOFOLLOW_SYMLINKS | (job.plain ? How.TARGET_DEFAULT_PERMS : 0), NORMAL, job.stop, null);
        } catch (error) {
            // It may have left this computer in this very moment.
            far = isGone(error) ? (await awayIn(job, from.get_parent(), true)).get(from.get_basename()) : null;
            if (!far)
                throw error;
        }
        if (far)
            await fetch(job, far, part);
        const now = await infoOf(part), after = far ?? await infoOf(from);
        if (!info.get_is_symlink() && now?.get_size() !== after?.get_size())
            throw new Error("changed");
        await makeRoom?.();
        const at = await settle(part, folder, name, false);
        if (job.moving)
            job.leaving.push({ file: from, at, was, far });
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
        const first = how === "replace" && !isFolder(info) && !(job.moving && !idOf(info) && await diskOf(from) === target.disk);
        if (how === "replace" && !first)
            await makeRoom();
        const own = how === "both" || how === "twin" ? free(folder, name, isFolder(info), how === "twin" ? job.twin : "", await awayIn(job, folder)) : name;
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
// In one go, if that is possible. Null if it has to be copied.
async function moveAtOnce(job, from, info, folder, name, target) {
    const main = mainOf(info);
    if (target.cloud && (idOf(info) || main))
        return moveThere(idOf(info) || main, from.get_basename(), folder, name, await parentId(job, folder));
    if (idOf(info))
        return null;
    // What isn't on this computer would stay behind.
    if (!target.cloud && isFolder(info) && await restOf(job, from))
        return null;
    let at = null;
    try {
        await ready(job, folder);
        at = await settle(from, folder, name, isFolder(info));
    } catch (error) {
        if (!isElsewhere(error))
            throw error;
        return null;
    }
    // If nobody hears of that, it is still in Miracle Drive as well.
    if (main)
        await service("POST", "/delete", { ids: [main], whole: true }).catch(complain);
    return at;
}
async function bringOver(job, from, info, folder, name, target, answer, makeRoom = null) {
    const into = answer?.how === "into";
    // It is on the same drive, but others have to be fetched first. Then all of it goes together.
    if (job.fetches && !idOf(info) && !into && answer?.how !== "replace" && await diskOf(from) === target.disk && !(isFolder(info) && await restOf(job, from))) {
        job.leaving.push({ file: from, at: folder.get_child(name), waits: true, step: answer !== null });
        return true;
    }
    if (job.moving && !into && !makeRoom) {
        const at = await moveAtOnce(job, from, info, folder, name, target);
        if (at) {
            job.steps.push(["moved", pathOf(from), pathOf(at)]);
            job.done += await weight(job, at, info, target);
            return true;
        }
    }
    if (!isFolder(info)) {
        const at = await copyFile(job, from, info, folder, name, makeRoom);
        if (answer)
            job.steps.push(["made", pathOf(at), pathOf(from)]);
        return true;
    }

    const at = folder.get_child(name);
    if (!into) {
        await ready(job, folder);
        await later(at, "make_directory_async", NORMAL, null);
        if (answer)
            job.steps.push(["made", pathOf(at), pathOf(from)]);
    }
    let whole = true;
    const lacks = (file, error) => {
        whole = false;
        return fail(job, file, error);
    };
    try {
        for (const [each, one] of await inside(job, from, info, (error, file) => lacks(file, error))) {
            const file = from.get_child(each);
            try {
                whole = await put(job, file, one, at, target, into ? answer.inside.get(each) ?? { how: "" } : null) && whole;
            } catch (error) {
                await lacks(file, error);
            }
        }
    } catch (error) {
        await lacks(from, error);
    }
    if (!into) {
        // The day it was filmed, not the day it was copied.
        const day = new Gio.FileInfo();
        day.set_attribute_uint64("time::modified", info.get_attribute_uint64("time::modified"));
        await later(at, "set_attributes_async", day, LINKS, NORMAL, null).catch(() => {});
    }
    if (job.moving && whole)
        job.leaving.push({ file: from, at, far: idOf(info) ? info : null, main: mainOf(info) });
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
const diskOf = async file => (await infoOf(await ground(file), "id::filesystem"))?.get_attribute_string("id::filesystem") ?? "";
// In MiracleOS the folder of Miracle Drive is a part of the disk by itself (a subvolume of btrfs).
// Nothing can only get another name to go in there or out of it, so it is copied. But for people
// it is the same disk, and there a copy takes no room.
async function diskAround(file) {
    const disk = await diskOf(file), root = Cloud.root !== "" ? fileOf(Cloud.root) : null, around = root?.get_parent();
    if (!root || disk !== await diskOf(root))
        return disk;
    const kinds = await Promise.all([root, around].map(async one => (await later(await ground(one), "query_filesystem_info_async", "filesystem::type", NORMAL, null).catch(() => null))?.get_attribute_string("filesystem::type")));
    return kinds.every(kind => kind === "btrfs") ? diskOf(around) : disk;
}

// `twin` is what a copy beside the first one is called, see freeName(), and `kept` says that
// it was only copied because it should stay in Miracle Drive.
export async function transfer(kind, wished, to, twin = "", kept = false) {
    // To move something to where it already is does nothing.
    const paths = kind === "move" ? wished.filter(path => plan.parentOf(path) !== to) : wished;
    if (paths.length === 0)
        return;
    // One of the main folders of Miracle Drive belongs to all devices. Out of there it is only copied.
    const tops = kind === "move" && !Cloud.holds(to) ? paths.filter(liesOnTop) : [];
    if (tops.length > 0 && (await Promise.all(tops.map(look))).some(one => one.folder)) {
        await transfer("copy", paths, to, twin, true);
        return;
    }
    const job = begin(kind, paths, to), folder = fileOf(to), from = GLib.path_get_dirname(paths[0]);
    Object.assign(job, { moving: kind === "move", twin, kept });
    await carry(job, true, async () => {
        const there = await cloudAt(job, to), top = there ? await ground(folder) : folder, target = await about(top);
        await cloudAt(job, from);
        // Miracle Drive can move what is only there to any of its folders, but it has no place
        // for that beside them.
        target.cloud = there !== null && to !== Cloud.root;
        let sources = [];
        job.drives = [{ ...await driveOf(pathOf(top)), to: true }, await driveOf(pathOf(await ground(fileOf(from))))].filter(drive => drive.disk !== "");
        const around = await diskAround(top);
        let far = false, rest = false, elsewhere = false;
        const disks = new Map();        // the ones that something comes from, each with a path there
        for (const path of paths) {
            if (job.moving && stays(job, path))
                continue;
            const file = fileOf(path);
            try {
                const info = job.moving ? await toMove(job, file) : await known(job, file);
                // A folder in itself would never end. And a file that lies beside the folders of
                // Miracle Drive would look safe, but it would never be sent.
                const why = !info ? await missing(file) : isFolder(info) ? plan.isInside(to, path) && "inside" : there && !target.cloud && "loose";
                if (why) {
                    job.wrong.push({ path, why });
                    continue;
                }
                const answer = await foresee(job, file, info, folder, target, false), disk = await diskOf(file);
                elsewhere ||= await diskAround(file) !== around;
                rest ||= !(job.moving && target.cloud) && await restOf(job, file) !== null;
                far ||= disk !== target.disk;
                disks.set(disk, path);
                sources.push([file, info, answer]);
            } catch (error) {
                // One that can't be read doesn't hold up the others.
                if (error instanceof Far)
                    throw error;
                await fail(job, file, error);
            }
        }
        // What is left out isn't counted as copied.
        const wanted = sources.filter(source => source[2].how !== "skip");
        if (wanted.length < sources.length) {
            Object.assign(job, await called(wanted.map(([file]) => pathOf(file))), { skipped: sources.length - wanted.length });
            sources = wanted;
        }
        if (sources.length === 0)
            return;
        Object.assign(job, { across: far, fetches: rest && job.moving });
        // On the same drive moving takes no time at all, but for what isn't here yet.
        if (kind === "copy" || far || rest) {
            tell(job, "counting");
            for (const [file, info, answer] of sources)
                await weigh(job, file, info, target, answer);
            if (job.wrong.some(one => one.why === "large"))
                return;
            const need = elsewhere ? job.all : job.far;
            if (need > 0 && target.free >= 0 && need > target.free) {
                job.need = need - target.free;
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
        if (far || job.fetches)
            await finish(job, to);
        if (kind === "copy" || far)
            await doubt(job, disks, far);
        await letGo(job);
    });
}
// Let go with the mouse: on the same drive that moves it, on another one it copies. Out of
// Miracle Drive too: moved, it would be gone from all other devices.
export async function drop(paths, to) {
    const disk = await diskAround(fileOf(to)), there = await Promise.all(paths.map(path => diskAround(fileOf(path)))), moves = there.every(one => one === disk), leaves = !Cloud.holds(to) && paths.some(Cloud.holds);
    await transfer(moves && !leaves ? "move" : "copy", paths, to, "", moves && leaves);
}
// Until here a part of it may only be in the memory of the computer. "Done" has to
// mean that somebody can unplug the drive.
async function finish(job, path) {
    tell(job, "ending");
    try {
        await later(Gio.Subprocess.new(["sync", "-f", path], Gio.SubprocessFlags.STDERR_SILENCE), "wait_check_async", job.stop);
    } catch (error) {
        if (isStopped(error))
            throw error;
        await stillThere(job);
        throw new Over("spoiled");
    }
}
// A folder on a memory card with a bad spot only looks shorter: some clips aren't in it, and no program hears
// of that, neither the window nor this one. When it is deleted, it even counts as empty. But the system notes
// every error of a drive. So it is asked about all that something came from, and then nothing is taken off them.
async function doubt(job, disks, isFar) {
    const own = await diskOf(fileOf(HOME));
    for (const [disk, path] of disks) {
        // The disk of the computer is never plugged in, so there it is about this job only.
        const isOwn = disk === own, name = isOwn && !isFar ? "" : await hadErrors(pathOf(await ground(fileOf(path))), isOwn, job.since);
        if (name === "")
            continue;
        job.wrong.push({ path, why: "errors", ...!isOwn && { name } });
        job.leaving = job.leaving.filter(one => one.waits || one.far);
    }
}
// The name of the drive with this path, if there were errors since it was plugged in, or since a certain moment.
// Somebody has looked at the card before copying it, and what is known already isn't read again.
async function hadErrors(path, isOwn, moment) {
    const text = (...command) => run(command).catch(() => "");
    const { source = "", target } = JSON.parse(await text("findmnt", "-Jvo", "SOURCE,TARGET", "-T", path) || "{}").filesystems?.[0] ?? {};
    if (!source.startsWith("/dev/"))
        return "";                      // somewhere on the network, or a phone
    const names = (await text("lsblk", "-nslo", "KNAME", source)).split(/\s+/);
    const since = isOwn ? "" : (await text("systemctl", "show", "--timestamp=unix", "--property=ActiveEnterTimestamp", "--value", target)).trim();
    // "critical medium error, dev sdb, sector 3211 op 0x0:(READ)", or "FAT-fs (sdb1): Directory bread(block 3211) failed". In
    // brackets like [sdb] it only says what a drive that was plugged in can't do, and to give room back (DISCARD) isn't for every one.
    const isError = line => /error|failed/i.test(line) && !/DISCARD|ZEROES/.test(line) && (line.replace(/\[[^\]]*\]/g, "").match(/[\w-]+/g) ?? []).some(word => names.includes(word));
    return (await text("journalctl", "-kq", "-o", "cat", `--since=${since || `@${moment}`}`)).split("\n").some(isError) ? (await driveOf(target)).name : "";
}
// What was moved to another drive, or a folder that is empty now.
async function letGo(job) {
    for (const one of job.leaving) {
        const { file, was, far, main } = one, path = pathOf(file);
        try {
            if (one.waits) {
                one.at = await settle(file, one.at.get_parent(), one.at.get_basename(), false);
                if (one.step)
                    job.steps.push(["moved", path, pathOf(one.at)]);
                job.gone.add(path);
                continue;
            }
            // A folder that isn't meant to be on this computer is only here for what was in it. Once that
            // is gone the service takes it away itself, and doesn't know that nobody wants it any more.
            const own = far || main || was ? null : await cloudAt(job, path, true);
            const id = far ? idOf(far) : main || (own?.id && (own.kept !== "all" || own.notHere.files > 0 || !own.isHere) ? own.id : "");
            if (id) {
                await (far && !isFolder(far) ? letGoThere(id, far.get_attribute_string("miracle::version")) : letGoEmptied(file, id));
                job.gone.add(path);
                continue;
            }
            // Somebody can save a script again while the rest is still on its way.
            const now = was && await infoOf(file);
            if (now && stamp(now) !== was) {
                job.wrong.push({ path, why: "newer" });
                continue;
            }
            await later(file, "delete_async", NORMAL, null);
            job.gone.add(path);
        } catch (error) {
            if (!is(error, Wrong.NOT_EMPTY) && error.message !== "filled")
                await fail(job, file, error);
            else if (!job.wrong.some(one => plan.isInside(one.path, path)))
                job.wrong.push({ path, why: "filled" });
        }
    }
    // Going back brings it to the old drive then, and not to the Trash. If a part of a folder
    // had to stay, the rest of it comes back in pieces.
    const whole = job.steps.filter(([what, , from]) => what === "made" && job.gone.has(from)).map(([, at]) => at);
    job.steps = job.steps.flatMap(([what, at, from]) => {
        if (what === "moved" && whole.some(folder => plan.isInside(from, folder)))
            return [];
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

// The same for a file that is only in Miracle Drive, if it is still the one that was fetched.
async function letGoThere(id, version) {
    if ((await service("POST", "/delete", { ids: [id], seen: { [id]: version } })).stays.length > 0)
        throw new Error("newer");
}
// And for a folder there, if nothing is left in it. The service looks for that once more itself. But it
// needs a moment to notice what was moved out of there, and with many files some more.
async function letGoEmptied(file, id) {
    for (let tries = 1, before = -1; tries <= 30; tries++) {
        const now = await service("GET", `/folder?id=${id}`).catch(error => {
            if (error.status !== 404)
                throw error;
            return null;
        });
        if (!now)
            return;                     // it has gone on another device
        if (now.away.length > 0 || await isFilled(file))
            break;
        if (now.total.files === 0 && (await service("POST", "/delete", { ids: [id], emptied: true })).stays.length === 0)
            return;
        if (now.total.files !== before)
            tries = 1;
        before = now.total.files;
        await wait(300);
    }
    throw new Error("filled");
}
async function isFilled(folder) {
    try {
        for await (const some of children(folder, WISH, null, LINKS))
            if (some.length > 0)
                return true;
    } catch (error) {
        if (!isGone(error))
            throw error;                // it isn't on this computer
    }
    return false;
}

// --- the Trash ------------------------------------------------------------------------------------
const which = async file => (await infoOf(file, "id::file"))?.get_attribute_string("id::file") ?? "";
async function bin(job, file) {
    // In the Trash it gets another name, but it stays the same file.
    const path = pathOf(file), id = await which(file);
    await later(file, "trash_async", NORMAL, null);
    job.steps.push(["binned", path, id]);
}
// GNOME puts nothing into the Trash from a part of the disk by itself, see diskAround(). The service of
// Miracle Drive does that, and says where it lies now. Gives what stays: [{ path, why, reason }].
async function binThere(job, paths) {
    const { trashed, stays } = await service("POST", "/trash", { paths });
    await binned(job, trashed);
    return stays;
}
async function binned(job, trashed) {
    for (const { path, to } of trashed)
        job.steps.push(["binned", path, await which(fileOf(to)).catch(() => "")]);
}
// Throws one after the other away. What nobody can bring back it leaves alone, and in the end the window
// asks about that. Then the same is said once more, and `isSure`.
class Rubbish {
    there = [];                         // for the service of Miracle Drive
    cannot = [];                        // some drives have no Trash
    rests = [];                         // what is only in Miracle Drive has none either
    mains = [];                         // the main folders of it
    partly = new Set();                 // the Trash only gets a part of these
    constructor(job, isSure = false) {
        Object.assign(this, { job, isSure });
    }
    async add(file) {
        const { job } = this, path = pathOf(file), main = await mainAt(job, file);
        if (main)
            return this.addMain(main);
        // The service may be noticing a new one in this very moment. It does one after the other.
        if (liesOnTop(path) && (await look(path)).folder)
            return this.there.push(path);
        // Of a folder the Trash gets what is on this computer. The rest stays in Miracle Drive until
        // somebody has said what has to happen with it.
        const rest = await restOf(job, file).catch(() => null), here = await infoOf(file) !== null;
        if (here || !rest) {
            try {
                await bin(job, file);
            } catch (error) {
                if (!is(error, Wrong.NOT_SUPPORTED))
                    throw error;
                (await isShared(job, path) ? this.there : this.cannot).push(path);
            }
        }
        if (rest)
            this.rests.push({ ...rest, path, here });
        if (rest && here)
            this.partly.add(path);
    }
    // On all devices. Going back is an answer already, if nothing gets lost by it.
    async addMain(main) {
        const { job } = this;
        if (main.files > 0)
            this.partly.add(main.path);
        if (this.isSure || main.empty || job.of && main.here && main.files === 0)
            await binned(job, (await service("POST", "/delete", { ids: [main.id], whole: true })).trashed);
        else
            this.mains.push(main);
    }
    // All of them in one go, because each time the disk has to have it for certain.
    async empty() {
        const { job } = this, paths = this.there.splice(0);
        let left = [];
        try {
            left = paths.length > 0 ? await binThere(job, paths) : [];
        } catch (error) {
            // Some of them may have gone before that.
            for (const file of paths.map(fileOf))
                if (await knock(file))
                    await fail(job, file, error);
        }
        for (const { path, why, reason } of left) {
            const main = why === "location" ? await mainAt(job, fileOf(path)) : null;
            if (main)
                await this.addMain(main).catch(error => fail(job, fileOf(path), error));
            else if (why === "noTrash")
                this.cannot.push(path);
            else
                job.wrong.push({ path, why: reason });
        }
    }
    async ask() {
        const isGone = new Set(this.job.steps.filter(([what]) => what === "binned").map(([, path]) => path)), sum = (some, what) => some.reduce((all, one) => all + one[what], 0);
        const about = async (some, more) => {
            const paths = some.map(one => one.path ?? one);
            if (paths.length > 0)
                say({ cannot: paths, ...await called(paths), ...more });
        };
        // If the first part of one had to stay, there is nothing to say about the rest. And if nothing of
        // the main folders is here, they are like all others that are only in Miracle Drive.
        const { cannot } = this, isAnyHere = this.mains.some(main => main.here), mains = isAnyHere ? this.mains : [];
        const rests = this.rests.filter(rest => !rest.here || isGone.has(rest.path)).concat(isAnyHere ? [] : this.mains);
        await about(cannot);
        await about(rests, { away: { files: sum(rests, "files"), bytes: sum(rests, "bytes"), rest: rests.every(rest => rest.here) } });
        await about(mains, { main: true, away: { files: sum(mains, "files"), bytes: sum(mains, "bytes"), rest: true } });
        return cannot.length + rests.filter(rest => !rest.here).length + mains.length > 0;
    }
}
// The one that has to make room. Null if it is in the Trash.
async function away(job, old, folder) {
    const path = pathOf(old);
    try {
        await bin(job, old);
        return null;
    } catch (error) {
        if (isGone(error))
            return null;
        if (!is(error, Wrong.NOT_SUPPORTED))
            throw error;
    }
    if (await isShared(job, path)) {
        const [stays] = await binThere(job, [path]);
        if (!stays || stays.why === "gone")
            return null;
        if (stays.why !== "noTrash")
            throw new Error(stays.reason);
    }
    const aside = hidden(folder, `old.${old.get_basename()}`);
    note(job, folder);
    return settle(old, folder, aside.get_basename(), false);
}
export function trash(paths, isSure = false) {
    const job = begin("trash", paths), rubbish = new Rubbish(job, isSure);
    return carry(job, false, async () => {
        for (const file of paths.map(fileOf)) {
            job.at++;
            if (stays(job, pathOf(file)))
                continue;
            try {
                await rubbish.add(file);
            } catch (error) {
                await fail(job, file, error);
            }
            tell(job);
        }
        await rubbish.empty();
        if (await rubbish.ask() || isSure)
            Object.assign(job, await called(job.steps.map(step => step[1])));
        // Then it goes from all other devices, too.
        job.shared = job.steps.some(step => Cloud.owns(step[1]));
        job.partly = job.steps.length === 1 && rubbish.partly.has(job.steps[0][1]);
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
            if (stays(job, pathOf(file)))
                continue;
            job.name = file.get_basename();
            tell(job);
            try {
                const main = await mainAt(job, file), info = main ? null : await infoOf(file), rest = main ?? await restOf(job, file);
                if (info)
                    await erase(job, file, info);
                if (!rest)
                    continue;
                // What is here of a main folder is in the Trash then.
                for (const { path, to } of (await service("POST", "/delete", { ids: [rest.id], whole: main !== null })).trashed) {
                    const one = main && await found(path, await which(fileOf(to)));
                    if (one)
                        await later(fileOf(one.path), "delete_async", NORMAL, null);
                }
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
    const folder = fileOf(GLib.path_get_dirname(one.from)), name = GLib.path_get_basename(one.from);
    await knock(folder);
    GLib.mkdir_with_parents(pathOf(folder), 0o755);
    try {
        const at = await settle(fileOf(one.path), folder, name, one.folder);
        job.steps.push(["made", pathOf(at)]);
    } catch (error) {
        if (!isElsewhere(error) || !one.real)
            throw error;
        await copyBack(job, one, folder, name);
    }
}
// The Trash is on another part of the disk. So it is copied from there, and the Trash keeps it until
// all of it has arrived.
async function copyBack(job, one, folder, name) {
    const from = fileOf(one.real), info = await infoOf(from), target = await about(folder), away = await awayIn(job, folder);
    Object.assign(job, { moving: false, leaving: [], fetches: false });
    await weigh(job, from, info, target);
    tell(job);
    // What was only in Miracle Drive is still there. The two become one folder again.
    if (isFolder(info) && away.has(name) && isFolder(away.get(name)))
        away.delete(name);
    if (!await bringOver(job, from, info, folder, free(folder, name, isFolder(info), "", away), target, { how: "" }))
        return;
    await finish(job, pathOf(folder));
    await later(fileOf(one.path), "delete_async", NORMAL, null);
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
        await ready(job, folder);
        const at = folder.get_child(free(folder, name, true, "", await awayIn(job, folder)));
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
        if (stays(job, path))
            return;
        const there = await which(target), away = await awayIn(job, folder), far = await infoOf(file) ? null : away.get(file.get_basename());
        const taken = () => say({ taken: name, tag });
        if (there && there !== await which(file) || away.has(name))
            return taken();
        let at = null;
        try {
            // "tower" and "Tower" are the same file on some drives.
            at = far ? await moveThere(idOf(far), file.get_basename(), folder, name)
                : there && !file.equal(target) ? await settle(await settle(file, folder, hidden(folder, `old.${name}`).get_basename(), false), folder, name, false)
                : await settle(file, folder, name, false);
        } catch (error) {
            if (error.status !== 409)
                throw error;
            return taken();
        }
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
        const files = [];
        for (const file of paths.map(fileOf)) {
            const info = await infoOf(file);
            if (info) {
                files.push(file);
                await weigh(job, file, info, {});
            }
            // Only what is on this computer can be packed.
            if (!info || await restOf(job, file))
                job.wrong.push({ path: pathOf(file), why: "away" });
        }
        job.all -= job.far;
        if (files.length === 0)
            return;
        await ready(job, folder);
        tell(job, "busy");
        const part = hidden(folder, "part"), tool = Autoar.Compressor.new(files, part, Autoar.Format.ZIP, Autoar.Filter.NONE, false);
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
    const one = from.pop(), todo = plan.opposite(one.steps), job = begin(way, todo.map(step => step[1])), rubbish = new Rubbish(job);
    Object.assign(job, { of: one.kind, number: one.number });
    await carry(job, false, async () => {
        for (const [what, path, more] of todo) {
            const file = fileOf(path);
            // The next one may need the place.
            if (what !== "bin")
                await rubbish.empty();
            try {
                if (what === "bin") {
                    await rubbish.add(file);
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
        await rubbish.empty();
        await rubbish.ask();
    });
    tellPast();
}
// It goes back the same careful way that it came.
async function back(job, file, target) {
    const folder = target.get_parent(), path = pathOf(folder), info = await toMove(job, file), name = target.get_basename();
    if (!info) {
        job.wrong.push({ path: pathOf(file), why: "gone" });
        return;
    }
    // The folder that it came from may be gone by now.
    await knock(folder);
    if (!await cloudAt(job, path, true))
        GLib.mkdir_with_parents(path, 0o755);
    const there = { disk: await diskOf(folder), cloud: Cloud.holds(path) && path !== Cloud.root };
    Object.assign(job, { moving: true, leaving: [], fetches: !there.cloud && await restOf(job, file) !== null });
    const own = free(folder, name, isFolder(info), "", await awayIn(job, folder));
    const whole = await bringOver(job, file, info, folder, own, there, { how: "" });
    if (job.leaving.length === 0)
        return;
    await finish(job, (await ground(folder)).get_path());
    if (!whole)
        return;
    const disk = await diskOf(file);
    await doubt(job, new Map([[disk, pathOf(file)]]), disk !== there.disk);
    await letGo(job);
}
