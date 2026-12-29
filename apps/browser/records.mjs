// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// records.mjs: the same tabs, favorites and history on every device
// =============================================================================
// The Linux side of Browse. The iPhone and the Mac follow the same contract, and it
// stands in the repository aquarius-browser: docs/specs/2026-12-06-box-sync.md, §2 to
// §4. So nothing in here can be changed on this side alone.
//
// Everything that is synced is a record: { id, type, fields, stamps, deletedAt }, with
// the time of the last change beside every field. Nothing in here knows Firefox; it
// also runs in tests/browser-tests.mjs.
// =============================================================================

export const DEFAULT_GROUP = "00000000-0000-0000-0000-000000000001";
export const PRIVATE_GROUP = "00000000-0000-0000-0000-000000000002";     // never leaves this computer
export const SETTINGS = "5e771465-0000-4000-8000-000000000001";
const NEVER = "0001-01-01T00:00:00.000Z";    // older than every change, but still a time

const time = stamp => stamp ? Date.parse(stamp) : -Infinity;
const newest = record => Math.max(-Infinity, ...Object.values(record.stamps).map(time));
export const changedAt = record => record.deletedAt ? time(record.deletedAt) : newest(record);
export const tombstone = (id, type, deletedAt) => ({ id, type, fields: {}, stamps: {}, deletedAt });

export function same(one, other) {
    const flat = record => JSON.stringify([record.type, record.deletedAt ?? null, Object.entries(record.fields).sort(), Object.entries(record.stamps).map(([name, stamp]) => [name, time(stamp)]).sort()]);
    return flat(one) === flat(other);
}

// --- two devices changed the same thing (§2.2) ---------------------------------------
// Field by field the later one wins, and with a tie what is here stays. Something that
// was deleted only comes back when it was changed after that.
export function merge(here, there) {
    if (here.deletedAt && there.deletedAt)
        return tombstone(here.id, here.type, time(here.deletedAt) >= time(there.deletedAt) ? here.deletedAt : there.deletedAt);
    if (here.deletedAt)
        return time(here.deletedAt) >= newest(there) ? here : there;
    if (there.deletedAt)
        return time(there.deletedAt) > newest(here) ? there : here;
    const both = { ...here, fields: { ...here.fields }, stamps: { ...here.stamps } };
    for (const [name, value] of Object.entries(there.fields)) {
        const mine = here.stamps[name], theirs = there.stamps[name];
        if (!(name in here.fields) || time(theirs) > time(mine)) {
            both.fields[name] = value;
            both.stamps[name] = (time(mine) > time(theirs) ? mine : theirs) ?? NEVER;
        }
    }
    return both;
}

// --- what this device knows -------------------------------------------------------------
// Groups, tabs, favorites and settings, with when each was changed. What is deleted is
// remembered too, otherwise another device would bring it back.
export class Book {
    constructor(records = []) {
        this.records = new Map(records.map(record => [record.id, record]));
    }
    all(type) {
        return [...this.records.values()].filter(record => record.type === type && !record.deletedAt);
    }
    // How it looks in the browser now: { id: fields } for everything of this type. Only what
    // is different gets the time of now. Gives back what that was.
    note(type, items, now) {
        const changed = [];
        const keep = record => {
            this.records.set(record.id, record);
            changed.push(record);
        };
        for (const [id, all] of Object.entries(items)) {
            const fields = Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined));
            const old = this.records.get(id), known = old && !old.deletedAt ? old : { fields: {}, stamps: {} };
            const names = Object.keys(fields).filter(name => fields[name] !== known.fields[name]);
            if (names.length > 0)
                keep({ id, type, fields: { ...fields }, stamps: { ...known.stamps, ...Object.fromEntries(names.map(name => [name, now])) }, deletedAt: null });
        }
        for (const record of this.all(type))
            if (!(record.id in items))
                keep(tombstone(record.id, type, now));
        return changed;
    }
    // What came from another device. Gives back what is different here now.
    absorb(records) {
        const changed = [];
        for (const there of records) {
            const here = this.records.get(there.id), both = here ? merge(here, there) : there;
            if (!here || !same(here, both)) {
                this.records.set(there.id, both);
                changed.push(both);
            }
        }
        return changed;
    }
    since(moment) {
        return [...this.records.values()].filter(record => changedAt(record) > time(moment));
    }
    // The box forgets what was deleted after 90 days (§3), so nobody asks for it any more.
    prune(now) {
        for (const [id, record] of this.records)
            if (record.deletedAt && time(record.deletedAt) < time(now) - 90 * 86400000)
                this.records.delete(id);
    }
    toJSON() {
        return [...this.records.values()];
    }
}

