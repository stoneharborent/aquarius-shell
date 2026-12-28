// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/browser/records.mjs: do two devices end up with the same?
// =============================================================================
// The examples are those of the iPhone's own tests (aquarius-browser, SyncTests.swift
// and BoxSyncTests.swift), so both sides are held to the same answers.
//
//   node tests/browser-tests.mjs
// =============================================================================
import { createHash } from "node:crypto";
import * as r from "../apps/browser/records.mjs";

let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}
const START = 1800000000000, at = seconds => new Date(START + seconds * 1000).toISOString();
const record = (id, type, fields, stamps = {}) => ({ id, type, fields, stamps, deletedAt: null });

// --- two changes of the same thing ------------------------------------------------------
const both = r.merge(record("g", "TabGroup", { name: "Work", order: "1" }, { name: at(10), order: at(0) }), record("g", "TabGroup", { name: "Old", order: "3" }, { name: at(5), order: at(20) }));
check("field by field the later one wins", [both.fields, both.stamps.order], [{ name: "Work", order: "3" }, at(20)]);
const edited = record("f", "Favorite", { title: "A" }, { title: at(10) }), before = r.tombstone("f", "Favorite", at(5)), after = r.tombstone("f", "Favorite", at(15));
check("deleted, unless it was changed later", [r.merge(edited, before).deletedAt, r.merge(edited, after).deletedAt, r.merge(before, edited).fields.title, r.merge(before, after).deletedAt], [null, at(15), "A", at(15)]);
check("a field that was gone here comes back, with the later time", r.merge(record("t", "Tab", {}, { url: at(10) }), record("t", "Tab", { url: "https://a.b" }, { url: at(5) })), record("t", "Tab", { url: "https://a.b" }, { url: at(10) }));
check("with a tie, what is here stays", r.merge(edited, record("f", "Favorite", { title: "B" }, { title: at(10) })).fields.title, "A");
check("a delete at the same moment wins here, not there", [r.merge(r.tombstone("f", "Favorite", at(10)), edited).deletedAt, r.merge(edited, r.tombstone("f", "Favorite", at(10))).deletedAt], [at(10), null]);

// --- history ----------------------------------------------------------------------------------
process.env.TZ = "UTC";
check("the example from the contract", r.historyId("https://Example.com/a/#top", new Date(START)), "03946448-1f9e-5c72-8949-946170070cde");
check("the same page on the same day", r.historyId("https://example.com/a", new Date(START + 60000)), "03946448-1f9e-5c72-8949-946170070cde");
check("another day is another one", r.historyId("https://example.com/a", new Date(START + 86400000)) === r.historyId("https://example.com/a", new Date(START)), false);
process.env.TZ = "America/Los_Angeles";
check("the day is the one on the wall", r.historyId("https://a.b", new Date("2027-01-15T07:00:00Z")), r.nameId("2027-01-14|https://a.b"));
const slow = name => {
    const bytes = createHash("sha1").update(Buffer.from("6ba7b8119dad11d180b400c04fd430c8", "hex")).update(name).digest().subarray(0, 16);
    bytes[6] = bytes[6] & 15 | 80;
    bytes[8] = bytes[8] & 63 | 128;
    return bytes.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
};
const names = Array.from({ length: 200 }, (_, long) => "https://é.example/".padEnd(long + 18, "a🎬 "));
check("ids are right for every length", names.filter(name => r.nameId(name) !== slow(name)), []);

