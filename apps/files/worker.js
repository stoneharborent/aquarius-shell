// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// worker.js: the helper of Files, that does everything with files and drives
// =============================================================================
// One for all windows of Files. Worker.qml starts it (gjs -m worker.js) and talks
// with it, see talk.js. What a file looks like is written in folders.js.
//
//   hears {"look": folder} {"leave": folder}        begin and stop telling about it
//         {"inside": folder} {"outside": folder}    the same for the folders in it
//         {"about": [file]}                         pictures and lengths, please
//         {"large": path, "real", "changed"}        a sharp picture of the one that is looked at
//         {"facts": path, "real"} {"sum": [path], "away": [file], "tag"} {"used": path, "in": folder}
//         {"apps": path, "real"} {"open": [path], "app"} {"always": type, "app"}
//         {"peek": path, "stays", "tag"} {"unpeek": true}    a quick look, and the end of it
//         {"copy": [path], "to", "twin": "%1 copy"} {"move": [path], "to"} {"drop": [path], "to", "twin"}
//         {"pulled": true}                          files hang from the mouse, false: no longer
//         {"trash": [path], "sure"} {"delete": [path]} {"empty": true} {"bring": [path]}
//         {"make": name, "in", "tag"} {"makeAll": folder, "names", "tag"}
//         {"rename": path, "name", "tag"} {"zip": [path], "in", "name"}
//         {"stop": job} {"answer": job, "how": "skip" "both" "replace" "stop", "all"}
//         {"back": "undo" or "redo"}
//         {"find": text, "in", "hidden"}            "" ends it
//         {"mount": drive} {"eject": drive}
//         {"tool": "ready" or "card", "files": [path]}
//         {"keep": [file], "here", "opens"}         of Miracle Drive: bring them here, or let them go
//         {"added": path, "id"}                     on which device something came into it
//         {"stop": "fetch"}                         nothing more has to come
//
//   says  {"list": folder, files, more, odd, wrong} {"changed": folder, files, gone}
//         {"inside": folder, rows: [{ name, path, count }], wrong}
//         {"places": { home, own: { documents, ... }, drives, bin }} {"can": { zip, ready }}
//         {"about": path, changed, picture, seconds, more, again} {"large": path, changed, picture}
//         {"facts": path, ...} {"sum": tag, size, files, folders, far: { files, bytes }}
//         {"used": path, in: [name]} {"apps": path, type, first, usual, all, more} {"closed": path}
//         {"step": "left" "right" "up" "down" "open" "rename" "trash", tag}   what the quick look wants
//         {"unseen": path, why: "large" "far" "app"}   why there is no quick look
//         {"job": {...}} {"ask": {...}} {"cannot": [path], number, word, first, away, main} {"past": { undo, redo }}
//         {"made": path, tag} {"renamed": [from, to], tag} {"taken": name, tag}
//         {"found": text, in, files, done}
//         {"mounted": drive, folder} {"unplug": drive} {"wrong": what, why, drive}
//         {"start": [word], app}                    a program, please, in a place of its own
//         {"cloud": {...}} {"marks": folder, of: { name: mark }}   Miracle Drive, see cloud.js
//         {"added": path, device, at} {"ready": path} {"leaves": [path], ...}    and keep.js
//
// A file that is only in Miracle Drive is one like all others, with `away` and `id`: what the
// service there knows it by.
//
// When the window goes away, a job that is running stops at once. The window
// stays alive in the background until all of them are done.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import GObject from "gi://GObject";

import { keepLengths } from "../pictures.js";
import { complain, hear, later, say, wait } from "../talk.js";
import * as About from "./about.js";
import * as Cloud from "./cloud.js";
import * as Edits from "./edits.js";
import * as Folders from "./folders.js";
import * as Jobs from "./jobs.js";
import * as Keep from "./keep.js";

