// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Our own browser, without a window: is it the same everywhere?
// =============================================================================
// Two devices have to end up with the same pages, favorites and history. The examples are
// those of the iPhone's own tests (aquarius-browser, SyncTests.swift and BoxSyncTests.swift),
// so both sides are held to the same answers. And on the computer the browser draws and says
// things the way the desktop and Files do.
//
//   node tests/browser-tests.mjs
// =============================================================================
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { gather, GROUP as IN_GROUP, ID, PROJECTS, SEEN, SIZE, sizeOf } from "../apps/browser/last.mjs";
import * as r from "../apps/browser/records.mjs";
import { GLYPHS } from "../apps/browser/window/glyphs.mjs";
import { clockText, dayText, leftText, sizeText } from "../apps/browser/window/words.mjs";
import { Device, PretendBox } from "./pretend-box.mjs";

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

check("what is moved on the screen, and what isn't there", r.weave(["a", "b", "c", "d"], [["c", "a"]]), ["c", "b", "a", "d"]);
check("a new one goes beside the one it came from", r.weave(["a", "b", "c"], [["a", "n", "c"], ["m", "b"]]), ["a", "n", "m", "b", "c"]);
check("the first ones, and one alone", [r.weave([], [["x", "y"]]), r.weave(["a"], [["x"], []])], [["x", "y"], ["a", "x"]]);

// --- two devices and a box ---------------------------------------------------------------------------
const pretend = new PretendBox();
const phone = new Device(pretend), linux = new Device(pretend);
const open = { groups: [{ id: r.DEFAULT_GROUP, name: "Tabs" }], tabs: [{ id: "t1", group: r.DEFAULT_GROUP, url: "https://a.example", title: "A", seen: at(0) }], favorites: [{ id: "f1", title: "Docs", url: "https://docs.example" }] };
r.noteSession(phone.book, open, at(0));
await phone.sync(at(1));
await linux.sync(at(2));
check("what is open on the phone is open here", r.sessionOf(linux.book), open);
const mine = r.sessionOf(linux.book);
mine.favorites[0].title = "Docs (Linux)";
mine.tabs = [];
r.noteSession(linux.book, mine, at(10));
await linux.sync(at(11));
await phone.sync(at(12));
check("and the other way round", [r.sessionOf(phone.book).favorites[0].title, r.sessionOf(phone.book).tabs], ["Docs (Linux)", []]);
const quiet = pretend.asked;
await phone.sync(at(13));
check("nothing new is one question", pretend.asked - quiet, 1);

// Settings: the phone sends all of them, also those nobody ever changed, with a time long ago.
const setting = (device, name) => device.book.records.get(r.SETTINGS).fields[name], long = "0001-01-01T00:00:00Z";
phone.book.absorb([{ id: r.SETTINGS, type: "Setting", fields: { searchEngine: "duckDuckGo", blocksTrackers: "true", desktopHosts: "[]", pageZoom: '{"b.example":2,"a.example":1.5}' }, stamps: { searchEngine: long, blocksTrackers: long, desktopHosts: long, pageZoom: at(20) }, deletedAt: null }]);
await phone.sync(at(22));
r.noteSettings(linux.book, { searchEngine: "bing" }, at(21));
await linux.sync(at(23));
await phone.sync(at(24));
check("settings somebody changed go to the others, and the rest stays", ["searchEngine", "blocksTrackers", "desktopHosts", "pageZoom"].flatMap(name => [setting(linux, name), setting(phone, name)]),
    ["bing", "bing", "true", "true", "[]", "[]", '{"b.example":2,"a.example":1.5}', '{"b.example":2,"a.example":1.5}']);
