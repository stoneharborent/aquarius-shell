// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// drive-door.js: the way into Miracle Drive, where nobody is signed in yet
// =============================================================================
// There are two ways in. One is an email with its password. The other is a code that a phone
// reads: somebody says yes there, and nothing has to be typed here. Whoever has no account
// yet can ask for one, and the owner of the Drive says yes to that first.
//
// All of it is done by the service (see apps/cloud.js), which goes on asking even when nobody
// looks. This brings it together for the page that shows it: it starts the service, finds the
// Drive at home, and gets a new code when the old one is over. drive.js passes on what door()
// gives:
//
//   drives   [{ name, server }], those at home, or null until it has looked
//   drive    the one that this is about, or null
//   canAsk   false if that one is too old for codes and new accounts
//   code     what the phone gets, "" while there is nothing
//   ask      null, or { state, email, why }. With an email it is about a new account. `state` is
//            "waiting", "away" (the Drive doesn't answer right now), "no", "over" (nobody has
//            answered, only about an account: a code that is over gets a new one), or "failed"
//            (somebody said yes, and still it didn't work, or the Drive gives no code right now)
//   isStuck  the service doesn't start
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import * as Cloud from "../apps/cloud.js";
import { complain, run } from "../apps/talk.js";

const SOON = Number(GLib.getenv("MIRACLE_DRIVE_SOON") ?? 4000);

let changed = () => {};
let drives = null;
let drive = null;
let tooOld = "";                        // the one that can't be asked
let refusal = null;                     // why there is no code of which one: { server, state, why }
let tries = 0;                          // how often the service was started, and isn't there
let isBusy = false;
let isDue = false;
let isAlone = false;
let notBefore = 0;                      // when the next code may be asked for
let timer = 0;

// Also when somebody was signed in, and the Drive doesn't take that any more.
const isShut = () => !Cloud.status?.signedIn || Cloud.status.mustSignIn;

export function door() {
    if (!isShut())
        return null;
    const ask = Cloud.status?.ask ?? null, isOurs = ask !== null && (ask.email !== null || ask.server === drive?.server && ask.state !== "over");
    const why = isOurs ? ask : refusal?.server === drive?.server ? refusal : null;
    return { drives, drive, canAsk: drive === null || drive.server !== tooOld, isStuck: tries > 3,
        code: isOurs && ["waiting", "away"].includes(ask.state) ? ask.link : "",
        ask: why && { state: why.state, email: why.email ?? null, why: why.why } };
}
export function begin(tell) {
    changed = tell;
    go();
}

