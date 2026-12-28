// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// edits.js: which edits a clip is used in
// =============================================================================
// A part of worker.js. It looks for the name of the clip in the projects of our
// Editor, and in the edits that other apps saved in the folder of the project.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { later, run, say } from "../talk.js";
import { HOME, children, isStopped } from "./folders.js";

const EDITS = /\.(fcpxml|xml|otio|edl|kdenlive|mlt|osp|xges)$/i;
const MOST = 3;                         // more names don't tell anybody more

async function textOf(path, stop) {
    try {
        return new TextDecoder().decode((await later(Gio.File.new_for_path(path), "load_contents_async", stop))[1]);
    } catch (error) {
        if (isStopped(error))
            throw error;
        return "";
    }
}
async function jsonOf(path, stop) {
    try {
        return JSON.parse(await textOf(path, stop));
    } catch (error) {
        if (isStopped(error))
            throw error;
        return null;
    }
}

// In our Editor. Its files can be somewhere else, and older ones are no database.
async function inEditor(ways, stop) {
    const own = `${HOME}/.openchatcut`, chosen = (await jsonOf(`${own}/data-dir.json`, stop))?.dataDir;
    const root = typeof chosen === "string" && chosen !== "" ? chosen.replace(/^~(?=\/|$)/, HOME) : own, store = `${root}/project-store-v1`;
    if (GLib.file_test(`${store}.sqlite3`, GLib.FileTest.EXISTS))
        return (await run(["python3", "-I", GLib.filename_from_uri(import.meta.url.replace(/\.js$/, ".py"))[0], `${store}.sqlite3`, ...ways])).split("\n").filter(name => name !== "");
    const all = await jsonOf(`${store}/projects.json`, stop), out = [];
    for (const one of (Array.isArray(all) ? all : []).filter(one => one?.id && !one.deletedAt).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))) {
        const text = await textOf(`${store}/${encodeURIComponent(`project:${one.id}`)}.json`, stop);
        if (ways.some(way => text.includes(way)))
            out.push(one.name);
    }
    return out;
}
// The edits somebody saved in this folder, the newest first.
async function saved(folder, stop) {
    const out = [], line = [folder];
    for (let seen = 0; line.length > 0 && seen < 400; seen++) {
        const here = line.shift();
        try {
            for await (const some of children(Gio.File.new_for_path(here), "standard::name,standard::type,standard::size,time::modified", stop, Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS)) {
                for (const info of some) {
                    const name = info.get_name(), path = `${here}/${name}`;
                    if (info.get_file_type() === Gio.FileType.DIRECTORY && !name.startsWith("."))
                        line.push(path);
                    else if (EDITS.test(name) && info.get_size() < 60e6)
                        out.push({ path, name: name.replace(/\.[^.]+$/, ""), changed: info.get_modification_date_time()?.to_unix() ?? 0 });
                }
            }
        } catch (error) {
            if (isStopped(error))
                throw error;            // a folder that is closed for us holds nothing for us
        }
    }
    return out.sort((a, b) => b.changed - a.changed).slice(0, 40);
}

let looking = null;
export async function used(path, folder) {
    looking?.cancel();
    const stop = looking = new Gio.Cancellable(), name = GLib.path_get_basename(path);
    // Every way it can be written in there.
    const ways = [...new Set([name, encodeURIComponent(name), encodeURI(name), name.replace(/&/g, "&amp;")])];
    try {
        const found = await inEditor(ways, stop).catch(error => isStopped(error) ? Promise.reject(error) : []);
        for (const one of folder && found.length < MOST ? await saved(folder, stop) : []) {
            if (found.length >= MOST)
                break;
            const text = await textOf(one.path, stop);
            if (ways.some(way => text.includes(way)))
                found.push(one.name);
        }
        if (!stop.is_cancelled())
            say({ used: path, in: [...new Set(found)].slice(0, MOST) });
    } catch {
        // Somebody chose something else.
    }
}
