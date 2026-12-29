// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/browser in a real Firefox: do its pages end up on the phone, and the other way round?
// =============================================================================
// A real Firefox without a screen, a pretend box and a pretend phone. All of it stays on
// this computer.
//
//   node tests/browser-firefox-tests.mjs /usr/lib64/firefox/firefox
// =============================================================================
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as r from "../apps/browser/records.mjs";
import { Firefox } from "./firefox.mjs";
import { Device, PretendBox } from "./pretend-box.mjs";

const program = process.argv[2] ?? "firefox", place = mkdtempSync(join(tmpdir(), "miracle-browser-"));
let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}

// A few pages to go to. "/letter" doesn't want to be left, and some give themselves another address.
const PAGES = {
    letter: "<textarea></textarea><script>onbeforeunload = event => event.preventDefault()</script>",
    find: "<script>history.replaceState(null, '', location.href + '&more=1')</script>", gate: "<script>history.replaceState(null, '', '/garden')</script>",
    old: "<script>location.replace('/new')</script>", slides: "<script>history.pushState(null, '', '/slides?2')</script>",
};
const site = createServer((request, answer) => {
    const name = decodeURIComponent(request.url.slice(1).replace(/\?.*/, ""));
    answer.writeHead(200, { "Content-Type": "text/html" }).end(`<title>${name}</title><p>${name}</p>${PAGES[name] ?? ""}`);
});
await new Promise(ready => site.listen(0, "127.0.0.1", ready));
site.unref();
const web = `http://127.0.0.1:${site.address().port}`, on = name => `${web}/${name}`;