// --- groups, tabs and favorites ------------------------------------------------------------
// The order of everything, after somebody moved a few of them. `rows` are the ids as they
// stand on the screen, and `order` has more than those: pages that nobody looks at here
// keep their place. A new one goes beside the one it was opened from.
export function weave(order, rows) {
    const out = [...order];
    for (const row of rows) {
        const known = row.filter(id => out.includes(id)), places = known.map(id => out.indexOf(id)).sort((a, b) => a - b);
        known.forEach((id, at) => out[places[at]] = id);
        row.forEach((id, at) => {
            if (out.includes(id))
                return;
            const next = out.indexOf(row.slice(at).find(other => out.includes(other)));
            out.splice(at > 0 ? out.indexOf(row[at - 1]) + 1 : next < 0 ? out.length : next, 0, id);
        });
    }
    return out;
}
const place = record => Number.parseInt(record.fields.order, 10) || (record.fields.order === "0" ? 0 : Infinity);
const inOrder = records => records.sort((a, b) => place(a) === place(b) ? 0 : place(a) - place(b));
export const idsOf = (book, type) => inOrder(book.all(type)).map(({ id }) => id);
// Only these can be opened on another device. An address that comes from one is never
// anything else either, like a piece of a program.
export const isWeb = address => /^https?:/i.test(address) && URL.canParse(address);

// The browser says { groups: [{ id, name }], tabs: [{ id, group, url, title, seen }],
// favorites: [{ id, title, url }] }, each in their order. Private never gets in here.
const items = (list, fields) => Object.fromEntries(list.map((one, at) => [one.id, { ...fields(one), order: String(at) }]));
export function noteGroups(book, groups, now) {
    return book.note("TabGroup", items(groups.filter(group => group.id !== PRIVATE_GROUP), group => ({ name: group.name })), now);
}
function noteTabs(book, tabs, now) {
    return book.note("Tab", items(tabs.filter(tab => tab.group !== PRIVATE_GROUP), tab => ({ groupID: tab.group, title: tab.title, ...tab.url && { url: tab.url }, ...tab.seen && { lastViewed: tab.seen } })), now);
}
export function noteSession(book, { groups, tabs, favorites }, now) {
    return [
        ...noteGroups(book, groups, now),
        ...noteTabs(book, tabs, now),
        ...book.note("Favorite", items(favorites, favorite => ({ title: favorite.title, url: favorite.url })), now),
    ];
}
// All pages of one group go into another one, and then it is gone.
export function joinGroups(book, from, to, now) {
    const { groups, tabs } = sessionOf(book);
    return [
        ...noteTabs(book, tabs.map(tab => tab.group === from ? { ...tab, group: to } : tab), now),
        ...noteGroups(book, groups.filter(({ id }) => id !== from && book.records.has(id)), now),
    ];
}
// The other way round. The first group is always there, and a tab whose group is gone moves
// into it. Two devices that added the same favorite only show it once.
export function sessionOf(book) {
    const groups = inOrder(book.all("TabGroup")).map(record => ({ id: record.id, name: record.fields.name ?? "Group" }));
    if (!groups.some(group => group.id === DEFAULT_GROUP))
        groups.unshift({ id: DEFAULT_GROUP, name: "Tabs" });
    const known = new Set(groups.map(group => group.id)), seen = new Set();
    return {
        groups,
        tabs: inOrder(book.all("Tab")).map(({ id, fields }) => {
            const group = String(fields.groupID).toLowerCase();
            return { id, group: known.has(group) ? group : DEFAULT_GROUP, url: fields.url ?? "", title: fields.title ?? "", seen: fields.lastViewed ?? "" };
        }),
        favorites: inOrder(book.all("Favorite")).filter(({ fields }) => {
            const key = String(fields.url ?? "").toLowerCase(), first = key !== "" && !seen.has(key);
            seen.add(key);
            return first;
        }).map(({ id, fields }) => ({ id, title: fields.title || (URL.canParse(fields.url) ? new URL(fields.url).hostname : fields.url), url: fields.url })),
    };
}