// --- what this device knows ---------------------------------------------------------------------
const GROUP = "11111111-1111-4111-8111-111111111111", session = {
    groups: [{ id: r.DEFAULT_GROUP, name: "Tabs" }, { id: GROUP, name: "Short film" }, { id: r.PRIVATE_GROUP, name: "Private" }],
    tabs: [{ id: "t1", group: GROUP, url: "https://a.b/x", title: "A", seen: at(0) }, { id: "t2", group: r.PRIVATE_GROUP, url: "https://secret", title: "S" }],
    favorites: [{ id: "f1", title: "X", url: "https://x.y" }],
};
let book = new r.Book();
check("private never becomes a record", r.noteSession(book, session, at(0)).map(one => one.id), [r.DEFAULT_GROUP, GROUP, "t1", "f1"]);
check("there and back", r.sessionOf(book), { groups: session.groups.slice(0, 2), tabs: [session.tabs[0]], favorites: session.favorites });
check("nothing changed, nothing noted", r.noteSession(book, session, at(10)), []);
session.favorites[0].title = "Renamed";
check("only what changed gets a new time", r.noteSession(book, session, at(20)).map(one => [one.id, one.stamps.title, one.stamps.url]), [["f1", at(20), at(0)]]);
session.favorites = [];
check("what is gone is remembered as deleted", [r.noteSession(book, session, at(30)).map(one => [one.id, one.deletedAt]), r.sessionOf(book).favorites], [[["f1", at(30)]], []]);
check("since then", [book.since(at(20)).map(one => one.id), book.since(null).length], [["f1"], 4]);
book.prune(at(91 * 86400));
check("and forgotten after 90 days", book.records.has("f1"), false);
book = new r.Book(JSON.parse(JSON.stringify(book)));
check("kept in a file and read again", r.sessionOf(book).tabs.length, 1);
book = new r.Book([record("t", "Tab", { groupID: "gone", url: "https://a.b", order: "0" }), record("a", "Favorite", { url: "https://www.apple.com", order: "10" }), record("b", "Favorite", { url: "https://www.Apple.com", title: "Apple", order: "9" })]);
check("a tab without its group, and one favorite twice", [r.sessionOf(book).tabs[0].group, r.sessionOf(book).favorites], [r.DEFAULT_GROUP, [{ id: "b", title: "Apple", url: "https://www.Apple.com" }]]);

// --- two devices and a box ---------------------------------------------------------------------------
// It answers like the real one (aquarius-drive, backend/src/browser.ts).
class PretendBox {
    rows = new Map();
    seq = 0;
    floor = 0;
    asked = 0;
    fetch = async (address, { method, headers, body }) => {
        this.asked++;
        const { pathname, searchParams } = new URL(address), say = (status, answer) => new Response(JSON.stringify(answer), { status });
        if (headers.Authorization !== "Bearer good")
            return say(401, { error: "revoked" });
        if (pathname !== "/browser/records")
            return say(404, {});
        if (method === "GET") {
            const since = Number(searchParams.get("since")), limit = Number(searchParams.get("limit"));
            if (since > 0 && since < this.floor)
                return say(410, { error: "cursor_expired" });
            const rows = [...this.rows.values()].filter(row => row.seq > since).sort((a, b) => a.seq - b.seq), page = rows.slice(0, limit);
            return say(200, { records: page, cursor: page.at(-1)?.seq ?? Math.max(since, this.seq), more: rows.length > page.length });
        }
        const { records } = JSON.parse(body), out = [];
        if (records.length > 500 || records.some(({ fields }) => Object.values(fields).some(text => text.length > 16384)))
            return say(400, { error: "too much" });
        for (const sent of records) {
            const stored = this.rows.get(sent.id), merged = stored ? r.merge(stored, sent) : sent;
            if (!stored || !r.same(stored, merged))
                this.rows.set(sent.id, { ...merged, seq: ++this.seq });
            if (!r.same(merged, sent))
                out.push(merged);
        }
        return say(200, { records: out });
    };
    // What the box does every night with what was deleted 90 days ago.
    forget(id) {
        this.floor = Math.max(this.floor, this.rows.get(id).seq);
        this.rows.delete(id);
    }
}
class Device {
    constructor(world, token = "good") {
        this.book = new r.Book();
        this.box = new r.Box({ server: "https://box.example:4000/", token }, world.fetch);
        this.kept = {};
    }
    sync(seconds) {
        return r.round({ box: this.box, kept: this.kept, local: moment => this.book.since(moment), absorb: records => this.book.absorb(records), save: kept => { this.kept = kept; }, now: () => at(seconds) });
    }
}
const pretend = new PretendBox();
const phone = new Device(pretend), linux = new Device(pretend);
const open = { groups: [{ id: r.DEFAULT_GROUP, name: "Tabs" }], tabs: [{ id: "t1", group: r.DEFAULT_GROUP, url: "https://a.example", title: "A", seen: at(0) }], favorites: [{ id: "f1", title: "Docs", url: "https://docs.example" }] };
r.noteSession(phone.book, open, at(0));
await phone.sync(1);
await linux.sync(2);
check("what is open on the phone is open here", r.sessionOf(linux.book), open);
const mine = r.sessionOf(linux.book);
mine.favorites[0].title = "Docs (Linux)";
mine.tabs = [];
r.noteSession(linux.book, mine, at(10));
await linux.sync(11);
await phone.sync(12);
check("and the other way round", [r.sessionOf(phone.book).favorites[0].title, r.sessionOf(phone.book).tabs], ["Docs (Linux)", []]);
const quiet = pretend.asked;
await phone.sync(13);
check("nothing new is one question", pretend.asked - quiet, 1);