check("the same in other words is no change", r.noteSettings(linux.book, { pageZoom: '{"a.example":1.5,"b.example":2.0,"c.example":1}', searchEngine: "bing" }, at(25)), []);
check("but a zoom is", r.noteSettings(linux.book, { pageZoom: '{"a.example":1.5}' }, at(25)).map(({ fields, stamps }) => [fields.pageZoom, stamps.pageZoom, stamps.searchEngine]), [['{"a.example":1.5}', at(25), at(21)]]);
check("what a setting means", [r.meaning("pageZoom", '{"B.example":9,"a.example":0.1,"c.example":1.001,"d.example":"no"}'), r.meaning("trackerAllowedHosts", '["b.example","A.example","a.example"]'), r.meaning("pageZoom", "what?"), r.meaning("desktopHosts", "null"), r.meaning("searchEngine", "google")],
    ['{"a.example":0.5,"b.example":3}', '["a.example","b.example"]', "{}", "[]", "google"]);

// Two groups become one.
const pair = new r.Book();
r.noteSession(pair, { groups: [{ id: "old", name: "Film" }, { id: "new", name: "film" }], tabs: [{ id: "1", group: "new", url: "https://a.example", title: "A", seen: at(1) }, { id: "2", group: "old", url: "https://b.example", title: "B", seen: at(1) }], favorites: [] }, at(1));
const joined = r.joinGroups(pair, "new", "old", at(2));
check("two groups become one", [r.sessionOf(pair).tabs.map(({ id, group }) => id + group), r.sessionOf(pair).groups.map(({ id }) => id).filter(id => id !== r.DEFAULT_GROUP), joined.map(({ id, deletedAt }) => [id, deletedAt])], [["1old", "2old"], ["old"], [["1", null], ["new", at(2)]]]);

// Many at once, in pages of 500.
const many = { ...open, tabs: Array.from({ length: 1203 }, (_, n) => ({ id: `many${n}`, group: r.DEFAULT_GROUP, url: `https://a.example/${n}`, title: String(n) })) };
many.tabs[7].url += "?" + "x".repeat(20000);
r.noteSession(phone.book, many, at(200));
await phone.sync(at(201));
await linux.sync(at(202));
check("1202 tabs arrive in their order, and the one without end stays", [r.sessionOf(linux.book).tabs.length, r.sessionOf(linux.book).tabs[1201].title, r.sessionOf(linux.book).tabs[7].title], [1202, "1202", "8"]);

// A box that forgot what is old.
const small = new PretendBox(), early = new Device(small), away = new Device(small);
r.noteSession(early.book, open, at(0));
await early.sync(at(1));
await away.sync(at(2));
for (const [seconds, tabs, favorites] of [[10, [...open.tabs, { ...open.tabs[0], id: "t2" }], open.favorites], [20, open.tabs, open.favorites], [30, open.tabs, [...open.favorites, { id: "f2", title: "Late", url: "https://late.example" }]]]) {
    r.noteSession(early.book, { ...open, tabs, favorites }, at(seconds));
    await early.sync(at(seconds + 1));
}
small.forget("t2");
check("away for too long", await away.box.pull(away.cursor, 500).catch(error => error.kind), "too old");
await away.sync(at(40));
check("then it starts from the beginning", [r.sessionOf(away.book).favorites.map(one => one.title), away.cursor], [["Docs", "Late"], small.seq]);
// There are more than 500 records from before that, so it is in the middle of the beginning
// when it gets there.
pretend.forget("t1");
pretend.floor = pretend.seq;
const newest = new Device(pretend);
await newest.sync(at(300));
check("a new device gets past what was forgotten", [r.sessionOf(newest.book).tabs.length, newest.cursor], [r.sessionOf(linux.book).tabs.length, pretend.seq]);
// An old box says there that it is too old, every time.
pretend.old = true;
const circles = pretend.asked, stopped = await new Device(pretend).sync(at(300)).catch(error => error.kind);
check("and an old box doesn't keep it busy for ever", [stopped, pretend.asked - circles], ["too old", 4]);

const thrown = await new Device(pretend, "old").sync(at(400)).catch(error => [error.kind, error.message]);
check("a computer that was taken out stops", thrown, ["signed out", "revoked"]);
const lost = new r.Box({ server: "https://box.example", token: "good" }, () => Promise.reject(new TypeError("no network")));
check("without the box it says so", await lost.pull(0, 1).catch(error => error.kind), "away");
const others = [new Response("<h1>Welcome to our hotel</h1>"), new Response("Bad gateway", { status: 502 }), new Response("{}", { status: 400 })];
check("and when somebody else answers", await Promise.all(others.map(answer => new r.Box({ server: "https://box.example", token: "good" }, () => Promise.resolve(answer)).pull(0, 1).catch(error => error.kind))), ["away", "away", "refused"]);

