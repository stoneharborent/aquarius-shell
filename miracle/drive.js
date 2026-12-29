// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// drive.js: what the page "Miracle Drive" shows, and does
// =============================================================================
// Drive.qml runs it only while somebody looks at that page. It asks the service that
// keeps the folders the same on all devices, see apps/cloud.js.
//
//   says  {"now": { state, lost, disk, email, server, device, mustChoose, room, own, items,
//                   noRoom, place: { path, name, inside, disk, isUsual }, move, door, asks }}
//               state is one of "none" (no service here), "out" (nobody has signed in), "listing",
//               or what trouble() in cloud.js says. For room, own and items see drive-plan.js.
//               `place` is where it lives: the folder, its name, the one around it ("" is the home
//               folder), and the drive. `move` is { to, disk, isUsual, phase, part, canStop }
//               while it moves. `door` is there as long as somebody has to sign in, see
//               drive-door.js, and `asks` on the owner's computer: [{ id, email, device }], who
//               wants an account
//         {"picture": id, path}             what a folder looks like
//         {"places": [{ path, name, free, isNow }]}   where it could live. The first is the usual
//               one. None of them is now if the Drive isn't where it was: then it can come there again
//         {"plan": { picked, disk, action, isSame, bytes, free, notes }}   what would come of that
//         {"done": what, stays: [name]}     `stays`: what isn't in the Drive at all, and so can't go
//         {"wrong": what, "why", code}      both with the name of the order. `code` is as in HTTP
//   hears {"keep": id, "on": bool}          a switch. It counts a moment after the last one
//         {"rest": id}                      of one that stays in part: all of it
//         {"choose": true}                  the first choice is made
//         {"places": true} {"check": place} {"move": place, "action"} {"stay": true}
//         {"signOut": true}
//         {"enter": { email, password }} {"join": { email, password }}   sign in, or ask for an
//               account. {"leave": true}: nobody wants that any more
//         {"look": true} {"pick": server} {"find": address}   another Drive
//         {"again": true}                   another code, after somebody said no
//         {"answer": id, "yes": bool}       whether somebody gets an account
//
// Closing stdin ends it, but not before what was switched has been told to the service.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import * as Cloud from "../apps/cloud.js";
import { changedOf, keepLengths, pictureOf, typeOf } from "../apps/pictures.js";
import { complain, hear, run, say, script } from "../apps/talk.js";
import * as Door from "./drive-door.js";

const here = import.meta.url.replace(/[^/]+$/, "");
const plan = script(`${here}drive-plan.js`, ["wanted"]);
const { sortKey } = script(`${here}../apps/files/plan.js`, ["sortKey"]);
const HOME = GLib.get_home_dir();
// Somebody tries what fits, and nothing may be fetched or go away for that yet.
const PATIENCE = Number(GLib.getenv("MIRACLE_DRIVE_PATIENCE") ?? 3000);

let choice = null;                      // what there is to choose from, as the service said it last
let own = -1;                           // how much the other files in the home folder take
let wishes = {};                        // { id: on }: switched, and not on record there yet
const handed = new Map();               // the same, for what it has been asked for already

// --- telling ---------------------------------------------------------------------------------
let told = "";
function tell() {
    const { status } = Cloud, trouble = Cloud.trouble(), now = { ...trouble, own, door: Door.door() ?? undefined };
    if (!status) {
        now.state = "none";
    } else if (!status.signedIn) {
        now.state = "out";
    } else {
        const { email, server, device, location, move, noRoom } = status, { path, drive } = location, inside = GLib.path_get_dirname(path);
        Object.assign(now, { email, server, device, noRoom: noRoom?.bytes ?? 0, mustChoose: status.mustChoose, asks: (status.asks ?? []).map(({ id, account, device: from }) => ({ id, email: account.email, device: from.name })), place: { path, name: GLib.path_get_basename(path), inside: inside === HOME ? "" : GLib.path_get_basename(inside), disk: drive ?? "", isUsual: location.isDefault } });
        if (move)
            now.move = { to: move.to, disk: diskOf(move.to), isUsual: move.to === location.defaultPath, phase: move.phase, part: move.totalBytes > 0 ? move.doneBytes / move.totalBytes : 0, canStop: move.canCancel && !move.cancelling };
        if (choice) {
            const { room } = choice;
            Object.assign(now, { items: plan.wanted(choice, wishes), room: room && { total: room.totalBytes, free: room.freeBytes, keep: room.reserveBytes } });
        }
        if (now.state === "" && !choice?.isListed)
            now.state = "listing";
    }
    if (told !== (told = JSON.stringify(now)))
        say({ now });
}
const diskOf = path => /^\/run\/media\/[^/]+\/([^/]+)/.exec(path)?.[1] ?? "";

