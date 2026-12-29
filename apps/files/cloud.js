// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// cloud.js: what Files knows about Miracle Drive
// =============================================================================
// A part of worker.js. The Drive's folder is one like all others, so Files sees for itself
// what lies in it. What it can't see there it asks the service (../cloud.js): what is only
// in Miracle Drive, and how far the files are that are on their way.
//
//   says  {"cloud": { root, state, lost, disk, chooses, waits, rows: [{ id, name, path, here, mark }] }}
//         root is "" when there is nothing to show. For state, lost and disk see trouble().
//         `chooses`: nobody has said yet what stays here. `waits`: somebody wants an account,
//         and its owner hasn't answered. Marks are the service's own: { state, files, doneBytes,
//         totalBytes, holder, reason }.
// =============================================================================
import GLib from "gi://GLib";

import * as Cloud from "../cloud.js";
import { complain, say, wait } from "../talk.js";

export * from "../cloud.js";

Cloud.listen({
    status: (_now, isNew) => {
        if (!isNew)
            tell();
    },
    different: isNew => {
        for (const one of watched) {
            if (isNew)
                one.elsewhere = false;
            again(one).catch(complain);
        }
        locations().catch(complain);
    },
});

// --- folders that somebody looks at --------------------------------------------------------------
const watched = new Set();              // { path, hear, first, elsewhere, asking, again }

// From now on `hear` gets what Miracle Drive knows of this folder, each time that it may be
// different, or null if the folder isn't in it. `first` is over after the first time.
export function watch(path, hear) {
    const one = { path, hear, elsewhere: false, asking: null, again: false };
    watched.add(one);
    one.first = again(one);
    return one;
}
export const unwatch = one => watched.delete(one);
// Over when it is known what Miracle Drive has in this folder. Nobody waits for that longer
// than a moment, and not at all in a folder that isn't in it.
export async function settled(one, most = 300) {
    await Promise.race([Cloud.started, wait(most)]);
    if (Cloud.holds(one.path))
        await Promise.race([one.first, wait(most)]);
}
// Asks right now, and is over when `hear` has got the answer.
export function again(one) {
    one.again = true;
    return one.asking ??= (async () => {
        await null;                     // `asking` is set first
        while (one.again && !one.elsewhere && watched.has(one)) {
            one.again = false;
            const found = await folder(one.path);
            if (found !== undefined && watched.has(one))
                one.hear(found);
            // Most folders have nothing to do with it, and are asked about only once.
            one.elsewhere = found === null && !Cloud.holds(one.path);
        }
        one.asking = null;
    })();
}
// What has these words in its name and isn't on this computer, in this folder and below it. Or
// everywhere, if Miracle Drive lies somewhere in the folder.
export async function search(words, path, isInside) {
    await Cloud.started;
    const found = await folder(path);
    if (!found && !(Cloud.root !== "" && isInside(Cloud.root, path)))
        return [];
    const [word] = [...words].sort((one, other) => other.length - one.length), items = await Cloud.ask("GET", `/search?q=${encodeURIComponent(word)}${found?.id ? `&under=${found.id}` : ""}`);
    // A folder can also be reached through a link, and then its path is another one.
    const own = found?.id ? (await Cloud.ask("GET", `/item?id=${found.id}`)).item.path : Cloud.root, there = found ? found.path : Cloud.root;
    return items.filter(one => one.modifiedMs === null).map(one => ({ ...one, path: `${there}${one.path.slice(own.length)}` }));
}
// What it knows of a folder. Null: the folder isn't in it. Nothing: it can't say right now.
export async function folder(path) {
    await Cloud.started;
    if (Cloud.status?.state === "moving")
        return undefined;
    if (Cloud.root === "" || !path.startsWith("/"))
        return null;
    try {
        const found = await Cloud.ask("GET", `/folder?path=${encodeURIComponent(path)}`);
        return found.isInside ? found : null;
    } catch (error) {
        return error.status === 404 ? null : undefined;
    }
}

// --- its part in the left column --------------------------------------------------------------------
let rows = [], told = "", counting = 0;
async function locations() {
    const mine = ++counting, { status, root } = Cloud;
    if (status?.state === "moving") {
        tell();
        return;                         // nobody can say anything now, and all of it comes along
    }
    let all = [];
    if (root !== "" && status.location.available) {
        try {
            const [items, own] = await Promise.all([Cloud.ask("GET", "/items"), Cloud.ask("GET", "/folder")]), away = new Map(own.away.map(one => [one.id, one]));
            all = items.filter(one => one.kind === "folder").map(({ id, path }) => {
                const far = away.get(id), name = GLib.path_get_basename(path), mark = far ? far.mark : own.marks[name];
                return { id, name, path, here: !far, ...mark && mark.state !== "away" && { mark } };
            });
        } catch (error) {
            if (!error.status)
                return;                 // it is just being started again
        }
    }
    if (mine === counting) {
        rows = all;
        tell();
    }
}
function tell() {
    const { status } = Cloud, there = status?.signedIn === true, cloud = { root: there ? status.root : "", ...Cloud.trouble(),
        chooses: there && status.mustChoose === true, waits: Boolean(status?.ask?.email) && ["waiting", "away"].includes(status.ask.state), rows: there ? rows : [] };
    if (told !== (told = JSON.stringify(cloud)))
        say({ cloud });
}
