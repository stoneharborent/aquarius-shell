// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// couch.js: the notes of a project whose drive isn't always there
// =============================================================================
// A part of worker.js. The project lives on a drive, the drive is on the desk, and
// somebody sits on the couch and has a thought. So this computer keeps a copy of the
// notes, and we always work with the copy. As soon as the drive is there, both sides are
// brought together, by the rules in both.js:
//
//   ~/.local/state/miracleos/notes/3f2a90c1b7d4/
//     index.json      what both had the last time, and what was thrown away here since then
//     before/         how a note was that has been changed here since then
//     files/          the copy. It has the same folders as the project, so that a link to
//                     ../Stills/Tower.jpg leads to a picture here, too
//
// Pictures and sounds that a note shows are copied as well, if they aren't too large. A clip
// stays on the drive.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { complain } from "../talk.js";
import * as Disk from "./disk.js";

const { both, note, turn, join, folderOf, nameOf } = Disk;
export const COPIES = join(GLib.get_user_state_dir(), "miracleos/notes");
const SMALL = 20 * 1000 * 1000, ROOM = 300 * 1000 * 1000;   // one picture, and all of a project

// Where drives that can be unplugged appear, and shares on the network.
const DRIVES = GLib.getenv("MIRACLEOS_DRIVES") ?? "/run/media/[^/]+";
const AWAY = new RegExp(`^(?:${DRIVES}|/media/[^/]+|/(?:var/)?mnt|/run/user/\\d+/gvfs)/([^/]+)`);
export const driveOf = path => AWAY.exec(path)?.[1] ?? "";
// Two drives can have the same name. This is what tells them apart, or "" if nobody knows.
function markOf(path) {
    try {
        const mount = Gio.File.new_for_path(path).find_enclosing_mount(null);
        return mount.get_volume()?.get_uuid() ?? mount.get_uuid() ?? "";
    } catch {
        return "";
    }
}

