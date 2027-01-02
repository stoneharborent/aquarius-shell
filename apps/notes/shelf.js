// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// shelf.js: the notes of one project, and what somebody does with them
// =============================================================================
// A part of worker.js. A shelf is a folder with notes. If the project lives on a drive
// that can be unplugged, it has a couch as well (couch.js), and then the folder is the
// copy on this computer. Nobody in here has to know more about that.
//
// Everything that changes something is called through turn() in disk.js, one after the
// other.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { driveOf } from "./couch.js";
import * as Disk from "./disk.js";

const { both, note, join, folderOf, nameOf } = Disk;
const LARGE = 200 * 1000 * 1000;        // a clip that isn't copied to a note any more
export const MEDIA = "Media";

// How a note was when somebody read or wrote it last. Another app may write it in the
// meantime, and with this both can become one.
const lately = new Map();
export function remember({ print, text }) {
    lately.delete(print);
    lately.set(print, text);
    if (lately.size > 300)
        lately.delete(lately.keys().next().value);
}

export class Shelf {
    // `root` is the project's folder, "" if it has none.
    constructor(folder, { root = "", couch = null, spare, skip } = {}) {
        Object.assign(this, { folder, root, couch, spare, here: couch?.here ?? new Disk.Folder(folder, skip), known: new Map(), thrown: new Set(), renamed: new Map() });
    }
    path(name) {
        return join(this.folder, name);
    }
    // The name it has now, if it got another one a moment ago.
    nowOf(name) {
        for (let n = 0; n < 20 && !this.here.notes.has(name) && this.renamed.has(name); n++)
            name = this.renamed.get(name);
        return name;
    }

    // --- what is there -----------------------------------------------------------------------
    // Gives [[from, to]] for those that only got another name.
    async look() {
        const before = new Map([...this.here.notes].map(([name, one]) => [name, one.print])), { changed, gone } = await this.here.look(), moved = [];
        for (const name of changed) {
            this.known.delete(name);
            this.isHere(name);
        }
        for (const old of gone) {
            const now = changed.filter(name => !before.has(name) && this.here.notes.get(name)?.print === before.get(old));
            if (now.length === 1) {
                this.renamed.set(old, now[0]);
                moved.push([old, now[0]]);
            }
            this.known.delete(old);
        }
        return moved;
    }
    // Whatever happened to one of this name before.
    isHere(name) {
        this.thrown.delete(name);
        this.renamed.delete(name);
    }
    // What we know about one: see about() in note.js. `ours` says that its file is called like
    // its first words, so it gets another name when they change.
    about(name) {
        const one = this.here.notes.get(name), known = this.known.get(name);
        if (known?.print === one.print)
            return known;
        const facts = { print: one.print, ...note.about(one.text, "", Disk.kindOf) }, stem = note.stemOf(name);
        facts.ours = known?.ours ?? note.isMade(stem, facts.title || facts.first);
        // A name that somebody gave to the file is a title.
        if (!facts.ours && facts.title === "")
            facts.title = stem;
        this.known.set(name, facts);
        return facts;
    }
    // After we have changed one ourselves.
    async again(name) {
        const now = await Disk.read(this.path(name));
        if (now)
            this.here.notes.set(name, now);
        else
            this.here.notes.delete(name);
        return now;
    }
    // Where a file is that a note names, or "" if it can't be reached now. Nobody asks a drive here
    // whether it really has it, so whoever wants to see it may still find nothing.
    fileOf(name, target) {
        const orNone = path => driveOf(path) !== "" || Disk.isThere(path) ? path : "";
        if (/^file:/i.test(target))
            return orNone(Gio.File.new_for_uri(target).get_path() ?? "");
        const here = GLib.canonicalize_filename(target.replace(/^\/+/, ""), join(this.folder, folderOf(name)));
        if (Disk.isThere(here))
            return here;
        // Obsidian only writes the name down, wherever the file is.
        const file = target.includes("/") ? undefined : [...this.here.files.keys()].find(one => nameOf(one).toLowerCase() === target.toLowerCase());
        return file !== undefined ? join(this.folder, file) : this.couch?.find(name, target) || (target.startsWith("/") ? orNone(target) : "");
    }
    // Other notes that have a link to this one.
    pointers(name) {
        const isIt = (from, link) => {
            if (link.far || link.target === "")
                return false;
            const target = link.target.replace(/\.md$/i, "").toLowerCase(), wanted = name.replace(/\.md$/i, "").toLowerCase();
            if (link.wiki && !target.includes("/"))
                return target === nameOf(wanted);
            return target === wanted || GLib.canonicalize_filename(target, `/${folderOf(from).toLowerCase()}`) === `/${wanted}`;
        };
        return [...this.here.notes].filter(([from, one]) => from !== name && note.linksIn(one.text).some(link => isIt(from, link))).map(([from]) => from)
            .map(from => ({ from, isIt: (target, wiki) => isIt(from, { target, wiki, far: false }) }));
    }

