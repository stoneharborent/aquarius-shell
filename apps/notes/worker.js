// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// worker.js: the helper of Notes, that does everything with files
// =============================================================================
// The window starts it (gjs -m worker.js) and talks with it, see talk.js. A project is
// known by its key in desktop.json, and "" are the loose ideas that belong to none. A note
// is known by "KEY/name.md", wherever its file is, so nothing jumps when a drive comes or
// goes.
//
//   hears {"look": [KEY]}                      tell about these from now on
//         {"fresh": true, "tag"}               look at everything once more, and say so when it's done
//         {"read": NOTE, "tag"} {"keep": NOTE, "text", "was": print, "old", "tag"}
//                                              `old` are the words of that print, if we can't know them
//         {"make": KEY, "text", "again", "tag"}             a new one. `again`: it may be there already
//         {"done": NOTE}                       somebody has left it
//         {"name": NOTE, "words"} {"move": [NOTE], "to": KEY, "tag"}
//         {"bin": [NOTE], "tag"} {"unbin": the tag of a bin, "tag"}
//         {"add": [path], "to": NOTE or KEY, "tag"}         files that a note is going to show
//         {"record": NOTE or KEY, "tag"} {"stop": true} {"drop": true}    a voice note
//         {"about": [path]}                    pictures, lengths and waves, please
//         {"find": text}                       in all projects, "" ends it
//
//   says  {"notes": KEY, all: [{ note, name, title, first, todo, images, audios, videos, pages,
//                                made, changed, print, start, more }]}
//         {"changed": KEY, notes: [...], gone: [NOTE]}
//         {"place": KEY, folder, drive, state: "here" "away" "locked", waiting, wrong}
//         {"text": NOTE, words, print, tag}    `words` is null if it is gone
//         {"kept": NOTE, print, text, twin, tag}            `text` if it is another one now, and
//                                              no print if it was thrown away before that
//         {"made": NOTE, print, tag} {"named": [from, to]}
//         {"moved": [[from, to]], tag}         `from` and what is binned are called as they were asked for
//         {"binned": [NOTE], tag} {"unbinned": [NOTE], tag} {"fresh": true, tag}
//         {"added": [{ row, path, kind, linked }], tag}
//         {"recording": NOTE or KEY, loud, long, tag}       twenty times a second, `loud` is 0 to 1
//         {"recorded": { row, path, kind, linked }, seconds, why, tag}      `why` it ended by itself:
//                                              "full", or "gone" if the microphone is
//         {"dropped": NOTE or KEY, tag}        nobody wanted it, or it ended before there was a sound
//         {"rescued": NOTE}                    a recording from the last time that nobody has seen yet,
//                                              or words that the window had to write down itself
//         {"about": path, changed, picture, seconds, wave}  see about.js of Files, and sound.js
//         {"about": path, gone: true}          there is no such file
//         {"found": text, notes: [{ note, title, line, marks, inTitle }], done}
//         {"wrong": what, why: "full" "locked" or more, on, tag}     what was asked couldn't be done.
//                                              "none": there is no microphone, "busy": it records already
//
// If an answer takes too long, the window doesn't wait for us: a drive may hang, and we with it.
// It writes its words down itself, into a file of its own in ~/.local/state/miracleos/notes/.unsaved/,
// for example 5f0c21ab.json, and writes [] into it once everything is answered. It holds
// [{ to: NOTE or KEY, text, was: print, old, sent }], and `sent` is what was on its way to us then.
// The next time we start, what is still in there goes to its note. The window that is open now
// tells us the name of its file (gjs -m worker.js 5f0c21ab), and we leave that one alone: if we
// fall over and are started again, it says everything once more. All of that is in pen.js.
//
// Where the notes are: in the folder "Notes" of the project's own folder. A project without
// a folder has one in ~/Documents/Notes with its name, and once it gets a folder, the notes
// move there. The loose ideas lie in ~/Documents/Notes itself.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { complain, hear, say } from "../talk.js";
import { COPIES, Couch, driveOf } from "./couch.js";
import * as Disk from "./disk.js";
import { Shelf, remember } from "./shelf.js";
import * as Sound from "./sound.js";
import { Recording, leftOver } from "./voice.js";