// The newest answer counts, in whatever order they come.
let asking = 0, taken = 0;
function take(number, found) {
    if (number <= taken)
        return;
    // In the order that they have in Files.
    found?.items.sort((one, other) => sortKey(one.name) < sortKey(other.name) ? -1 : 1);
    [taken, choice] = [number, found];
}
async function look() {
    const mine = ++asking, { status } = Cloud;
    let found = null;
    if (status?.signedIn && status.state !== "moving" && status.location.available) {
        try {
            found = await Cloud.ask("GET", "/choice");
        } catch (error) {
            if (!error.status)
                return;                 // it is just being started again
        }
    }
    take(mine, found);
    tell();
    draw().catch(complain);
    // In a new account there is nothing yet, so nobody has to be asked what of it stays.
    if (choice?.mustChoose && choice.isListed && choice.items.length === 0)
        await Cloud.ask("POST", "/choice", { everything: true });
}
Cloud.listen({
    status: () => {
        tell();
        Door.go();
    },
    different: isNew => {
        look().catch(complain);
        if (isNew)
            measure().catch(complain);
    },
    notice: ({ kind, text }) => {
        if (kind === "error" && moving)
            say({ wrong: "move", why: ours(text), code: 0 });
        moving = false;
    },
});

// The service's own words, with the name that it has here. A folder that is called that stays.
const ours = text => text.replace(/(?<![“/])Aquarius Drive(?!”)/g, "Miracle Drive");

// --- what else takes room -------------------------------------------------------------------------
// The visible things in the home folder, without the Drive's own. It is counted again each time
// that somebody opens the page, and until then the last number counts. Whatever is hidden there
// belongs to apps and games.
const kept = Gio.File.new_for_path(`${GLib.get_user_cache_dir()}/miracleos/drive.json`);
let counted = "";
async function measure() {
    const root = Cloud.status?.signedIn && Cloud.status.location.available ? Cloud.status.root : "";
    if (root === "" || root === counted)
        return;
    counted = root;
    // On another disk there is nothing of the home folder.
    const [, one, other] = (await run(["df", "--output=source", "--", HOME, root])).split("\n");
    if (!one || one !== other) {
        own = -1;
        return tell();
    }
    try {
        ({ own } = JSON.parse(new TextDecoder().decode(kept.load_contents(null)[1])));
        tell();
    } catch {
        // The first time there is nothing yet.
    }
    const all = [...Gio.File.new_for_path(HOME).enumerate_children("standard::name", Gio.FileQueryInfoFlags.NONE, null)].map(info => `${HOME}/${info.get_name()}`).filter(path => !path.startsWith(`${HOME}/.`) && path !== root);
    const words = all.length === 0 ? "0" : await run(["sh", "-c", 'nice -n 19 ionice -c 3 du -sxc -B1 "$@"; true', "sh", `--exclude=${root.replace(/[\\*?[]/g, "\\$&")}`, "--", ...all], 300);
    if (words === "")
        return;
    own = Number(/(\d+)\D*$/.exec(words)[1]);
    tell();
    GLib.mkdir_with_parents(kept.get_parent().get_path(), 0o700);
    kept.replace_contents(JSON.stringify({ own }), null, false, Gio.FileCreateFlags.PRIVATE, null);
}

// --- what the folders look like -----------------------------------------------------------------------
// One after the other. For one without a picture it is looked again when there is more in it.
const pictures = new Map();             // id: how much was in it, or -1 once there is a picture
let drawing = false;
async function draw() {
    if (drawing)
        return;
    drawing = true;
    for (let one; one = choice?.items.find(({ id, bytes }) => ![-1, bytes].includes(pictures.get(id)));) {
        pictures.set(one.id, one.bytes);
        try {
            const { item } = await Cloud.ask("GET", `/cover?id=${one.id}`), path = item && await pictureOf(shownBy(item));
            if (path) {
                pictures.set(one.id, -1);
                say({ picture: one.id, path });
            }
        } catch {
            // It can't be reached now, or has just gone.
        }
    }
    drawing = false;
}
function shownBy({ id, path, sizeBytes, modifiedMs, changedMs }) {
    const by = { from: path, type: typeOf(path) };
    return modifiedMs !== null ? { ...by, when: changedOf(path) } : { ...by, when: Math.floor((changedMs ?? 0) / 1000), id, size: sizeBytes };
}