// Settings: whoever never changed one takes the others' values.
r.noteSettings(phone.book, { searchEngine: "bing", blocksTrackers: "true" }, at(20));
r.noteSettings(phone.book, { searchEngine: "bing", blocksTrackers: "false" }, at(21));
await phone.sync(22);
r.noteSettings(linux.book, { searchEngine: "duckDuckGo", blocksTrackers: "true" }, at(100));
await linux.sync(101);
check("a new computer keeps the others' settings", linux.book.records.get(r.SETTINGS).fields.blocksTrackers, "false");

// Many at once, in pages of 500.
const many = { ...open, tabs: Array.from({ length: 1203 }, (_, n) => ({ id: `many${n}`, group: r.DEFAULT_GROUP, url: `https://a.example/${n}`, title: String(n) })) };
many.tabs[7].url += "?" + "x".repeat(20000);
r.noteSession(phone.book, many, at(200));
await phone.sync(201);
await linux.sync(202);
check("1202 tabs arrive in their order, and the one without end stays", [r.sessionOf(linux.book).tabs.length, r.sessionOf(linux.book).tabs[1201].title, r.sessionOf(linux.book).tabs[7].title], [1202, "1202", "8"]);

// A box that forgot what is old.
const small = new PretendBox(), early = new Device(small), away = new Device(small);
r.noteSession(early.book, open, at(0));
await early.sync(1);
await away.sync(2);
for (const [seconds, tabs, favorites] of [[10, [...open.tabs, { ...open.tabs[0], id: "t2" }], open.favorites], [20, open.tabs, open.favorites], [30, open.tabs, [...open.favorites, { id: "f2", title: "Late", url: "https://late.example" }]]]) {
    r.noteSession(early.book, { ...open, tabs, favorites }, at(seconds));
    await early.sync(seconds + 1);
}
small.forget("t2");
check("away for too long", await away.box.pull(away.kept.cursor, 500).catch(error => error.kind), "too old");
await away.sync(40);
check("then it starts from the beginning", [r.sessionOf(away.book).favorites.map(one => one.title), away.kept.cursor], [["Docs", "Late"], small.seq]);
// The real box says it in the middle of the beginning too, as soon as it has forgotten
// something and there are more than 500 records from before that.
pretend.forget("t1");
pretend.floor = pretend.seq;
const circles = pretend.asked, stopped = await new Device(pretend).sync(300).catch(error => error.kind);
check("but not for ever", [stopped, pretend.asked - circles], ["too old", 4]);

const thrown = await new Device(pretend, "old").sync(400).catch(error => [error.kind, error.message]);
check("a computer that was taken out stops", thrown, ["signed out", "revoked"]);
const lost = new r.Box({ server: "https://box.example", token: "good" }, () => Promise.reject(new TypeError("no network")));
check("without the box it says so", await lost.pull(0, 1).catch(error => error.kind), "away");

console.log(`  ${done - failed} of ${done} checks on apps/browser/records.mjs passed`);
process.exit(failed ? 1 : 0);