const box = new PretendBox(), server = await box.serve(), phone = new Device(box);
const said = [];
let firefox;
// What the Drive leaves behind when somebody signs in.
const signedIn = join(place, "profile/.local/state/aquarius-sync/session.json");
function signIn(token, address = server) {
    mkdirSync(join(signedIn, ".."), { recursive: true });
    writeFileSync(signedIn, JSON.stringify({ server: address, email: "somebody@example.com", token, deviceId: "d", deviceName: "Neo" }));
}
// Fedora's Firefox brings favorites along, and those would go to the phone. With a file like this
// one a new Firefox takes what is in there, and that is nothing.
mkdirSync(join(place, "profile"));
writeFileSync(join(place, "profile/bookmarks.html"), "<!DOCTYPE NETSCAPE-Bookmark-file-1>");
async function begin() {
    firefox = await Firefox.start(program, join(place, "profile"));
    await firefox.run(async folder => {
        Services.io.getProtocolHandler("resource").QueryInterface(Ci.nsIResProtocolHandler).setSubstitution("miracle", Services.io.newURI(folder));
        const { Sync } = ChromeUtils.importESModule("resource://miracle/sync.mjs"), { signedIn } = ChromeUtils.importESModule("resource://miracle/account.mjs");
        await SessionStore.promiseAllWindowsRestored;
        Sync.here = await Sync.start(PathUtils.join(PathUtils.profileDir, "miracle.sqlite"), signedIn);
    }, fileURLToPath(new URL("../apps/browser/", import.meta.url)).replace(/^/, "file://"));
}
// Everything that waits is done, and then both sides ask the box.
async function meet() {
    await firefox.run(async () => {
        const { here } = ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync;
        await new Promise(done => setTimeout(done, 300));
        await here.now();
        while (here.running)
            await new Promise(done => setTimeout(done, 20));
    });
    await phone.sync();
}
const state = () => firefox.run(() => ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync.here.state);
// What the window shows. A page that sleeps stands in brackets.
const strip = () => firefox.run(() => gBrowser.visibleTabs.map(tab => tab.linkedPanel ? tab.label : `(${tab.label})`));
const onPhone = group => r.sessionOf(phone.book).tabs.filter(tab => tab.group === group && tab.url.startsWith(web)).map(({ title, url }) => [title, url.replace(web, "")]);
const go = (address, fresh = false, until = address) => firefox.run(async (address, fresh, until) => {
    const tab = fresh ? gBrowser.addTrustedTab("about:blank") : gBrowser.selectedTab;
    gBrowser.selectedTab = tab;
    tab.linkedBrowser.fixupAndLoadURIString(address, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    while (tab.linkedBrowser.currentURI.spec !== until || tab.hasAttribute("busy") || tab.linkedBrowser.contentTitle === "")
        await new Promise(done => setTimeout(done, 20));
}, address, fresh, until);

const turnTo = group => firefox.run(async group => {
    ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync.here.pages.turnTo(window, group);
    // The page that comes to the front may have to wake up.
    while (window.SessionStore.isTabRestoring(gBrowser.selectedTab) || gBrowser.currentURI.schemeIs("http") && gBrowser.selectedBrowser.contentTitle === "")
        await new Promise(done => setTimeout(done, 20));
}, group);

// The settings a phone knows too, as Firefox has them.
const settings = () => firefox.run(async () => {
    const { SearchService } = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs");
    const zooms = {}, sites = Cc["@mozilla.org/content-pref/service;1"].getService(Ci.nsIContentPrefService2);
    await new Promise(done => sites.getByName("browser.content.full-zoom", null, { handleResult: ({ domain, value }) => zooms[domain] = value, handleCompletion: done }));
    return [(await SearchService.getDefault()).name, Services.prefs.getStringPref("browser.contentblocking.category"), Services.perms.getAllByTypes(["trackingprotection"]).map(({ principal }) => principal.origin).sort(), zooms, !Services.prefs.getBoolPref("javascript.options.ion")];
});
const setting = name => phone.book.records.get(r.SETTINGS).fields[name];
const search = name => firefox.run(async name => {
    const { SearchService } = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs");
    await SearchService.setDefault(SearchService.getEngineByName(name), SearchService.CHANGE_REASON.USER);
}, name);

const FILM = "11111111-1111-4111-8111-111111111111", TABS = r.DEFAULT_GROUP;
try {
    // --- a new computer -------------------------------------------------------------------------
    phone.change(session => {
        session.groups[0].name = "Home";
        session.groups.push({ id: FILM, name: "Short film" });
        session.tabs.push({ id: "a0000000-0000-4000-8000-000000000001", group: TABS, url: on("news"), title: "News", seen: "2026-12-20T10:00:00.000Z" },
            { id: "a0000000-0000-4000-8000-000000000002", group: FILM, url: on("locations"), title: "Locations", seen: "2026-12-21T10:00:00.000Z" },
            { id: "a0000000-0000-4000-8000-000000000003", group: TABS, url: "", title: "", seen: "2026-12-21T10:00:00.000Z" },
            { id: "a0000000-0000-4000-8000-000000000004", group: FILM, url: "file:///etc/passwd", title: "No", seen: "2026-12-21T10:00:00.000Z" });
        session.favorites.push({ id: "b0000000-0000-4000-8000-000000000001", title: "Docs", url: on("docs") }, { id: "b0000000-0000-4000-8000-000000000002", title: "Mail", url: on("mail") });
    });
    phone.book.absorb([r.historyRecord({ url: on("yesterday"), title: "Yesterday", visitedAt: new Date(Date.now() - 86400000), visitCount: 3 })]);
    r.noteSettings(phone.book, { searchEngine: "ecosia", blocksTrackers: "true", enhancedSecurity: "false", trackerAllowedHosts: '["shop.example"]', desktopHosts: '["wide.example"]', pageZoom: '{"127.0.0.1":1.5}' }, phone.now());
    await phone.sync();
    const before = box.seq;
    await begin();
    check("alone it is quiet", await state(), "alone");
    check("it asks DuckDuckGo and keeps trackers out", await settings(), ["DuckDuckGo", "strict", [], {}, false]);
    signIn("good");
    await meet();
    check("a new computer brings nothing of its own", [await state(), box.seq - before], ["fine", 0]);
    check("the phone's page is there, and sleeps", await strip(), ["(News)", "New Tab"]);
    const favorites = () => firefox.run(async () => {
        const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
        return (await PlacesUtils.promiseBookmarksTree(PlacesUtils.bookmarks.toolbarGuid)).children?.map(one => one.title) ?? [];
    });
    check("its favorites too, in their order", await favorites(), ["Docs", "Mail"]);
    const visits = address => firefox.run(async address => (await PlacesUtils.history.fetch(address, { includeVisits: true }))?.visits.length ?? 0, address);
    check("and where it was yesterday", await visits(on("yesterday")), 1);
    check("and its settings", await settings(), ["Ecosia", "strict", ["https://shop.example"], { "127.0.0.1": 1.5 }, false]);
    await turnTo(FILM);
    check("another group in the same window", await strip(), ["locations"]);

    // --- from here to the phone ------------------------------------------------------------------------
    await go(on("weather"), true);
    await meet();
    check("a page that is opened here", onPhone(FILM), [["locations", "/locations"], ["weather", "/weather"]]);
    await go(on("props"));
    await meet();
    check("and goes on to the next one", onPhone(FILM).at(-1), ["props", "/props"]);
    await firefox.run(() => gBrowser.moveTabTo(gBrowser.selectedTab, { tabIndex: gBrowser.tabs.indexOf(gBrowser.visibleTabs[0]) }));
    await meet();
    check("moved up", onPhone(FILM).map(([title]) => title), ["props", "locations"]);
    const quiet = box.seq;
    await meet();
    await meet();
    check("and then it is quiet", box.seq, quiet);

    // --- closing ---------------------------------------------------------------------------------------------
    const close = name => firefox.run(name => gBrowser.removeTab(gBrowser.tabs.find(tab => tab.label === name)), name);
    await close("props");
    await meet();
    check("closed here, closed there", [onPhone(FILM), await strip()], [[["locations", "/locations"]], ["locations"]]);
    await firefox.run(async () => {
        document.getElementById("History:RestoreLastClosedTabOrWindowOrSession").doCommand();
        while (!gBrowser.tabs.some(tab => tab.label === "props") || window.SessionStore.isTabRestoring(gBrowser.selectedTab))
            await new Promise(done => setTimeout(done, 20));
    });
    await meet();
    check("whoever wants it back has it back on the phone too", onPhone(FILM).map(([title]) => title).sort(), ["locations", "props"]);
    await close("props");
    await meet();
    check("and can close it again", [onPhone(FILM), await strip()], [[["locations", "/locations"]], ["locations"]]);
    await go(on("weather"), true);
    await go(on("letter"), true);
    await firefox.run(() => Services.prefs.setBoolPref("dom.require_user_interaction_for_beforeunload", false));
    await meet();
    phone.change(session => session.tabs = session.tabs.filter(tab => !/weather|letter/.test(tab.url)));
    await phone.sync();
    await meet();
    await meet();
    check("closed there, closed here, but not a letter that is half written", [await strip(), onPhone(FILM)], [["locations", "letter"], [["locations", "/locations"], ["letter", "/letter"]]]);
    await firefox.run(() => gBrowser.removeTab(gBrowser.tabs.find(tab => tab.label === "letter"), { skipPermitUnload: true }));
    await close("locations");
    check("after the last one comes an empty one, and no page of another group", await strip(), ["New Tab"]);
    await meet();
    check("which isn't a page yet", onPhone(FILM), []);

    // --- the same page on two devices ---------------------------------------------------------------------------
    await go(on("one"));
    await meet();
    phone.change(session => {
        for (const tab of session.tabs)
            Object.assign(tab, tab.title === "one" ? { url: on("two"), title: "two" } : tab.title === "News" ? { url: on("sport"), title: "Sport" } : {});
    });
    await phone.sync();
    const steady = box.seq;
    await meet();
    await meet();
    check("an open page stays, and nobody pulls it back", [await strip(), onPhone(FILM), box.seq - steady], [["one"], [["two", "/two"]], 0]);
    await go(on("three"));
    await meet();
    check("the next step counts", onPhone(FILM), [["three", "/three"]]);
    await turnTo(TABS);
    check("one that sleeps goes along, and an empty one doesn't wait for anybody", (await strip()).map(title => title.toLowerCase()), ["sport"]);

    // --- two windows, and one nobody may know of ------------------------------------------------------------------
    const second = await firefox.run(async (group, address) => {
        const other = OpenBrowserWindow();
        await new Promise(done => Services.obs.addObserver(function seen(window) {
            if (window === other) {
                Services.obs.removeObserver(seen, "browser-delayed-startup-finished");
                done();
            }
        }, "browser-delayed-startup-finished"));
        ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync.here.pages.turnTo(other, group);
        const names = other.gBrowser.visibleTabs.map(tab => tab.label);
        const tab = other.gBrowser.addTrustedTab(address);
        while (tab.label !== "cast")
            await new Promise(done => setTimeout(done, 20));
        return names;
    }, FILM, on("cast"));
    check("a group moves to the window that shows it", second, ["three"]);
    await meet();
    const film = [["three", "/three"], ["cast", "/cast"]];
    check("both windows count", [onPhone(FILM), onPhone(TABS)], [film, [["sport", "/sport"]]]);
    await firefox.run(async () => {
        const other = [...Services.wm.getEnumerator("navigator:browser")].find(one => one !== window);
        await other.BrowserCommands.tryToCloseWindow();
        while (!other.closed)
            await new Promise(done => setTimeout(done, 20));
    });
    await meet();
    check("a window that closes doesn't close its pages", onPhone(FILM), film);
    await turnTo(FILM);
    check("and they come back, with the one in front that was there", await strip(), ["three", "(cast)"]);
    await firefox.run(async () => {
        const tab = gBrowser.tabs.find(tab => tab.label === "cast");
        gBrowser.selectedTab = tab;
        while (tab.linkedBrowser.contentTitle !== "cast")
            await new Promise(done => setTimeout(done, 20));
    });
    const secret = box.seq;
    await firefox.run(async address => {
        const other = OpenBrowserWindow({ private: true });
        while (!other.gBrowserInit?.delayedStartupFinished)
            await new Promise(done => setTimeout(done, 20));
        const tab = other.gBrowser.addTrustedTab(address);
        while (tab.label !== "secret")
            await new Promise(done => setTimeout(done, 20));
    }, on("secret"));
    await meet();
    check("private stays private", [[...box.rows.values()].filter(row => row.seq > secret && JSON.stringify(row).includes("secret")), await visits(on("secret"))], [[], 0]);
    await firefox.run(() => [...Services.wm.getEnumerator("navigator:browser")].filter(one => one !== window).forEach(one => one.close()));

    // --- favorites -------------------------------------------------------------------------------------------------------
    const mark = (work, ...args) => firefox.run(`async (...given) => {
        const { bookmarks } = PlacesUtils, folder = bookmarks.toolbarGuid, find = async title => (await PlacesUtils.promiseBookmarksTree(folder)).children.find(one => one.title === title).guid;
        await (${work})(bookmarks, folder, find, ...given);
    }`, ...args);
    await mark(async (bookmarks, parentGuid, find, url) => {
        await bookmarks.insert({ parentGuid, index: 0, title: "Maps", url });
        await bookmarks.insert({ parentGuid, title: "A folder of mine", type: bookmarks.TYPE_FOLDER });
        await bookmarks.update({ guid: await find("Docs"), title: "Papers" });
        await bookmarks.remove(await find("Mail"));
    }, on("maps"));
    await meet();
    const names = () => r.sessionOf(phone.book).favorites.map(({ title, url }) => [title, url.replace(web, "")]);
    check("favorites from here", names(), [["Maps", "/maps"], ["Papers", "/docs"]]);
    phone.change(session => {
        session.favorites.reverse();
        session.favorites[1].title = "Map";
        session.favorites.push({ id: "c0000000-0000-4000-8000-000000000001", title: "Music", url: on("music") }, { id: "c0000000-0000-4000-8000-000000000002", title: "Music twice", url: on("music") });
    });
    await phone.sync();
    await meet();
    check("favorites from there, and my folder is still here", await favorites(), ["Papers", "Map", "Music", "A folder of mine"]);
    const twice = box.seq;
    await meet();
    check("the one that is there twice isn't thrown away here", [box.seq - twice, phone.book.all("Favorite").length], [0, 4]);

    // --- history -----------------------------------------------------------------------------------------------------------
    const past = () => phone.book.all("History").map(({ fields }) => [fields.title, Number(fields.visitCount)]).filter(([title]) => /yesterday|weather|news/i.test(title)).sort();
    await go(on("weather"));
    await meet();
    check("where I was, and how often that day", past(), [["Yesterday", 3], ["weather", 3]]);
    phone.book.note("History", Object.fromEntries(phone.book.all("History").filter(({ fields }) => fields.title !== "Yesterday").map(({ id, fields }) => [id, fields])), phone.now());
    await phone.sync();
    await meet();
    check("forgotten there, forgotten here", [await visits(on("yesterday")), await visits(on("weather")) > 0], [0, true]);
    await firefox.run(address => PlacesUtils.history.remove(address), on("weather"));
    await meet();
    check("forgotten here, forgotten there", past(), []);
    await firefox.run(() => PlacesUtils.history.clear());
    await meet();
    check("everything at once", phone.book.all("History"), []);

    // --- pages that give themselves another address --------------------------------------------------------------
    const places = () => phone.book.all("History").map(({ fields }) => `${fields.url.replace(web, "")} ${fields.visitCount}`).sort();
    await firefox.run(async url => {
        const { SearchService } = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs");
        await SearchService.addUserEngine({ name: "Pretend", url, alias: "" });
    }, on("find?q={searchTerms}"));
    await go(on("find?q=tide"), false, on("find?q=tide&more=1"));
    await meet();
    check("a search that does it is there once, with its last address", places(), ["/find?q=tide&more=1 1"]);
    check("also where the address field looks", [await visits(on("find?q=tide")), await visits(on("find?q=tide&more=1"))], [0, 1]);
    await go(on("old"), false, on("new"));
    await go(on("slides"), false, on("slides?2"));
    await go(on("gate"), false, on("garden"));
    await meet();
    check("other pages do it too, but where the way back leads to was really there", places(), ["/find?q=tide&more=1 1", "/garden 1", "/new 1", "/slides 1", "/slides?2 1"]);
    check("a site that somebody typed is still found by its beginning", await visits(on("gate")), 1);
    phone.book.absorb([r.historyRecord({ url: on("old"), title: "old", visitedAt: new Date(), visitCount: 1 })]);
    await phone.sync();
    await meet();
    await go(on("old"), false, on("new"));
    await meet();
    check("and what somebody saw on another device stays", places().filter(place => /old|new/.test(place)), ["/new 2", "/old 2"]);
    await firefox.run(() => PlacesUtils.history.clear());

    // --- settings --------------------------------------------------------------------------------------------------------------
    await go(on("shop"));
    const size = () => firefox.run(() => ZoomManager.getZoomForBrowser(gBrowser.selectedBrowser));
    check("the phone's zoom is on the page", await size(), 1.5);
    await search("Bing");
    await firefox.run(async () => {
        // The switch in the shield beside the address.
        ContentBlockingAllowList.add(gBrowser.selectedBrowser);
        await FullZoom.reduce(gBrowser.selectedBrowser);
        await FullZoom.reduce(gBrowser.selectedBrowser);
    });
    await meet();
    const reduced = await size();
    check("search, a site that may track, and a zoom from here", [setting("searchEngine"), setting("trackerAllowedHosts"), setting("pageZoom"), setting("desktopHosts")], ["bing", '["127.0.0.1","shop.example"]', JSON.stringify({ "127.0.0.1": reduced }), '["wide.example"]']);
    r.noteSettings(phone.book, { blocksTrackers: "false", enhancedSecurity: "true", trackerAllowedHosts: '["other.example","not a site","a.example/path"]', pageZoom: '{"wide.example":2}' }, phone.now());
    await phone.sync();
    await meet();
    check("and from there", [await settings(), await size()], [["Bing", "standard", ["https://other.example"], { "wide.example": 2 }, true], 1]);
    await search("Wikipedia (en)");
    await meet();
    r.noteSettings(phone.book, { enhancedSecurity: "false", blocksTrackers: "true" }, phone.now());
    await phone.sync();
    await meet();
    check("a search engine the phone doesn't have stays here", [(await settings())[0], setting("searchEngine")], ["Wikipedia (en)", "bing"]);
    r.noteSettings(phone.book, { searchEngine: "one from next year" }, phone.now());
    await phone.sync();
    await search("Google");
    await search("Wikipedia (en)");
    await meet();
    await meet();
    check("and one that isn't known here stays there", [(await settings())[0], setting("searchEngine")], ["Wikipedia (en)", "one from next year"]);

    // --- it ends, and starts again ----------------------------------------------------------------------------------------------
    await go(on("last"), true);
    await meet();
    const kept = onPhone(FILM);
    await firefox.run(() => gBrowser.removeTab(gBrowser.tabs.find(tab => tab.label === "(three)" || tab.label === "three")));
    await firefox.quit();
    said.push(firefox.said);
    phone.change(session => session.tabs.push({ id: "d0000000-0000-4000-8000-000000000001", group: FILM, url: on("night"), title: "Night", seen: "2026-12-21T10:00:00.000Z" }));
    await phone.sync();
    await begin();
    await meet();
    check("closed in the last moment is closed, and the rest is here again", [onPhone(FILM).map(([title]) => title), (await strip()).map(title => title.replace(/[()]/g, ""))], [[...kept.map(([title]) => title).filter(title => title !== "three"), "Night"], [...kept.map(([title]) => title).filter(title => title !== "three"), "Night"]]);
    const still = box.seq;
    await meet();
    check("and the start changes nothing", box.seq, still);

    // --- without the box --------------------------------------------------------------------------------------------------------------
    signIn("taken back");
    await meet();
    const asked = box.asked;
    await meet();
    check("a computer that was taken out stops", [await state(), box.asked - asked], ["signed out", 1]);
    signIn("good", "http://127.0.0.1:9");
    await go(on("alone"), true);
    await meet();
    check("without the box it goes on", [await state(), onPhone(FILM).some(([title]) => title === "alone")], ["away", false]);
    signIn("good");
    await meet();
    check("and tells it later", onPhone(FILM).some(([title]) => title === "alone"), true);
    rmSync(signedIn);
    await meet();
    check("signed out in Files, alone here", await state(), "alone");
} catch (error) {
    failed++;
    console.log(`  FAIL it broke off: ${error.stack}`);
}
const wrong = said.concat(firefox?.said ?? "").join("\n").split("\n").filter(line => /miracle/i.test(line));
check("and nothing went wrong inside", wrong, []);
console.log(`  ${done - failed} of ${done} checks on apps/browser in Firefox passed`);
await firefox?.quit().catch(() => {});
rmSync(place, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