export class Couch {
    // `different(moved)` is called when a note here is another one than before.
    constructor(root, spare, different) {
        Disk.onDrives.add(root);
        const home = join(COPIES, GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, root, -1).slice(0, 12));
        Object.assign(this, { root, spare, different, home, files: join(home, "files"), state: "here", wrong: "", timer: 0, due: 0, meeting: null, again: false, isLeaving: false, isSwept: false, isListed: false, isSilent: false, isOver: false, tries: 0 });
        this.here = new Disk.Folder(join(this.files, "Notes"));
        this.there = new Disk.Folder(join(root, "Notes"));
        this.index = { root, drive: "", had: {}, gone: [], files: {} };
        try {
            Object.assign(this.index, JSON.parse(new TextDecoder().decode(GLib.file_get_contents(join(home, "index.json"))[1])));
        } catch {
            // The first time. If it is broken, both sides are compared word for word.
        }
    }
    save() {
        GLib.mkdir_with_parents(this.home, 0o700);
        // All of it or nothing, and it has to be on the disk before something is removed.
        GLib.file_set_contents_full(join(this.home, "index.json"), new TextEncoder().encode(JSON.stringify(this.index)), GLib.FileSetContentsFlags.CONSISTENT | GLib.FileSetContentsFlags.DURABLE, 0o600);
    }
    // How long no project has needed this copy, in days.
    unused(isUsed) {
        const since = isUsed ? 0 : this.index.unused || Date.now();
        if (since !== (this.index.unused ?? 0)) {
            this.index.unused = since;
            this.save();
        }
        return since === 0 ? 0 : (Date.now() - since) / 86400000;
    }
    // How many notes here are others than on the drive. One with another name counts once.
    waiting() {
        const { had, gone } = this.index, changed = [...this.here.notes].filter(([name, one]) => had[name] !== one.print).map(([, one]) => one.print);
        return changed.length + gone.filter(name => !this.here.notes.has(name) && !changed.includes(had[name])).length;
    }
    place() {
        return { folder: this.there.path, drive: driveOf(this.root), state: this.state, waiting: this.waiting(), wrong: this.wrong };
    }

    // --- what a shelf tells ----------------------------------------------------------------------
    // Before a note is changed here. `now` is how it is, or null if it is new.
    async before(name, now) {
        if (now && this.index.had[name] === now.print)
            await Disk.carry(join(this.here.path, name), this.old(name), false);
    }
    // Before a note goes away here. Says whether the drive is here and has all of it.
    async goes(name, now) {
        if (this.index.had[name] === undefined)
            return false;
        if (!this.index.gone.includes(name))
            this.index.gone.push(name);
        this.save();
        return this.state === "here" && this.index.had[name] === now.print && !await this.isAway() && (await Disk.read(join(this.there.path, name)))?.print === now.print;
    }
    isBack(name) {
        const at = this.index.gone.indexOf(name);
        if (at >= 0)
            this.index.gone.splice(at, 1);
    }
    old(name) {
        return join(this.home, "before", name);
    }
    // Large files go to the drive at once, if it is here.
    async homeFor(size) {
        return size > SMALL && this.state === "here" && !await this.isAway() ? this.there.path : undefined;
    }
    // Something that we have just put there ourselves.
    got(name, size) {
        this.there.files.set(name, { size, stamp: "" });
    }
    soon(time = 800) {
        const due = Date.now() + time;
        if (this.isOver || this.timer && this.due <= due)
            return;
        if (this.timer)
            GLib.source_remove(this.timer);
        this.due = due;
        this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, time, () => {
            this.timer = 0;
            this.meet().catch(complain);
            return GLib.SOURCE_REMOVE;
        });
    }
    // The drive wants to go, and it can't while a picture is copied from it.
    letGo() {
        this.isLeaving = true;
        GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 10, () => {
            this.isLeaving = false;
            return GLib.SOURCE_REMOVE;
        });
    }
    stop() {
        this.isOver = true;
        this.there.unwatch();
        if (this.timer)
            GLib.source_remove(this.timer);
        this.timer = 0;
    }

    // --- bringing both together --------------------------------------------------------------------
    // Only one at a time. Whoever asks meanwhile gets what comes after it.
    async meet() {
        this.again = true;
        this.meeting ||= (async () => {
            try {
                for (let n = 0; this.again && n < 8; n++) {
                    this.again = false;
                    await this.attended(this.once());
                }
                // Somebody writes there all the time. Then we come back later, and later.
                this.tries = this.again ? this.tries + 1 : 0;
                if (this.again)
                    this.soon(Math.min(5000 * 4 ** (this.tries - 1), 3600000));
            } finally {
                this.meeting = null;
            }
        })();
        await this.meeting;
    }
    // A slow drive may take its time. But then it has to say now and again that it is still there, or
    // everybody hears that it isn't.
    async attended(work) {
        const isOver = work.then(() => true, () => true);
        while (!await Disk.inTime(isOver)) {
            if (await this.isAway()) {
                this.different([]);
                break;
            }
        }
        await work;
    }
    // A drive that says nothing for three seconds counts as away, until it does.
    async isAway() {
        if (!this.isSilent) {
            const asked = Disk.ask(this.root), answer = await Disk.inTime(asked);
            if (answer?.isFolder)
                return false;
            if (answer === undefined) {
                this.isSilent = true;
                asked.then(() => {
                    this.isSilent = false;
                    this.soon(0);
                });
            }
        }
        this.state = "away";
        this.there.unwatch();
        return true;
    }
    async once() {
        this.wrong = "";
        // The computer went off in the middle of it, some time ago.
        if (!this.isSwept) {
            this.isSwept = true;
            await turn(() => Disk.sweep(this.home, name => name.startsWith("index.json.")));
        }
        if (await this.isAway())
            return this.different([]);
        try {
            // This may take a while on a slow drive, so nobody waits for it.
            await this.there.look(true);
        } catch (error) {
            if (!await this.isAway())
                this.wrong = error.message;
            return this.different([]);
        }
        // Pulled out in the middle of it: then what is missing says nothing.
        if (await this.isAway())
            return this.different([]);
        this.isListed = true;
        const drive = markOf(this.root);
        // Another drive with the same name, maybe an older copy. What we know about the first one
        // doesn't count for it.
        if (drive !== "" && this.index.drive !== "" && drive !== this.index.drive)
            Object.assign(this.index, { had: {}, gone: [], files: {} });
        this.index.drive = drive || this.index.drive;
        this.state = Disk.isOpen(this.root) && (!Disk.isFolder(this.there.path) || Disk.isOpen(this.there.path)) ? "here" : "locked";
        if (!this.there.isWatched)
            this.there.watch(() => this.soon(50));
        try {
            await turn(() => this.here.look());
            await this.giveFiles();
            const prints = side => Object.fromEntries([...side.notes].map(([name, one]) => [name, one.print])), moved = [];
            await turn(() => this.sameNames(prints(this.here), prints(this.there), moved));
            const here = prints(this.here), there = prints(this.there);
            for (const { name, way } of both.between(this.index.had, here, there, this.index.gone)) {
                if (way === "same")
                    this.has(name, here[name]);
                else if (way === "forget")
                    this.forget(name);
                else
                    await turn(() => this.step(name, way, here[name], there[name], moved));
            }
            this.different(moved);
            await this.takeFiles();
            // Nothing waits any more, so nobody needs to know how a note was before.
            await turn(() => this.waiting() === 0 ? Disk.eraseAll(join(this.home, "before")) : undefined);
        } catch (error) {
            if (Disk.isLate(error))
                this.again = true;
            else if (Disk.isFull(error))
                this.wrong = "full";
            else if (Disk.isLocked(error))
                this.state = "locked";
            else if (!await this.isAway())
                throw error;
        } finally {
            this.save();
            this.different([]);
        }
    }
    // One that only has another name gets that on the other side as well.
    async sameNames(here, there, moved) {
        const { had, gone } = this.index, move = async (side, [from, to]) => {
            if (await this.isAway() || (await Disk.read(join(side.path, from)))?.print !== had[from] || !Disk.isFree(join(side.path, from), join(side.path, to)))
                return;
            await Disk.move(join(side.path, from), join(side.path, to));
            side.notes.delete(from);
            await this.see(to);
            await this.see(from);
            this.index.had[to] = had[from];
            this.forget(from);
            if (side === this.here)
                moved.push([from, to]);
        };
        for (const pair of both.renamed(had, there, here))
            await move(this.here, pair);
        for (const pair of both.renamed(had, here, there))
            if (gone.includes(pair[0]) && this.state === "here")
                await move(this.there, pair);
    }
    has(name, print) {
        this.index.had[name] = print;
        this.isBack(name);
        Disk.erase(this.old(name)).catch(() => {});
    }
    forget(name) {
        delete this.index.had[name];
        this.isBack(name);
        Disk.erase(this.old(name)).catch(() => {});
    }
    async see(name) {
        for (const side of [this.here, this.there]) {
            const now = await Disk.read(join(side.path, name));
            // Some drives also give out "Tower.md" if somebody asks for "tower.md".
            const isOther = !side.notes.has(name) && [...side.notes.keys()].some(one => Disk.alike(one) === Disk.alike(name));
            if (now && !(isOther && side === this.there))
                side.notes.set(name, now);
            else
                side.notes.delete(name);
        }
        return [this.here.notes.get(name)?.print, this.there.notes.get(name)?.print];
    }
    // One note. `h` and `t` are what both sides had when this was decided.
    async step(name, way, h, t, moved) {
        if (await this.isAway())
            return;
        const here = join(this.here.path, name), there = join(this.there.path, name), now = await this.see(name);
        if (now[0] !== h || now[1] !== t || await this.isAway()) {
            this.again = true;          // somebody was faster
            return;
        }
        if (way === "drop") {
            await Disk.bin(here, this.spare);
            this.here.notes.delete(name);
            this.forget(name);
        } else if (way === "take") {
            await Disk.carry(there, here, h === undefined, this.here.notes.get(name)?.stamp);
            this.has(name, t);
        } else if (way === "both") {
            // First everything from there comes here. After that only this side has something new.
            const mine = this.here.notes.get(name), theirs = this.there.notes.get(name), old = await Disk.read(this.old(name));
            const text = both.together(old && old.print === this.index.had[name] ? old.text : undefined, mine.text, theirs.text);
            if (text === null) {
                const inside = folderOf(name), twin = await Disk.freeIn([join(this.here.path, inside), join(this.there.path, inside)], `${note.stemOf(name)}.conflict.md`);
                await Disk.carry(there, join(this.here.path, inside, twin), true);
            } else if (text !== mine.text) {
                await Disk.write(here, text, mine);
            }
            await Disk.carry(there, this.old(name), false);
            this.index.had[name] = t;
            this.again = true;
        } else if (this.state === "locked") {
            return;                     // it can only be read, so this waits
        } else if (way === "bin") {
            await Disk.bin(there, this.spare);
            this.there.notes.delete(name);
            this.forget(name);
        } else {
            try {
                await Disk.carry(here, there, t === undefined, this.there.notes.get(name)?.stamp);
                this.has(name, h);
            } catch (error) {
                if (!Disk.isTaken(error))
                    throw error;
                // The drive takes another name for the same, "tower.md" and "Tower.md".
                const inside = folderOf(name), free = await Disk.freeIn([join(this.here.path, inside), join(this.there.path, inside)], nameOf(name));
                moved.push([name, join(inside, await Disk.move(here, join(this.here.path, inside, free)))]);
                this.forget(name);
                this.again = true;
            }
        }
        await this.see(name);
    }

    // --- pictures and sounds --------------------------------------------------------------------------
    // What was added here while the drive was away. It goes first, so that no note over there
    // shows something that isn't there.
    async giveFiles() {
        if (this.state !== "here")
            return;
        for (const [name, { size }] of this.here.files) {
            const way = join("Notes", name), here = join(this.here.path, name), there = join(this.there.path, name);
            if (this.index.files[way] !== undefined)
                continue;
            if (!await Disk.ask(there)) {
                await Disk.copy(here, folderOf(there), nameOf(there));
                await Disk.down(there);
                this.got(name, size);
            } else if (!await Disk.areSame(here, there)) {
                // Another picture has the same name over there. Ours gets a new one, and the notes
                // that show it have to know.
                const free = await Disk.freeIn([folderOf(here), folderOf(there)], nameOf(name)), to = join(folderOf(name), free);
                await turn(async () => {
                    await Disk.move(here, join(this.here.path, to));
                    for (const [from, one] of [...this.here.notes]) {
                        const inside = join(this.here.path, folderOf(from));
                        const text = note.relink(one.text, target => GLib.canonicalize_filename(target, inside) === here ? Disk.wayTo(join(this.here.path, to), inside) : undefined);
                        if (text === one.text)
                            continue;
                        await this.before(from, one);
                        await Disk.write(join(this.here.path, from), text, one, one.changed);
                    }
                    await this.here.look();
                });
                this.again = true;
                continue;
            }
            this.index.files[way] = size;
            // A clip doesn't stay here.
            if (size > SMALL)
                await Disk.erase(here);
        }
    }
    // What the notes show, the newest note first, as long as there is room.
    async takeFiles() {
        const wanted = new Map(), inside = path => path.slice(this.root.length + 1);
        for (const [name, one] of [...this.here.notes].sort(([, a], [, b]) => b.changed - a.changed)) {
            const { images, audios } = note.about(one.text, name, Disk.kindOf);
            for (const target of [...images, ...audios]) {
                const path = this.find(name, target), size = path === "" ? -1 : (await Disk.ask(path))?.size ?? -1;
                if (size >= 0 && size <= SMALL)
                    wanted.set(inside(path), size);
            }
        }
        if (this.state === "away")
            return;                     // then this isn't all of it
        let room = ROOM;
        for (const [way, size] of wanted) {
            room -= size;
            const here = join(this.files, way), had = Disk.sizeOf(here);
            if (room < 0 || this.isLeaving)
                break;
            if (had === size && this.index.files[way] === size)
                continue;
            if (had >= 0)
                await Disk.erase(here);
            await Disk.copy(join(this.root, way), folderOf(here), nameOf(here));
            this.index.files[way] = size;
        }
        // Nobody shows these any more, and the drive has them.
        for (const way of Object.keys(this.index.files)) {
            if (wanted.has(way) || !await Disk.ask(join(this.root, way)))
                continue;
            await Disk.erase(join(this.files, way));
            delete this.index.files[way];
        }
    }
    // Where a file is over there that a note names, or "". What lies with the notes is in our
    // list. For the others this only says where it should be, because we would have to ask the drive.
    find(name, target) {
        if (/^[a-z][a-z0-9+.-]+:/i.test(target) || this.state === "away")
            return "";
        const path = GLib.canonicalize_filename(target.replace(/^\/+/, ""), join(this.there.path, folderOf(name)));
        if (Disk.isIn(path, this.there.path) ? !this.isListed || this.there.files.has(path.slice(this.there.path.length + 1)) : Disk.isIn(path, this.root))
            return path;
        const last = target.includes("/") ? undefined : [...this.there.files.keys()].find(file => nameOf(file).toLowerCase() === target.toLowerCase());
        return last === undefined ? "" : join(this.there.path, last);
    }
}