const { note, turn, join, folderOf, nameOf } = Disk;
const HOME = GLib.get_home_dir(), SPARE = join(COPIES, ".spare");
const DESKTOP = join(GLib.get_user_config_dir(), "miracleos/desktop.json"), PLACES = join(GLib.get_user_state_dir(), "miracleos/notes.json");
// A Documents folder that was thrown away points at the home folder.
const own = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOCUMENTS), LOOSE = join(own && own !== HOME ? own : join(HOME, "Documents"), "Notes");

const noteOf = (key, name) => `${encodeURIComponent(key)}/${name}`;
const partsOf = id => [decodeURIComponent(id.slice(0, id.indexOf("/"))), id.slice(id.indexOf("/") + 1)];
function fromJson(path) {
    try {
        return JSON.parse(new TextDecoder().decode(GLib.file_get_contents(path)[1]));
    } catch {
        return null;
    }
}

// --- the projects, and where their notes are ----------------------------------------------
let projects = new Map();               // key: { name, folder }
const places = new Map(Object.entries(fromJson(PLACES)?.places ?? {}).filter(([, path]) => typeof path === "string"));
const shelves = new Map();              // folder: Shelf
const isOurs = path => Disk.isIn(path, LOOSE);

function placeOf(key) {
    const { name, folder } = projects.get(key) ?? {}, kept = places.get(key) ?? "";
    if (key === "")
        return LOOSE;
    if (folder)
        return join(folder, "Notes");
    const wish = note.nameFor(name || "Project"), number = nameOf(kept).slice(wish.length);
    if (isOurs(kept) && nameOf(kept).startsWith(wish) && /^( \d+)?$/.test(number))
        return kept;
    const taken = [...places].filter(([other]) => other !== key).map(([, path]) => path.toLowerCase());
    for (let n = 1; ; n++) {
        const path = join(LOOSE, n === 1 ? wish : `${wish} ${n}`);
        if (!taken.includes(path.toLowerCase()))
            return path;
    }
}
function shelfOf(key) {
    const place = placeOf(key), root = projects.get(key)?.folder || "";
    if (!shelves.has(place)) {
        const couch = driveOf(root) === "" ? null : new Couch(root, SPARE, moved => heardFrom(place, moved));
        const shelf = new Shelf(couch?.here.path ?? place, { root, couch, spare: SPARE, skip: path => place === LOOSE && [...places.values()].includes(path) });
        shelves.set(place, shelf);
        if (!couch)
            shelf.here.watch(() => turn(() => shelf.look()).then(renamed => heardFrom(place, renamed)).catch(complain));
        // Everything that asks for it waits until it was read once.
        shelf.ready = Promise.all([turn(() => shelf.look()), couch?.isAway()]);
        shelf.ready.then(() => couch?.meet()).catch(complain);
    }
    return shelves.get(place);
}
async function ready(key) {
    const shelf = shelfOf(key);
    await shelf.ready;
    return shelf;
}

// A project got a folder, or another name. Then its notes go along. From a folder that
// somebody chose they are only copied, because it may be a copy of the whole project.
async function settle(key, from, to) {
    const root = folderOf(from), isLeaving = isOurs(from), couch = driveOf(root) === "" ? null : new Couch(root, SPARE, () => {});
    const source = new Shelf(couch?.here.path ?? from, { root: isLeaving ? "" : root, couch, spare: SPARE });
    await Promise.all([turn(() => source.look()), couch?.isAway()]);
    const target = await ready(key), carried = new Set();
    await turn(async () => {
        for (const name of source.here.notes.keys()) {
            const isThere = Disk.isThere(target.path(name));
            if (isThere && (!isLeaving || await Disk.areSame(source.path(name), target.path(name))))
                continue;
            await carryNote(source, name, target);
            carried.add(name);
        }
        if (!isLeaving)
            return;
        // Only what has arrived goes. If somebody put something else there, it stays.
        for (const name of [...source.here.notes.keys(), ...source.here.files.keys()])
            if (carried.has(name) || await hasSame(join(target.folder, folderOf(name)), source.path(name)))
                await Disk.erase(source.path(name));
        source.here.folders.slice().reverse().forEach(folder => Disk.eraseEmpty(join(source.folder, folder)));
    });
    if (![...projects.keys()].some(other => placeOf(other) === from)) {
        shelves.get(from)?.here.unwatch();
        shelves.get(from)?.couch?.stop();
        shelves.delete(from);
    }
    await turn(() => target.look());
    target.couch?.soon(0);
}
// Is this file in there, under any name?
async function hasSame(folder, path) {
    for (const name of await Disk.namesIn(folder))
        if (await Disk.areSame(join(folder, name), path))
            return true;
    return false;
}