// --- the windows of the last time -----------------------------------------------------------------------
const FILM = "f11e", NOVEL = "0e11", projects = { "short-film": FILM, novel: NOVEL, "my-project": r.DEFAULT_GROUP };
const page = (name, group, more = {}) => ({ entries: [{ url: "https://before.example/" }, { url: `https://${name}.example/`, title: name }], index: 2, formdata: { id: { note: `typed in ${name}` } }, hidden: false, extData: { [ID]: name, [IN_GROUP]: group }, ...more });
const asleep = (name, group) => page(name, group, { hidden: true }), blank = { entries: [{ url: "about:newtab" }], extData: { [IN_GROUP]: FILM } };
const showing = (group, tabs, more = {}) => ({ tabs, selected: 1, sizemode: "normal", width: 820, height: 520, extData: { [IN_GROUP]: group, [SIZE]: "800 500" }, ...more });
const lastTime = (windows, selectedWindow = 1) => structuredClone({ windows, selectedWindow, global: { [PROJECTS]: JSON.stringify(projects) } });
// Every window that comes: its group, the pages in it with a star for the one in front, and what sleeps behind them.
const nameOf = ({ entries }) => entries.at(-1)?.title ?? "";
const coming = (state, project) => gather(state, project) && state.windows.map(({ tabs, selected, extData }) => [extData[IN_GROUP], tabs.filter(tab => !tab.hidden).map(tab => nameOf(tab) + (tab === tabs[selected - 1] ? "*" : "")), tabs.filter(tab => tab.hidden).map(nameOf)]);
const film = showing(FILM, [page("location", FILM), page("casting", FILM)], { selected: 2 }), novel = showing(NOVEL, [page("poem", NOVEL), page("words", NOVEL)]);
check("only the window of the open project comes", [coming(lastTime([film, novel]), "short-film"), coming(lastTime([film, novel]), "novel")], [[[FILM, ["location", "casting*"], ["poem", "words"]]], [[NOVEL, ["poem*", "words"], ["location", "casting"]]]]);
check("all windows of that project do", coming(lastTime([novel, film, showing(FILM, [page("letter", FILM)])], 3), "short-film"), [[FILM, ["location", "casting*"], ["poem", "words"]], [FILM, ["letter*"], []]]);
check("where there was none, one of the others becomes it, with an empty page", coming(lastTime([film]), "novel"), [[NOVEL, ["*"], ["location", "casting"]]]);
const resting = showing(FILM, [page("location", FILM), asleep("poem", NOVEL), page("words", NOVEL, { hidden: true, extData: { [ID]: "words", [IN_GROUP]: NOVEL, [SEEN]: "2026-12-29" } })]);
check("or with what slept there, and the one seen last in front", coming(lastTime([resting]), "novel"), [[NOVEL, ["poem", "words*"], ["location"]]]);
check("also in a project where nobody has opened the browser yet", coming(lastTime([film, novel], 2), "taxes"), [["", ["*"], ["location", "casting", "poem", "words"]]]);
const narrow = { ...novel, extData: { [IN_GROUP]: NOVEL, [SIZE]: "640 480" } }, used = [["taxes", 1], ["taxes", 2], ["novel", 2], ["novel", 1]].map(([project, at]) => {
    const state = lastTime([film, narrow], at);
    gather(state, project);
    return [sizeOf(state.windows[0]).width, state.selectedWindow];
});
check("and that is the one that was used last", used, [[800, 1], [640, 1], [640, 1], [640, 0]]);
check("a window without a group has the first one", coming(lastTime([novel, { ...showing("", [page("weather", r.DEFAULT_GROUP)]), extData: {} }]), "my-project"), [[undefined, ["weather*"], ["poem", "words"]]]);
check("a small window that a site opened stays, behind the others", coming(lastTime([showing("", [page("pay", "")], { isPopup: true }), novel, film]), "short-film")[1], ["", ["pay*"], []]);
const typed = { entries: [], userTypedValue: "https://slow.example/", extData: { [IN_GROUP]: FILM } };
check("an empty page doesn't come along, one that was still on its way does", coming(lastTime([showing(FILM, [blank, typed, page("casting", FILM)]), novel]), "novel"), [[NOVEL, ["poem*", "words"], ["", "casting"]]]);
const strange = [{ groups: [{ id: "1" }] }, { splitViews: [{ id: 1 }] }, { _maybeDontRestoreTabs: true }, { tabs: [page("mail", FILM, { pinned: true })] }].map(more => lastTime([novel, { ...film, ...more }]));
const untouched = [...strange, lastTime([film, film]), lastTime([]), { ...lastTime([film, novel]), global: {} }];
check("what we don't know stays as it is", untouched.map(state => [JSON.stringify(state), gather(state, "short-film"), JSON.stringify(state)]).filter(([before, changed, after]) => changed || before !== after), []);