    // --- changing one -----------------------------------------------------------------------------
    async read(name) {
        const one = await this.again(this.nowOf(name));
        if (one)
            remember(one);
        return one;
    }
    // Writes what somebody typed. `was` is the print of the note they had before them. Gives
    // { name, print, text, twin }: `text` if it is another one now, because somebody else
    // changed it as well, and `twin` is the note with their words, if one can't hold both.
    keep(name, words, was) {
        return Disk.inPeace(() => this.keepNow(name, words, was));
    }
    async keepNow(name, words, was) {
        let to = this.nowOf(name);
        const now = await Disk.read(this.path(to));
        if (!now && this.thrown.has(to))
            return null;                // it was thrown away, and this is from a moment before
        let text = words, twin = "";
        if (now && now.text !== words && now.print !== was) {
            const one = both.together(lately.get(was), words, now.text);
            if (one === null) {
                twin = join(folderOf(to), `${note.stemOf(to)}.conflict.md`);
                twin = join(folderOf(to), await Disk.create(join(this.folder, folderOf(to)), nameOf(twin), now.text, now, now.changed));
                await this.again(twin);
            }
            text = one ?? words;
        }
        if (text !== now?.text) {
            await this.couch?.before(to, now);
            if (now)
                await Disk.write(this.path(to), text, now);
            else
                to = join(folderOf(to), await Disk.create(join(this.folder, folderOf(to)), nameOf(to), text));
        }
        // What is in the file now counts, so its words belong to its print.
        const one = await this.wrote(to);
        return { name: to, print: one.print, twin, ...one.text !== words && { text: one.text } };
    }
    async wrote(name) {
        const one = await this.again(name);
        if (!one)
            throw new Disk.Late(`somebody else has just taken ${name} away`);
        remember(one);
        this.isHere(name);
        this.couch?.isBack(name);
        this.couch?.soon();
        return one;
    }
    // A new one, called like its first words. `moment` is for one that has none, only a picture.
    async make(words, moment) {
        const facts = note.about(words, "", Disk.kindOf), first = facts.title || facts.first, stem = first === "" ? moment : note.nameFor(first);
        const name = await Disk.create(this.folder, `${stem}.md`, words), { print } = await this.wrote(name);
        this.known.delete(name);
        this.about(name);
        return { name, print };
    }
    // A note that has exactly these words, if they are any: { name, print }.
    same(words) {
        const [name, one] = words?.trim() ? [...this.here.notes].find(([, one]) => one.text === words) ?? [] : [];
        if (!one)
            return undefined;
        remember(one);
        return { name, print: one.print };
    }
    // Somebody has left a note. If its file was called like its first words, and they are others
    // now, it gets a new name. Not if another note has a link to it.
    async done(name) {
        const now = this.nowOf(name), one = this.here.notes.get(now), facts = one && this.about(now), first = facts?.title || facts?.first || "";
        if (!facts?.ours || first === "" || note.isMade(note.stemOf(now), first) || this.pointers(now).length > 0)
            return [now, now];
        return this.rename(now, first);
    }
    // Another name, by hand. The links to it go along.
    async rename(name, words) {
        const from = this.nowOf(name), others = this.pointers(from), one = await Disk.read(this.path(from)), wish = `${note.nameFor(words)}.md`;
        if (!one || wish === nameOf(from))
            return [from, from];
        await this.couch?.goes(from, one);
        const to = join(folderOf(from), await Disk.move(this.path(from), join(this.folder, folderOf(from), wish)));
        this.here.notes.delete(from);
        this.known.delete(from);
        this.renamed.set(from, to);
        await this.wrote(to);
        const stem = note.stemOf(to);
        for (const { from: other, isIt } of others)
            await Disk.inPeace(() => this.relink(other, (target, wiki) => !isIt(target, wiki) ? undefined : wiki ? join(folderOf(target), stem) : join(folderOf(target), `${stem}.md`)));
        return [from, to];
    }
    async relink(name, change) {
        const old = await Disk.read(this.path(name)), text = old ? note.relink(old.text, change) : "";
        if (!old || text === old.text)
            return;
        await this.couch?.before(name, old);
        await Disk.write(this.path(name), text, old, old.changed);
        await this.wrote(name);
    }
    // Gives what is needed to bring them back, and `asked` is what each was called just now.
    async bin(names) {
        const out = [];
        for (const asked of names) {
            const name = this.nowOf(asked), one = await Disk.read(this.path(name));
            if (!one)
                continue;
            const isSafe = await this.couch?.goes(name, one);
            // If the drive is here and has all of it, it goes to the Trash from there.
            await (isSafe ? Disk.erase(this.path(name)) : Disk.bin(this.path(name), this.spare));
            this.here.notes.delete(name);
            this.known.delete(name);
            this.thrown.add(name);
            out.push({ name, asked, ...one });
            this.couch?.soon();
        }
        return out;
    }
    // It lives in another project now.
    async leaves(name, one) {
        await this.couch?.goes(name, one);
        await Disk.erase(this.path(name));
        this.here.notes.delete(name);
        this.known.delete(name);
        this.thrown.add(name);
        this.couch?.soon();
    }
    async unbin(all) {
        const names = [];
        for (const one of all) {
            const name = join(folderOf(one.name), await Disk.create(join(this.folder, folderOf(one.name)), nameOf(one.name), one.text, one, one.changed));
            await this.wrote(name);
            names.push(name);
        }
        return names;
    }