// One note into another project, with the pictures and sounds that it shows.
async function carryNote(source, name, target) {
    const one = await Disk.read(source.path(name)), ways = new Map();
    for (const { target: way, far, shown } of note.linksIn(one.text)) {
        const path = far || way === "" ? "" : source.fileOf(name, way);
        if (path !== "" && (shown || !note.isNote(path)) && !ways.has(way))
            ways.set(way, (await target.add([path], name))[0]?.target);
    }
    const text = note.relink(one.text, way => ways.get(way));
    const now = join(folderOf(name), await Disk.create(join(target.folder, folderOf(name)), nameOf(name), text, one, one.changed));
    await target.wrote(now);
    return now;
}

// One after the other: two of them would carry the same notes twice.
let settled = Promise.resolve();
const readProjects = () => settled = settled.then(readNow).catch(complain);
async function readNow() {
    const saved = fromJson(DESKTOP);
    if (!saved && projects.size > 0)
        return;                         // it is just being written
    projects = new Map(Object.entries(saved?.projects ?? {}).filter(([key, one]) => key !== "" && one && typeof one === "object")
        .map(([key, one]) => [key, { name: typeof one.name === "string" ? one.name : "", folder: typeof one.folder === "string" ? one.folder.replace(/\/+$/, "") : "" }]));
    let isNew = false;
    for (const key of projects.keys()) {
        const from = places.get(key), to = placeOf(key);
        if (from === to)
            continue;
        places.set(key, to);
        isNew = true;
        if (from)
            await settle(key, from, to).catch(complain);
    }
    // One that was removed. What is in ~/Documents/Notes is with the loose ideas again.
    for (const key of [...places.keys()])
        if (!projects.has(key) && places.delete(key))
            isNew = true;
    if (isNew) {
        GLib.mkdir_with_parents(folderOf(PLACES), 0o700);
        GLib.file_set_contents(PLACES, new TextEncoder().encode(JSON.stringify({ places: Object.fromEntries(places) })));
        const loose = shelves.get(LOOSE);
        if (loose)
            await turn(() => loose.look());
    }
    looked.filter(key => key === "" || projects.has(key)).forEach(key => ready(key).then(() => tell(key)).catch(complain));
}

// --- telling ------------------------------------------------------------------------------------
let looked = [];                        // the keys that the window wants to hear about
const told = new Map(), toldPlaces = new Map();
const START = 2000;

function shown(key, shelf, name) {
    const one = shelf.here.notes.get(name), { title, first, todo, images, audios, videos, pages, made } = shelf.about(name);
    const files = all => all.map(target => ({ target, path: shelf.fileOf(name, target) }));
    // What a card shows. A long note ends with a whole line.
    const start = one.text.length <= START ? one.text : one.text.slice(0, one.text.lastIndexOf("\n", START) + 1 || START);
    return { note: noteOf(key, name), name, title, first, todo, images: files(images), audios: files(audios), videos: files(videos), pages, made, changed: one.changed, print: one.print,
        start, more: start.length < one.text.length };
}
function tell(key) {
    const shelf = shelfOf(key), before = told.get(key), now = new Map([...shelf.here.notes.keys()].map(name => [name, shown(key, shelf, name)]));
    const lines = new Map([...now].map(([name, one]) => [name, JSON.stringify(one)]));
    told.set(key, lines);
    if (!before) {
        say({ notes: key, all: [...now.values()] });
    } else {
        const notes = [...now].filter(([name]) => before.get(name) !== lines.get(name)).map(([, one]) => one), gone = [...before.keys()].filter(name => !now.has(name)).map(name => noteOf(key, name));
        if (notes.length + gone.length > 0)
            say({ changed: key, notes, gone });
    }
    const place = JSON.stringify(shelf.couch?.place() ?? { folder: shelf.folder, drive: "", state: "here", waiting: 0, wrong: "" });
    if (toldPlaces.get(key) !== place)
        say({ place: key, ...JSON.parse(place) });
    toldPlaces.set(key, place);
}
// Something in this folder is different. Two projects can have the same one.
function heardFrom(place, moved = []) {
    const shelf = shelves.get(place);
    moved.forEach(([from, to]) => shelf.renamed.set(from, to));
    for (const key of looked.filter(one => told.has(one) && placeOf(one) === place)) {
        moved.forEach(([from, to]) => say({ named: [noteOf(key, from), noteOf(key, to)] }));
        tell(key);
    }
}
async function look(keys) {
    looked = keys;
    for (const key of [...told.keys()].filter(one => !keys.includes(one))) {
        told.delete(key);
        toldPlaces.delete(key);
    }
    await Promise.all(keys.map(async key => {
        await ready(key);
        if (looked.includes(key))
            tell(key);
    }));
}
async function fresh(_yes, { tag } = {}) {
    await readProjects();
    await Promise.all([...shelves].map(async ([place, shelf]) => {
        const moved = await turn(() => shelf.look());
        heardFrom(place, moved);
        await shelf.couch?.meet();
    }));
    if (tag !== undefined)
        say({ fresh: true, tag });
}