// --- settings ----------------------------------------------------------------------------------
// The same setting can be written in two ways, like a list in another order. Only what it means
// counts as a change, and otherwise the words that are there already stay.
export function meaning(name, text) {
    if (!/Hosts$|^pageZoom$/.test(name))
        return text;
    let value = null;
    try {
        value = JSON.parse(text);
    } catch { }
    if (name !== "pageZoom")
        return JSON.stringify([...new Set((Array.isArray(value) ? value : []).map(host => String(host).toLowerCase()))].sort());
    // From half to three times the size, and a site without a zoom isn't in it.
    const zooms = Object.entries(value ?? {}).map(([host, zoom]) => [host.toLowerCase(), Math.round(Math.min(3, Math.max(.5, Number(zoom) || 1)) * 100) / 100]);
    return JSON.stringify(Object.fromEntries(zooms.filter(([, zoom]) => zoom !== 1).sort()));
}
// `changed` are those somebody changed here. The record only has what was changed somewhere, so
// a new computer takes what the others have and doesn't put its own defaults over it.
export function noteSettings(book, changed, now) {
    const old = book.records.get(SETTINGS)?.fields ?? {};
    const other = Object.entries(changed).filter(([name, text]) => !(name in old) || meaning(name, text) !== meaning(name, old[name]));
    return other.length > 0 ? book.note("Setting", { [SETTINGS]: { ...old, ...Object.fromEntries(other) } }, now) : [];
}