// --- what comes next --------------------------------------------------------------------------
// Whenever something is different, this looks what is still missing, and gets that.
export async function go() {
    if (timer)
        GLib.source_remove(timer);
    timer = 0;
    if (!isShut()) {
        drives = drive = refusal = null;
        return;
    }
    isDue = true;
    if (isBusy || isAlone)
        return;
    isBusy = true;
    let next = 0;
    while (isDue && isShut() && !isAlone) {
        isDue = false;
        try {
            next = await step();
        } catch (error) {
            // With a number it is the service or the Drive that said no, and they may do better later.
            if (!error.status)
                complain(error);
            next = error.status === 502 ? SOON : 4 * SOON;
        }
    }
    isBusy = false;
    changed();
    if (next > 0)
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, next, () => {
            timer = 0;
            go();
            return GLib.SOURCE_REMOVE;
        });
}
// Gives back when to look again, or 0 if it goes on by itself as soon as something happens.
async function step() {
    const { status } = Cloud;
    if (!status) {
        tries++;
        await run(["systemctl", "--user", "start", "aquarius-sync.service"], 30);
        return SOON;
    }
    tries = 0;
    const { ask } = status, known = ask?.email ? ask.server : status.mustSignIn ? status.server : "";
    if (!drive && known !== "") {
        drive = await at(known) ?? { name: /^https?:\/\/(\[[^\]]+\]|[^/:]+)/.exec(known)?.[1] ?? known, server: known };
    } else if (!drive) {
        await look();
        if (!drive)
            return SOON;
    }
    changed();
    if (ask?.email || tooOld === drive.server || ask?.server === drive.server && ask.state !== "over")
        return 0;
    const wait = notBefore - now();
    if (wait > 0)
        return Math.ceil(wait);
    await getCode();
    return 0;
}
async function at(address) {
    const [one] = await Cloud.ask("GET", `/nearby?at=${encodeURIComponent(address)}`);
    return one ?? null;
}
const join = (some, more) => [...some, ...more.filter(one => !some.some(other => other.server === one.server))];
async function look(isMore = false) {
    const found = await Cloud.ask("GET", "/nearby");
    // One of which somebody has typed the address isn't at home, and still it is on the list.
    // And with `isMore` somebody reads that list, so everything stays in its place.
    drives = isMore ? join(drives ?? [], found) : join(found, drive ? [drive] : []);
    drive ??= drives[0] ?? null;
}
const now = () => GLib.get_monotonic_time() / 1000;
async function getCode() {
    const { server } = drive;
    try {
        await Cloud.ask("POST", "/ask", { server, name: await nameOf(), choose: true });
        refusal = null;
        // What the service says about it may still be on its way.
        notBefore = now() + SOON / 2;
    } catch (error) {
        notBefore = now() + (error.status === 502 ? SOON : 4 * SOON);
        if (error.status === 501) {
            tooOld = server;
            return;
        }
        if (error.status)
            refusal = { server, state: error.status === 502 ? "away" : "failed", why: error.message };
        throw error;
    }
}

// The service has one question at a time, the last one that it was given. So while this asks,
// go() must not find that there is none, and get a code instead.
async function alone(work) {
    isAlone = true;
    try {
        await work();
        notBefore = Math.max(notBefore, now() + SOON / 2);
    } finally {
        isAlone = false;
        go();
    }
}

// What this computer is called on the list of somebody's devices. As long as nobody has given
// it a name it is called like every other one, and then the name on the box says more.
let name = "";
async function nameOf() {
    if (name !== "")
        return name;
    const read = path => {
        try {
            return new TextDecoder().decode(Gio.File.new_for_path(path).load_contents(null)[1]);
        } catch {
            return "";
        }
    };
    const given = (await run(["hostnamectl", "--pretty"])).trim(), own = GLib.get_host_name().replace(/\..*/, "");
    const isNew = ["localhost", "fedora", /^DEFAULT_HOSTNAME="?([^"\n]*)/m.exec(read("/etc/os-release"))?.[1]].includes(own);
    const box = /^(?:Apple )?([^(\0]+)/.exec(read("/proc/device-tree/model"))?.[1].trim() ?? "";
    return name = given || isNew && box || own;
}

// --- what somebody does there -------------------------------------------------------------------
export const orders = {
    // Another one of `drives`, or the one at an address that somebody typed.
    pick(server) {
        drive = drives?.find(one => one.server === server) ?? drive;
        notBefore = 0;
        changed();
        go();
    },
    async find(typed) {
        const one = await at(typed);
        if (!one)
            throw Object.assign(new Error("There is no Miracle Drive at that address."), { status: 404 });
        drives = join(drives ?? [], [one]);
        orders.pick(one.server);
    },
    // "more" is for one that has just been switched on.
    async look(which) {
        await look(which === "more");
        changed();
    },
    async enter({ email, password }) {
        await alone(async () => Cloud.ask("POST", "/login", { server: drive.server, email, password, name: await nameOf(), choose: true }));
    },
    async join({ email, password }) {
        await alone(async () => Cloud.ask("POST", "/ask", { server: drive.server, name: await nameOf(), account: { email, password }, choose: true }));
    },
    // Nobody wants that account any more.
    async leave() {
        await Cloud.ask("POST", "/ask/stop", {});
    },
    // After a no.
    async again() {
        await alone(getCode);
    },
    // On the owner's computer: whether somebody gets an account.
    async answer(id, { yes }) {
        await Cloud.ask("POST", "/asks/answer", { id, yes });
    },
};