    // --- pictures, sounds and clips ----------------------------------------------------------------------
    // Gives how each of them is written in this note: [{ row, target, path, kind, linked }]. What lies in
    // the project's folder stays where it is, everything else is copied to the note. Only what is
    // very large is just linked.
    async add(paths, name = "") {
        const out = [], inside = folderOf(this.nowOf(name)), home = this.couch ? this.couch.there.path : this.folder;
        for (const path of paths) {
            const size = (await Disk.ask(path))?.size ?? -1, one = { path, kind: Disk.kindOf(path), linked: false };
            if (size < 0)
                continue;
            let target = `file://${path}`;
            if (this.root !== "" && Disk.isIn(path, this.root))
                target = Disk.wayTo(path, join(home, inside));
            else if (Disk.isIn(path, this.folder))
                target = Disk.wayTo(path, join(this.folder, inside));
            else if (size > LARGE)
                one.linked = true;
            else
                target = Disk.wayTo(join(this.folder, MEDIA, await this.put(path, size)), join(this.folder, inside));
            out.push({ row: note.show(target), target, ...one });
        }
        return out;
    }
    // Into the folder for them. The same one isn't kept twice.
    async put(path, size) {
        const home = await this.couch?.homeFor(size), folder = join(home ?? this.folder, MEDIA), twin = join(folder, nameOf(path));
        if (await Disk.areSame(path, twin))
            return nameOf(path);
        const name = await Disk.copy(path, folder);
        if (home)
            this.couch.got(join(MEDIA, name), size);
        this.couch?.soon();
        return name;
    }
    // A recording of ours. It goes to the note's other sounds, and nothing stays where it was.
    async take(path, name = "") {
        const size = Disk.sizeOf(path), home = await this.couch?.homeFor(size);
        let folder = join(home ?? this.folder, MEDIA), file;
        try {
            file = await Disk.bring(path, folder);
            if (home)
                this.couch.got(join(MEDIA, file), size);
        } catch (error) {
            if (!home)
                throw error;
            // The drive can't have it now. It waits on this computer then, like everything else.
            folder = join(this.folder, MEDIA);
            file = await Disk.bring(path, folder);
        }
        this.couch?.soon();
        const target = Disk.wayTo(join(this.folder, MEDIA, file), join(this.folder, folderOf(this.nowOf(name))));
        return { row: note.show(target), target, path: join(folder, file), kind: Disk.kindOf(file), linked: false };
    }
}