// How much is in all of these, and `far` is what of that is only in Miracle Drive. Only the
// last question counts.
let summing = null;
async function sum(paths, away, tag) {
    summing?.cancel();
    const stop = summing = new Gio.Cancellable(), LINKS = Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS;
    const far = { files: 0, bytes: 0 }, addFar = some => {
        far.files += some?.files ?? 0;
        far.bytes += some?.bytes ?? 0;
    };
    let size = 0, files = 0, folders = 0;
    const add = async (file, info) => {
        if (info.get_file_type() !== Gio.FileType.DIRECTORY) {
            files++;
            size += info.get_size();
            return;
        }
        folders++;
        try {
            for await (const some of Folders.children(file, "standard::name,standard::type,standard::size", stop, LINKS))
                for (const one of some)
                    await add(file.get_child(one.get_name()), one);
        } catch (error) {
            if (Folders.isStopped(error))
                throw error;
        }
    };
    try {
        for (const file of paths.map(Folders.fileOf)) {
            const info = await later(file, "query_info_async", "standard::name,standard::type,standard::size", LINKS, GLib.PRIORITY_LOW, stop);
            await add(file, info);
            if (info.get_file_type() === Gio.FileType.DIRECTORY)
                addFar((await Cloud.folder(Folders.pathOf(file)))?.notHere);
        }
        for (const one of away)
            addFar(one.folder ? one.holds ?? (await Cloud.folder(one.path))?.notHere : { files: 1, bytes: one.size });
        if (!stop.is_cancelled())
            say({ sum: tag, size: size + far.bytes, files: files + far.files, folders, far });
    } catch {
        // Somebody chose something else, or it is gone.
    }
}

// A drive with a password: the engine asks for it, in the same window as always.
const Asker = GObject.registerClass(class Asker extends Gio.MountOperation {
    async pass(method, types, values) {
        try {
            const [code, more] = (await later(Gio.DBus.session, "call", "org.gtk.MountOperationHandler", "/org/gtk/MountOperationHandler", "org.gtk.MountOperationHandler",
                method, new GLib.Variant(types, values), null, Gio.DBusCallFlags.NONE, 600000, null)).recursiveUnpack();
            if (code === 0 && method === "AskPassword") {
                this.set_password(more.password ?? "");
                this.set_password_save(more.password_save ?? Gio.PasswordSave.NEVER);
            } else if (code === 0) {
                this.set_choice(more.choice ?? 0);
            }
            this.reply(code === 0 ? Gio.MountOperationResult.HANDLED : Gio.MountOperationResult.ABORTED);
        } catch {
            this.reply(Gio.MountOperationResult.UNHANDLED);
        }
    }
    vfunc_ask_password(message, user, domain, flags) {
        this.pass("AskPassword", "(sssssu)", ["miracleos-files", message, "drive-harddisk", user ?? "", domain ?? "", flags]);
    }
    vfunc_ask_question(message, choices) {
        this.pass("AskQuestion", "(sssas)", ["miracleos-files", message, "drive-harddisk", choices]);
    }
});
const whyNot = error => error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.BUSY) ? "busy" : error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.FAILED_HANDLED) ? "" : error.message;

async function mount(id) {
    const volume = Folders.volumeOf(id), drive = Folders.told(id);
    try {
        if (!volume.get_mount())
            await later(volume, "mount", Gio.MountMountFlags.NONE, new Asker(), null);
        say({ mounted: id, folder: volume.get_mount().get_root().get_path() });
    } catch (error) {
        say({ wrong: "mount", why: whyNot(error), drive });
    }
}
// Everything that still has to be written goes to the drive first. After that it
// can be unplugged.
async function eject(id) {
    const one = Folders.mountOf(id), drive = Folders.told(id);
    if (!one)
        return;
    const folder = one.get_root().get_path(), machine = one.get_drive();
    if (Jobs.uses(folder)) {
        say({ wrong: "eject", why: "job", drive });
        return;
    }
    About.letGo(folder).catch(complain);
    try {
        // Files itself may still be reading a clip there. That is over in a moment.
        for (let tries = 1; ; tries++) {
            try {
                await later(one, one.can_eject() ? "eject_with_operation" : "unmount_with_operation", Gio.MountUnmountFlags.NONE, new Asker(), null);
                break;
            } catch (error) {
                if (whyNot(error) !== "busy" || tries === 8)
                    throw error;
                await wait(500);
            }
        }
        if (machine?.can_stop() && !machine.get_volumes().some(volume => volume.get_mount()))
            await later(machine, "stop", Gio.MountUnmountFlags.NONE, new Asker(), null).catch(() => {});
        say({ unplug: drive });
    } catch (error) {
        say({ wrong: "eject", why: whyNot(error), drive });
    }
}