// --- history (§2.1) -------------------------------------------------------------------------------
// The same page on the same day has the same id on every device, whoever saw it first.
export function plainAddress(url) {
    return String(url).replace(/#.*$/, "").replace(/\/$/, "").toLowerCase();
}
export function historyId(url, date) {
    const two = number => String(number).padStart(2, "0");
    return nameId(`${String(date.getFullYear()).padStart(4, "0")}-${two(date.getMonth() + 1)}-${two(date.getDate())}|${plainAddress(url)}`);
}
export function historyRecord({ url, title, visitedAt, visitCount }) {
    const stamp = visitedAt.toISOString(), fields = { url, title, visitedAt: stamp, visitCount: String(visitCount) };
    return { id: historyId(url, visitedAt), type: "History", fields, stamps: Object.fromEntries(Object.keys(fields).map(name => [name, stamp])), deletedAt: null };
}

// An id made from a name (UUID version 5) in the space for addresses.
const SPACE = "6ba7b8119dad11d180b400c04fd430c8";
export function nameId(name) {
    const bytes = sha1([...SPACE.match(/../g).map(pair => Number.parseInt(pair, 16)), ...new TextEncoder().encode(name)]).slice(0, 16);
    bytes[6] = bytes[6] & 0x0f | 0x50;
    bytes[8] = bytes[8] & 0x3f | 0x80;
    return bytes.map(byte => byte.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}
// The browser's own SHA-1 only answers later, and an id is needed at once.
function sha1(bytes) {
    const turn = (word, by) => (word << by | word >>> 32 - by) >>> 0;
    const all = [...bytes, 0x80], bits = bytes.length * 8;
    while (all.length % 64 !== 56)
        all.push(0);
    for (let at = 7; at >= 0; at--)
        all.push(Math.floor(bits / 2 ** (8 * at)) & 0xff);
    const state = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
    for (let block = 0; block < all.length; block += 64) {
        const words = [];
        for (let at = 0; at < 80; at++)
            words.push(at < 16 ? (all[block + at * 4] << 24 | all[block + at * 4 + 1] << 16 | all[block + at * 4 + 2] << 8 | all[block + at * 4 + 3]) >>> 0
                : turn(words[at - 3] ^ words[at - 8] ^ words[at - 14] ^ words[at - 16], 1));
        let [a, b, c, d, e] = state;
        for (let at = 0; at < 80; at++) {
            const [mix, plus] = at < 20 ? [b & c | ~b & d, 0x5a827999] : at < 40 ? [b ^ c ^ d, 0x6ed9eba1] : at < 60 ? [b & c | b & d | c & d, 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
            [a, b, c, d, e] = [(turn(a, 5) + (mix >>> 0) + e + plus + words[at]) >>> 0, a, turn(b, 30), c, d];
        }
        [a, b, c, d, e].forEach((word, at) => state[at] = (state[at] + word) >>> 0);
    }
    return state.flatMap(word => [24, 16, 8, 0].map(by => word >>> by & 0xff));
}

// --- the box (§3) ------------------------------------------------------------------------------------
export class BoxError extends Error {
    constructor(kind, message) {
        super(message);
        this.kind = kind;               // "signed out", "too old", "refused" or "away"
    }
}
export class Box {
    // `fetch` is the browser's own way to the box, and gives up when nobody answers.
    constructor({ server, token }, fetch) {
        Object.assign(this, { server: server.replace(/\/+$/, ""), token, fetch });
    }
    async ask(path, body) {
        let answer, said;
        try {
            answer = await this.fetch(`${this.server}${path}`, { method: body ? "POST" : "GET", ...body && { body: JSON.stringify(body) },
                headers: { Authorization: `Bearer ${this.token}`, ...body && { "Content-Type": "application/json" } } });
            // Somebody else can answer for it, like the sign-in page of a hotel.
            said = answer.ok ? await answer.json() : await answer.json().catch(() => null);
        } catch (error) {
            throw new BoxError("away", error.message);
        }
        if (answer.ok)
            return said;
        throw new BoxError({ 401: "signed out", 410: "too old" }[answer.status] ?? (answer.status < 500 ? "refused" : "away"), said?.error ?? `The box answered ${answer.status}`);
    }
    pull(since, limit) {
        return this.ask(`/browser/records?since=${since}&limit=${limit}`);
    }
    // The box takes no text over 16384 characters, and refuses everything that comes with it.
    // So an address without end stays here and the rest goes on.
    async push(records) {
        const sent = records.filter(record => Object.values(record.fields).every(text => text.length <= 16384))
            .map(({ id, type, fields, stamps, deletedAt }) => ({ id, type, fields, stamps, deletedAt: deletedAt ?? null }));
        return sent.length > 0 ? (await this.ask("/browser/records", { records: sent })).records : [];
    }
}

// --- one round (§4) -----------------------------------------------------------------------------------
// `mine()` gives what the box doesn't have yet, { records, sent }, and `sent()` is told once
// it has all of them. `absorb(records)` takes in what comes, and `save(cursor)` keeps how far
// it is after every page, so that a round that breaks off goes on there.
const MOST = 500;
export async function round({ box, cursor, mine, absorb, save }) {
    const { records, sent } = await mine(), answers = [];
    for (let at = 0; at < records.length; at += MOST)
        answers.push(...await box.push(records.slice(at, at + MOST)));
    await sent();
    if (answers.length > 0)
        await absorb(answers);
    let over = false;
    for (let more = true; more;) {
        let page;
        try {
            page = await box.pull(cursor, MOST);
        } catch (error) {
            // Away for too long: everything once more. But only once: a box that says it again
            // in the middle of that would keep us busy for ever.
            if (error.kind !== "too old" || over)
                throw error;
            over = true;
            cursor = 0;
            continue;
        }
        if (page.records.length > 0)
            await absorb(page.records);
        ({ cursor, more } = page);
        await save(cursor);
    }
}