// The one thing that may never happen: 2000 times some windows with some pages, and every page is there afterwards.
let seed = 29;
const dice = sides => (seed = seed * 48271 % 2147483647) % sides, some = (most, make) => Array.from({ length: dice(most + 1) }, (_, at) => make(at));
const without = ({ hidden, ...rest }) => JSON.stringify(rest), faults = [];
for (let round = 0; round < 2000; round++) {
    const GROUPS = [...Object.values(projects), "phone", ""], open = ["short-film", "novel", "my-project", "taxes"][dice(4)];
    const state = lastTime(some(4, at => {
        const group = GROUPS[dice(5)], tabs = [page(`${at}`, group), ...some(5, one => { const other = GROUPS[dice(5)]; return page(`${at}-${one}`, other, { hidden: other !== group }); })];
        return showing(group, tabs, dice(6) ? {} : { isPopup: true });
    }), dice(5)), pages = state.windows.flatMap(({ tabs }) => tabs).map(without).sort(), group = projects[open] ?? "";
    if (!gather(state, open))
        continue;
    const real = state.windows.filter(({ isPopup }) => !isPopup), after = state.windows.flatMap(({ tabs }) => tabs).filter(tab => tab.extData).map(without).sort();
    const isRight = ({ tabs, selected, extData }) => extData[IN_GROUP] === group || extData[IN_GROUP] === "" && group === r.DEFAULT_GROUP ? tabs[selected - 1]?.hidden === false || !tabs[selected - 1]?.extData : false;
    if (JSON.stringify(pages) !== JSON.stringify(after) || !real.every(isRight) || real[0] !== state.windows[0])
        faults.push(round);
}
check("no page gets lost, and none is there twice", faults, []);
check("the first window has its own size from the start", [film, { ...film, sizemode: "maximized", width: 1000, height: 600 }, { ...film, extData: {} }, { ...film, sizemode: "minimized" }, { tabs: [] }].map(sizeOf), [{ width: 800, height: 500, sizemode: "normal" }, { width: 1000, height: 600, sizemode: "maximized" }, {}, {}, {}]);