// --- what stays here --------------------------------------------------------------------------------------
let timer = 0;
function keep(id, on, isAll = false) {
    const was = choice && plan.wanted(choice, {}).find(one => one.id === id);
    if (!was)
        return;
    // Back to how it was, unless the service has been told already.
    if (on === was.on && !isAll && !handed.has(id))
        delete wishes[id];
    else
        wishes[id] = on;
    tell();
    if (timer)
        GLib.source_remove(timer);
    timer = choice.mustChoose ? 0 : GLib.timeout_add(GLib.PRIORITY_DEFAULT, PATIENCE, () => {
        timer = 0;
        send().catch(complain);
        return GLib.SOURCE_REMOVE;
    });
}
async function send() {
    const known = new Set(choice?.items.map(one => one.id)), sent = Object.entries(wishes).filter(([id, on]) => known.has(id) && handed.get(id) !== on), stays = [];
    if (sent.length === 0)
        return;
    sent.forEach(([id, on]) => handed.set(id, on));
    await doing("keep", async () => {
        // What goes makes room for what comes.
        for (const on of [false, true]) {
            const ids = sent.filter(one => one[1] === on).map(([id]) => id);
            if (ids.length > 0)
                stays.push(...(await Cloud.ask("POST", "/keep", { ids, keep: on })).stays);
        }
        return { stays: stays.map(one => GLib.path_get_basename(one.path)) };
    });
    await settle(() => {
        for (const [id, on] of sent) {
            // What was switched again in the meantime has a turn of its own.
            if (wishes[id] === on)
                delete wishes[id];
            if (handed.get(id) === on)
                handed.delete(id);
        }
    });
}
async function choose() {
    const items = plan.wanted(choice, wishes), ids = items.filter(one => one.on).map(one => one.id);
    await doing("choose", async () => ({ stays: (await Cloud.ask("POST", "/choice", ids.length === items.length ? { everything: true } : { keep: ids })).stays.map(one => GLib.path_get_basename(one.path)) }));
    await settle(() => wishes = {});
}
// The switches don't jump back while the service's new answer is on its way.
async function settle(forget) {
    const mine = ++asking;
    try {
        take(mine, await Cloud.ask("GET", "/choice"));
    } catch {
        // Then it is asked again soon.
    }
    forget();
    tell();
}
async function doing(what, work) {
    try {
        say({ done: what, ...await work() });
    } catch (error) {
        say({ wrong: what, why: ours(error.message), code: error.status ?? 0 });
    }
}

// --- where it lives ------------------------------------------------------------------------------------------
let moving = false;
async function places() {
    const { path, defaultPath, available } = Cloud.status.location, drives = await Cloud.ask("GET", "/external");
    const free = place => {
        try {
            return Number(Gio.File.new_for_path(place).query_filesystem_info("filesystem::free", null).get_attribute_uint64("filesystem::free"));
        } catch {
            return -1;
        }
    };
    say({ places: [{ path: defaultPath, name: "", free: free(HOME) }, ...drives.map(one => ({ path: one.path, name: one.name, free: one.freeBytes ?? -1 }))].map(one => ({ ...one, isNow: available && `${path}/`.startsWith(`${one.path}/`) })) });
}
async function check(picked) {
    const { drive, action, sameDisk, neededBytes, freeBytes, warnings } = await Cloud.ask("POST", "/location/check", { path: picked });
    say({ plan: { picked, disk: drive ?? "", action, isSame: sameDisk, bytes: neededBytes, free: freeBytes, notes: warnings.map(ours) } });
    return {};
}
async function move(picked, action) {
    moving = true;
    await Cloud.ask("POST", "/location/change", { path: picked, action });
    return {};
}

Cloud.begin();
// Where nobody has signed in yet no service runs, and that is said too.
Cloud.started.then(() => {
    tell();
    Door.begin(tell);
});
await hear({
    keep: (id, all) => keep(id, all.on),
    rest: id => keep(id, true, true),
    choose: () => choose(),
    places: () => places(),
    check: path => doing("check", () => check(path)),
    move: (path, all) => doing("move", () => move(path, all.action)),
    stay: () => doing("stay", () => Cloud.ask("POST", "/location/cancel").then(() => ({}))),
    signOut: () => doing("signOut", () => Cloud.ask("POST", "/logout").then(() => ({}))),
    ...Object.fromEntries(Object.entries(Door.orders).map(([what, does]) => [what, (value, all) => doing(what, async () => await does(value, all))])),
}, async () => {
    if (timer)
        await send();
    keepLengths();
});