// Let go with the mouse, and then Control means a copy. Who presses it on the way is
// only heard by the engine: an app isn't told about keys during a drag. So the engine is
// asked all the time while files hang from the mouse. Asking after they were let go is too
// late, because most people let go of the key in the same moment.
let pulls = 0, control = false;
async function holdsControl() {
    const [found] = (await later(Gio.DBus.session, "call", "org.gnome.Shell", "/io/github/stoneharborent/Miracle/Pictures",
        "io.github.stoneharborent.Miracle.Pictures", "Under", null, null, Gio.DBusCallFlags.NO_AUTO_START, 1000, null)).deepUnpack();
    return JSON.parse(found).control === true;
}
async function pulled(along) {
    const pull = ++pulls;
    control = false;
    try {
        while (along && pull === pulls) {
            const held = await holdsControl();
            if (pull === pulls)
                control = held;
            await wait(100);
        }
    } catch {
        // Another desktop than ours doesn't tell.
    }
}
async function drop(paths, to, twin) {
    const copying = control || await holdsControl().catch(() => false);
    await (copying ? Jobs.transfer("copy", paths, to, twin) : Jobs.drop(paths, to));
}

// Clips that can be edited at once, and whole camera cards. Both tell how far
// they are in the bar.
const INGEST = GLib.find_program_in_path("aq-ingest");
function tool(which, files) {
    if (INGEST)
        say({ start: [INGEST, ...which === "card" ? ["offload", "--notify"] : ["--notify"], ...files], app: "aq-ingest" });
}

say({ can: { zip: Jobs.packs, ready: INGEST !== null } });
Jobs.tidy();
About.tidy().catch(complain);
Folders.drives.connect("mount-added", () => Jobs.tidy());
Folders.tellPlaces();
Cloud.begin();
await hear({
    look: folder => Folders.look(folder),
    leave: folder => Folders.leave(folder),
    inside: folder => Folders.inside(folder),
    outside: folder => Folders.outside(folder),
    about: files => About.about(files),
    large: (path, all) => About.large({ path, ...all }),
    facts: (path, all) => About.facts({ path, ...all }),
    added: (path, all) => About.added(path, all.id),
    sum: (paths, all) => sum(paths, all.away ?? [], all.tag),
    used: (path, all) => Edits.used(path, all.in),
    apps: (path, all) => About.apps(path, all.real),
    open: (paths, all) => About.open(paths, all.app),
    always: (type, all) => About.always(type, all.app),
    peek: (path, all) => About.peek({ path, ...all }),
    unpeek: () => About.unpeek(),
    copy: (paths, all) => Jobs.transfer("copy", paths, all.to, all.twin),
    move: (paths, all) => Jobs.transfer("move", paths, all.to),
    pulled: along => pulled(along),
    drop: (paths, all) => drop(paths, all.to, all.twin),
    trash: (paths, all) => Jobs.trash(paths, all.sure === true),
    delete: paths => Jobs.remove(paths),
    empty: () => Jobs.empty(),
    bring: paths => Jobs.bring(paths),
    make: (name, all) => Jobs.make(name, all.in, all.tag),
    makeAll: (folder, all) => Jobs.makeAll(folder, all.names, all.tag),
    rename: (path, all) => Jobs.rename(path, all.name, all.tag),
    zip: (paths, all) => Jobs.pack(paths, all.in, all.name),
    keep: (files, all) => all.here ? Keep.bring(files, all.opens) : Keep.letGo(files),
    stop: job => typeof job === "number" ? Jobs.stop(job) : Keep.stop(job),
    answer: (job, all) => Jobs.answer(job, all.how, all.all),
    back: way => Jobs.goBack(way),
    find: (text, all) => Folders.find(text, all.in, all.hidden),
    mount: drive => mount(drive),
    eject: drive => eject(drive),
    tool: (which, all) => tool(which, all.files),
}, async () => {
    Jobs.stopAll();
    keepLengths();
});