// --- the same as the desktop and Files ----------------------------------------------------------------
const here = path => fileURLToPath(new URL(`../${path}`, import.meta.url)), read = path => readFileSync(here(path), "utf8");
const drawings = Object.fromEntries([...read("miracle/Glyph.qml").matchAll(/^ +"([\w-]+)": "([^"]+)",?$/gm)].map(([, name, path]) => [name, path]));
const shared = Object.keys(GLYPHS).filter(name => name in drawings);
check("what has one name is one drawing", [shared.length > 15, shared.filter(name => drawings[name] !== GLYPHS[name])], [true, []]);

const plan = vm.createContext({}), sizes = [0, 1, 2, 999, 1000, 1449, 9949, 9951, 48300000, 999499999, 999500000, 1e12, 3e18];
vm.runInContext(read("apps/files/plan.js").replace(/^\.pragma library$/m, ""), plan);
check("a size is written as in Files", sizes.map(sizeText), sizes.map(size => plan.sizeText(size)));
// The part of Files that says how long it takes, actually run. In there `%1` is filled in by Qt.
const [, saying] = read("apps/files/Words.qml").match(/^ {4}function left\(.*?(^ {8}if \(seconds < 55\).*?)^ {4}\}$/ms), left = new Function("seconds", "qsTr", saying);
const inQt = text => ({ arg: value => text.replace("%1", value), toString: () => text }), times = [1, 54, 55, 89, 90, 600, 3569, 3570, 3600, 5400, 7169, 7170, 7200, 90000];
check("and so is the time that is left", times.map(leftText), times.map(seconds => String(left(seconds, inQt))));
const now = new Date(2026, 11, 28, 9, 5), back = days => new Date(2026, 11, 28 - days, 18, 30);
check("days are said the way people say them", [0, 1, 2, 400].map(days => dayText(back(days), now)), ["Today", "Yesterday", "Saturday, December 26", "November 23, 2025"]);
check("and times too", clockText(now).replace(/\s/g, " "), "9:05 AM");

// --- the launcher -----------------------------------------------------------------------------------------
// Firefox keeps every word of its windows until there is a new Firefox. So the launcher has to tell it
// when there is a new version of ours, once.
const place = mkdtempSync(join(tmpdir(), "miracle-browser-")), app = join(place, "app"), stamp = text => writeFileSync(join(app, "stamp"), text);
mkdirSync(app);
writeFileSync(join(app, "firefox"), '#!/bin/sh\necho "${MOZ_PURGE_CACHES:-keeps} $*"\n', { mode: 0o755 });
const start = (...args) => execFileSync("sh", [here("session/gnome/miracleos-browser"), ...args], { env: { PATH: process.env.PATH, HOME: place, MIRACLE_BROWSER: app, MEMORY_PRESSURE_WATCH: "/gone" } }).toString().trim();
stamp("one");
const starts = [start("https://a.example"), start("https://a.example")];
stamp("two");
starts.push(start("--private-window"), start());
check("a new version of ours makes Firefox look again, and only once", starts, ["1 https://a.example", "keeps https://a.example", "1 --private-window", "keeps"]);
writeFileSync(join(app, "firefox"), '#!/bin/sh\necho "${MEMORY_PRESSURE_WATCH:-its own}"\n');
check("and the browser listens for its own memory, not for that of whoever opened it", start(), "its own");

// Whoever opens a link may wait until the launcher is over, and may read along. That is over once the
// browser has a place of its own, and not when it is closed. Here systemd is two small scripts.
const run = join(place, "run"), tools = join(place, "tools"), said = join(place, "said"), script = (path, text) => writeFileSync(path, `#!/bin/sh\n${text}\n`, { mode: 0o755 });
[join(run, "systemd"), tools].forEach(folder => mkdirSync(folder, { recursive: true }));
script(join(tools, "systemd-run"), `sleep 0.3; echo "in its place" > '${said}'; while [ "$1" != -- ]; do shift; done; shift; exec "$@"`);
script(join(tools, "systemd-cat"), `shift; exec "$@" >> '${said}' 2>&1`);
script(join(app, "firefox"), 'sleep 1; echo "closed: $*"');
const systemd = createServer().listen(join(run, "systemd/private"));
await once(systemd, "listening");
const heard = execFileSync("sh", [here("session/gnome/miracleos-browser"), "https://a.example"], { env: { PATH: `${tools}:${process.env.PATH}`, HOME: place, MIRACLE_BROWSER: app, XDG_RUNTIME_DIR: run } }).toString();
const atOnce = readFileSync(said, "utf8");
await new Promise(over => setTimeout(over, 1500));
check("whoever opens a link doesn't wait until the browser is closed", [heard, atOnce, readFileSync(said, "utf8")], ["", "in its place\n", "in its place\nclosed: https://a.example\n"]);
systemd.close();
rmSync(place, { recursive: true });

console.log(`  ${done - failed} of ${done} checks on our own browser passed`);
process.exit(failed ? 1 : 0);