// --- what somebody does with a note ---------------------------------------------------------------
// Finds its shelf, does it when it is its turn, and tells what is different after that.
async function on(id, work) {
    const [key, name] = partsOf(id), shelf = await ready(key), out = await turn(() => work(shelf, name, key));
    heardFrom(placeOf(key));
    return out;
}
// Where a note is, if whoever asks couldn't hear that it moved: what has exactly these words,
// first in its own project and then in all the others.
async function track(id, ...words) {
    const [key, name] = partsOf(id), shelf = await ready(key);
    if (shelf.here.notes.has(shelf.nowOf(name)))
        return id;
    for (const text of words) {
        for (const other of new Set([key, "", ...projects.keys()])) {
            const one = (await ready(other)).same(text);
            if (one)
                return noteOf(other, one.name);
        }
    }
    return id;
}
async function read(id, { tag }) {
    const one = await on(id, (shelf, name) => shelf.read(name));
    say({ text: id, words: one?.text ?? null, print: one?.print ?? "", tag });
}
async function keep(asked, { text, was, old, tag }) {
    let id = asked;
    if (old !== undefined) {
        remember({ print: was, text: old });
        id = await track(asked, text, old);
    }
    const [key] = partsOf(id), one = await on(id, (shelf, name) => shelf.keep(name, text, was));
    arrived(text);
    say({ kept: one ? noteOf(key, one.name) : id, print: one?.print ?? "", ...one?.text !== undefined && { text: one.text }, ...one?.twin && { twin: noteOf(key, one.twin) }, tag });
}
const pad = number => String(number).padStart(2, "0");
function momentNow() {
    const now = new Date();
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}.${pad(now.getMinutes())}`;
}
async function make(key, { text, again, tag }) {
    const { name, print } = await on(noteOf(key, ""), shelf => again && shelf.same(text) || shelf.make(text, momentNow()));
    arrived(text);
    say({ made: noteOf(key, name), print, tag });
}
async function name(id, how) {
    const [key] = partsOf(id), [from, to] = await on(id, how);
    if (from !== to)
        say({ named: [noteOf(key, from), noteOf(key, to)] });
}
async function move(ids, { to, tag }) {
    const target = await ready(to), moved = [];
    for (const id of ids) {
        const [key] = partsOf(id);
        if (placeOf(key) === placeOf(to))
            continue;
        await on(id, async (source, old) => {
            const from = source.nowOf(old), one = await Disk.read(source.path(from));
            if (!one)
                return;
            moved.push([id, noteOf(to, await carryNote(source, from, target))]);
            await source.leaves(from, one);
        });
    }
    heardFrom(placeOf(to));
    say({ moved, tag });
}
const bins = new Map();                 // tag: [{ key, all }], for bringing them back
async function bin(ids, { tag }) {
    const out = [], keys = [...new Set(ids.map(id => partsOf(id)[0]))];
    for (const key of keys) {
        const names = ids.map(partsOf).filter(([one]) => one === key).map(([, one]) => one);
        out.push({ key, all: await on(noteOf(key, ""), shelf => shelf.bin(names)) });
    }
    bins.set(tag, out);
    say({ binned: out.flatMap(({ key, all }) => all.map(one => noteOf(key, one.asked))), tag });
}
async function unbin(which, { tag }) {
    const back = [];
    for (const { key, all } of bins.get(which) ?? [])
        back.push(...(await on(noteOf(key, ""), shelf => shelf.unbin(all))).map(one => noteOf(key, one)));
    bins.delete(which);
    say({ unbinned: back, tag });
}
// Copying a clip takes its time, so nobody waits for it. It only makes new files.
async function add(paths, { to, tag }) {
    const [key, name] = to.includes("/") ? partsOf(to) : [to, ""], shelf = await ready(key);
    const added = await shelf.add(paths, name);
    say({ added: added.map(({ row, path, kind, linked }) => ({ row, path, kind, linked })), tag });
}

// --- voice notes ----------------------------------------------------------------------------------------
// The window puts a recording into its note, because somebody may be typing there. Until it
// has, we remember it. If the window goes away before that, we do it ourselves.
let talk = null, recorded = Promise.resolve();
const alone = new Map();                // row: { to, moment }
const arrived = text => [...alone.keys()].filter(row => text.includes(row)).forEach(row => alone.delete(row));
const whereTo = to => to.includes("/") ? partsOf(to) : [to, ""];

function record(to, { tag }) {
    if (talk)
        return say({ wrong: "record", why: "busy", on: to, tag });
    talk = new Recording(to, momentNow(), said => say({ recording: to, ...said, tag }));
    const mine = listen(talk, tag);
    recorded = Promise.allSettled([recorded, mine]);
    return mine;
}
async function listen(one, tag) {
    const { saved, why, wrong } = await one.over.finally(() => talk = null);
    if (saved === undefined) {
        await one.gone();
        return say(wrong === "" ? { dropped: one.to, tag } : { wrong: "record", why: wrong, on: one.to, tag });
    }
    const { row, path, kind, linked } = await putAway(one);
    say({ recorded: { row, path, kind, linked }, seconds: saved, why, tag });
}
// Out of our hands, and to the other sounds of its project.
async function putAway(one) {
    const [key, name] = whereTo(one.to), shelf = await ready(key), sound = await shelf.take(one.path, name);
    alone.set(sound.row, one);
    await one.gone();
    return sound;
}
// Into the note where somebody began it. If that has gone, it gets one of its own.
async function write(row, { to, moment }) {
    const [key, name] = whereTo(to);
    const now = await on(noteOf(key, name), async shelf => {
        const one = name === "" ? null : await shelf.read(name), end = /\r\n/.test(one?.text) ? "\r\n" : "\n";
        return one ? shelf.keep(name, one.text.trim() === "" ? row + end : one.text.trimEnd() + end + end + row + end, one.print) : shelf.make(row, moment);
    });
    alone.delete(row);
    return noteOf(key, now.name);
}
async function rescue() {
    for (const one of await leftOver()) {
        if (!projects.has(whereTo(one.to)[0]))
            one.to = "";
        const { row } = await putAway(one);
        say({ rescued: await write(row, one) });
    }
}

// --- words that came too late ---------------------------------------------------------------------------
const UNSAVED = join(COPIES, ".unsaved"), [open = ""] = ARGV;
async function catchUp() {
    GLib.mkdir_with_parents(UNSAVED, 0o700);
    for (const file of (await Disk.namesIn(UNSAVED)).filter(one => one.endsWith(".json") && one !== `${open}.json`)) {
        const path = join(UNSAVED, file), all = fromJson(path), left = [];
        for (const one of Array.isArray(all) ? all : []) {
            try {
                say({ rescued: await writeDown(one) });
            } catch (error) {
                complain(error);
                left.push(one);         // maybe the next time
            }
        }
        if (left.length > 0)
            GLib.file_set_contents(path, new TextEncoder().encode(JSON.stringify(left)));
        else
            await Disk.erase(path);
    }
}
// They may have arrived all the same, or what was typed just before them. And somebody may
// have gone on writing after that.
async function writeDown({ to, text, was, old, sent }) {
    const whole = whereTo(to), known = whole[0] === "" || projects.has(whole[0]) ? whole : ["", ""];
    const [key, name] = known[1] === "" ? known : partsOf(await track(to, text, sent, old));
    const now = await on(noteOf(key, name), async shelf => {
        if (name === "") {
            const one = shelf.same(text) ?? shelf.same(sent);
            return one ? shelf.keep(one.name, text, one.print) : shelf.make(text, momentNow());
        }
        remember({ print: was, text: old });
        const one = await shelf.read(name);
        return shelf.keep(name, text, one && one.text === sent ? one.print : was);
    });
    return noteOf(key, now.name);
}

// --- pictures, lengths and waves --------------------------------------------------------------------------
// Files knows how to look into a picture or a clip. That part is only fetched when there is one.
let pictures = null, wanted = null;
async function about(paths) {
    const mine = wanted = paths, files = [], isSound = ({ path }) => Disk.kindOf(path) === "audio";
    const answers = await Promise.all(paths.map(path => Disk.inTime(Disk.ask(path))));
    if (wanted !== mine)
        return;                         // somebody wants to see others now
    answers.forEach((one, n) => {
        if (one)
            files.push({ path: paths[n], changed: one.changed });
        else if (one === null)
            say({ about: paths[n], gone: true });
    });
    Sound.about(files.filter(isSound)).catch(complain);
    if (pictures || !files.every(isSound))
        (pictures ??= await import("../files/about.js")).about(files.filter(file => !isSound(file)));
}

// --- finding ------------------------------------------------------------------------------------------
let finding = "";
async function find(text) {
    finding = text;
    if (text.trim() === "")
        return;
    const keys = ["", ...projects.keys()].filter((key, n, all) => all.findIndex(other => placeOf(other) === placeOf(key)) === n);
    await Promise.all(keys.map(async key => {
        const shelf = await ready(key), found = [];
        if (finding !== text)
            return;
        for (const [name, one] of shelf.here.notes) {
            const facts = shelf.about(name), title = facts.title || facts.first, hit = note.seek(text, title, facts.plain ??= note.plain(one.text));
            if (hit)
                found.push({ note: noteOf(key, name), title, ...hit, changed: one.changed });
        }
        say({ found: text, notes: found.sort((a, b) => b.inTitle - a.inTitle || b.changed - a.changed), done: false });
    }));
    if (finding === text)
        say({ found: text, notes: [], done: true });
}

// --- everything that comes and goes ---------------------------------------------------------------------
// Copies that no project needs any more, for example because the project was removed. What
// still waits for its drive goes there as soon as it can, and the copy stays for a month.
async function tidy() {
    if (projects.size === 0)
        return;
    for (const name of await Disk.namesIn(COPIES)) {
        const home = join(COPIES, name), root = fromJson(join(home, "index.json"))?.root;
        if (name.startsWith(".") || !root || [...shelves.values()].some(shelf => shelf.couch?.home === home))
            continue;
        const couch = new Couch(root, SPARE, () => {}), days = couch.unused([...projects.values()].some(one => one.folder === root));
        if (days === 0)
            continue;
        await turn(() => couch.here.look());
        await couch.meet();
        couch.stop();
        if (days > 30 && couch.waiting() === 0)
            await Disk.eraseAll(home);
    }
}
const drives = Gio.VolumeMonitor.get();
drives.connect("mount-added", () => fresh().then(tidy).catch(complain));
drives.connect("mount-removed", () => fresh().catch(complain));
drives.connect("mount-pre-unmount", (_drives, mount) => {
    const path = mount.get_root().get_path() ?? "";
    for (const { couch } of shelves.values())
        if (path !== "" && couch && (couch.root === path || Disk.isIn(couch.root, path)))
            couch.letGo();
});
const desktop = Gio.File.new_for_path(DESKTOP).monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null);
let reading = 0;
desktop.connect("changed", () => {
    reading ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
        reading = 0;
        readProjects().catch(complain);
        return GLib.SOURCE_REMOVE;
    });
});

const known = readProjects().then(catchUp).catch(complain);
known.then(tidy).catch(complain).then(rescue).catch(complain);
// Before the projects are known, nobody can say where a note is. And if something can't be
// done, the window has to hear it: somebody has typed these words.
const orders = {
    look, fresh, read, keep, make, move, bin, unbin, add, find, record, about,
    stop: () => talk?.stop(),
    drop: () => talk?.drop(),
    done: id => name(id, (shelf, one) => shelf.done(one)),
    name: (id, { words }) => name(id, (shelf, one) => shelf.rename(one, words)),
};
await hear(Object.fromEntries(Object.entries(orders).map(([what, work]) => [what, async (value, all) => {
    await known;
    try {
        await work(value, all);
    } catch (error) {
        const why = Disk.isFull(error) ? "full" : Disk.isLocked(error) ? "locked" : error.message;
        if (why === error.message)
            complain(error);
        say({ wrong: what, why, on: value, tag: all.tag });
    }
}])), async () => {
    // What somebody said or typed a moment ago still goes to its note, and to the drive.
    talk?.stop();
    await recorded;
    await turn(() => {});
    for (const [row, one] of alone)
        await write(row, one).catch(complain);
    await Promise.all([...shelves.values()].map(shelf => shelf.couch?.meet()));
});
