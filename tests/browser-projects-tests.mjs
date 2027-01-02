// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Our own browser on MiracleOS: does it go along with the projects?
// =============================================================================
// Opens the browser with its own launcher beside a pretend desktop, a pretend box and a
// pretend phone, and does what somebody does all day: goes from project to project, opens
// links from other apps, closes windows and comes back.
//
//   node tests/browser-projects-tests.mjs /usr/lib64/firefox
// =============================================================================
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import * as r from "../apps/browser/records.mjs";
import { fail, finish, sees, wait } from "./checks.mjs";
import { through } from "./firefox.mjs";
import { OurBrowser } from "./our-browser.mjs";
import { Device, PretendBox } from "./pretend-box.mjs";
import { PretendDesktop } from "./pretend-desktop.mjs";

const ours = new OurBrowser(), PORT = 2832;
let firefox;

// --- the desktop, the sites and the phone ---------------------------------------------------------------
const names = { "short-film": "Short film", taxes: "Taxes", novel: "Novel" }, desktop = new PretendDesktop(ours, names);
const sites = createServer((request, answer) => {
    const name = request.url.slice(1);
    answer.writeHead(200, { "Content-Type": "text/html" }).end(`<title>${name}</title><input>`);
});
await new Promise(ready => sites.listen(0, "127.0.0.1", ready));
const site = name => `http://127.0.0.1:${sites.address().port}/${name}`;

const box = new PretendBox(), phone = new Device(box);
const page = (group, title, at) => ({ id: crypto.randomUUID(), group, url: site(title), title, seen: `2026-12-2${at}T10:00:00.000Z` });
const FILM = crypto.randomUUID();
// { group: [its pages] } on the phone.
const onPhone = async () => {
    await phone.sync();
    const { groups, tabs } = r.sessionOf(phone.book);
    return Object.fromEntries(groups.map(({ id, name }) => [name, tabs.filter(tab => tab.group === id).map(({ title }) => title)]));
};

// --- the browser --------------------------------------------------------------------------------------------
const start = (...args) => ours.start({ port: PORT, args, prefs: through(9), env: { XDG_CURRENT_DESKTOP: "MiracleOS:GNOME" } });
// What the launcher does when the browser is open already.
const again = (...args) => firefox.run((...args) => {
    const line = Cu.createCommandLine(args, Services.dirsvc.get("CurWorkD", Ci.nsIFile), Ci.nsICommandLine.STATE_REMOTE_AUTO);
    Cc["@mozilla.org/browser/final-clh;1"].createInstance(Ci.nsICommandLineHandler).handle(line);
}, ...args);
// Every window: its group, the pages in it with a star for the one in front, and how many are
// behind it, where nobody sees them. Those have to be asleep.
const screen = () => firefox.run(() => {
    const { here } = ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync, { windows } = ChromeUtils.importESModule("resource://miracle/pages.mjs");
    const { sessionOf } = ChromeUtils.importESModule("resource://miracle/records.mjs"), { projects } = here.pages;
    return windows().map(window => {
        const all = [...window.gBrowser.tabs], group = here.pages.groupIn(window), name = tab => (window.isBlankPageURL(tab.linkedBrowser.currentURI.spec) ? "" : tab.label) + (tab.selected ? "*" : "");
        return [[...projects.waiting, ...sessionOf(here.book).groups].find(({ id }) => id === group)?.name, all.filter(tab => !tab.hidden).map(name), all.filter(tab => tab.hidden).map(tab => tab.linkedPanel ? `${tab.label} is awake` : tab.label).sort()];
    }).sort();
});
const windowOf = group => firefox.run(group => {
    const { here } = ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync, { windows } = ChromeUtils.importESModule("resource://miracle/pages.mjs");
    const { sessionOf } = ChromeUtils.importESModule("resource://miracle/records.mjs"), all = [...here.pages.projects.waiting, ...sessionOf(here.book).groups];
    const { NavigableManager } = ChromeUtils.importESModule("chrome://remote/content/shared/NavigableManager.sys.mjs");
    return NavigableManager.getIdForBrowsingContext(windows().find(window => all.find(({ id }) => id === here.pages.groupIn(window))?.name === group).browsingContext);
}, group);
const into = async group => firefox.goTo(await windowOf(group));
// Somebody clicks into the window of this group.
const use = async group => {
    await into(group);
    await firefox.run(async () => {
        window.focus();
        while (Services.focus.activeWindow !== window)
            await new Promise(over => setTimeout(over, 20));
        // Until it knows in which project it is.
        await new Promise(over => setTimeout(over, 1100));
    });
};
// Somebody closes the window they are in.
const close = async () => {
    await firefox.run(() => void setTimeout(() => document.getElementById("cmd_closeWindow").doCommand(), 50));
    await wait(300);
    await firefox.goTo();
};
const write = text => firefox.inPage(text => {
    document.querySelector("input").focus();
    document.execCommand("insertText", false, text);
}, text);
// Whether the page in front has its way back, and what is typed in it.
const inFront = async () => [await firefox.run(() => gBrowser.selectedBrowser.canGoBackIgnoringUserInteraction), await firefox.inPage(() => document.querySelector("input")?.value)];
// Who hears the keys in that window: the page, or the field for the address.
const keysAreIn = async group => {
    await into(group);
    return firefox.run(() => gURLBar.focused ? "the field" : document.activeElement === gBrowser.selectedBrowser ? "the page" : document.activeElement?.localName);
};
// The browser asks the box when somebody comes back to it, and once a minute. A test can't wait for that.
const meet = () => firefox.run(async () => {
    const { here } = ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync;
    here.now();
    while (here.running)
        await new Promise(over => setTimeout(over, 20));
});
// How many windows somebody has seen since the start, also those that are gone again.
const came = () => firefox.run(() => Services.prefs.getIntPref("miracle.came"));
const go = address => firefox.run(async address => {
    const browser = gBrowser.selectedBrowser;
    browser.fixupAndLoadURIString(address, { triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}) });
    do
        await new Promise(over => setTimeout(over, 30));
    while (gBrowser.selectedTab.hasAttribute("busy") || browser.currentURI.spec !== address);
}, address);

try {
    mkdirSync(join(ours.home, ".local/state/aquarius-sync"), { recursive: true });
    writeFileSync(join(ours.home, ".local/state/aquarius-sync/session.json"), JSON.stringify({ server: await box.serve(), token: "good" }));
    phone.change(session => {
        session.groups.push({ id: FILM, name: "Short film" });
        session.tabs.push(page(r.DEFAULT_GROUP, "News", 1), page(FILM, "Location", 2), page(FILM, "Casting", 3));
    });
    await phone.sync();
    ours.make(process.argv[2] ?? "/usr/lib64/firefox");
    // The door for tests opens too late to see the first windows come. So the browser counts them itself.
    appendFileSync(join(ours.app, "miracle.cfg"), 'defaultPref("miracle.came", 0);\nServices.obs.addObserver(() => defaultPref("miracle.came", getPref("miracle.came") + 1), "browser-window-before-show");\n');

    // --- a project has the pages of its group ------------------------------------------------------------------
    desktop.show("short-film");
    firefox = await start();
    await sees("a project finds the group the phone has for it", [["Short film", ["Location", "Casting", "*"], []]], screen);
    await go(site("script"));
    await sees("what is opened in it, the phone has there too", { Tabs: ["News"], "Short film": ["Location", "Casting", "script"] }, onPhone);

    desktop.show("taxes");
    await again();
    await sees("another project has its own window with its own pages", [["Short film", ["Location", "Casting", "script*"], []], ["Taxes", ["*"], []]], screen);
    await sees("the phone only hears of a project with a page in it", ["Tabs", "Short film"], async () => Object.keys(await onPhone()));

    // --- links from other apps ------------------------------------------------------------------------------------
    desktop.show("short-film");
    await use("Short film");
    desktop.show("taxes");
    await again(site("receipt"));
    await sees("a link opens where somebody is, not in the window that was used last", [["Short film", ["Location", "Casting", "script*"], []], ["Taxes", ["receipt*"], []]], screen);
    desktop.show("novel");
    await again(site("words"));
    await sees("and in a new window where there is none yet", [["Novel", ["words*"], []], ["Short film", ["Location", "Casting", "script*"], []], ["Taxes", ["receipt*"], []]], screen);
    await sees("the phone has both", { Tabs: ["News"], "Short film": ["Location", "Casting", "script"], Taxes: ["receipt"], Novel: ["words"] }, onPhone);
    await sees("and the keys are for the page, in an empty one and in a new window", ["the page", "the page"], async () => [await keysAreIn("Taxes"), await keysAreIn("Novel")]);

    desktop.show("taxes", "novel");
    await use("Novel");
    const opened = async group => (await screen()).find(([name]) => name === group)[1].map(name => name.replace("*", ""));
    await again(site("invoice"));
    await sees("a window on the other screen stays in its project", ["receipt", "invoice"], () => opened("Taxes"));
    desktop.show("short-film");
    await use("Novel");
    await again(site("poem"));
    await sees("one that somebody fetched into another project is there from then on", ["words", "poem"], () => opened("Novel"));
    await sees("a link beside another page has the keys too", ["the page", "the page"], async () => [await keysAreIn("Taxes"), await keysAreIn("Novel")]);
    for (const group of ["Taxes", "Novel"]) {
        await into(group);
        await firefox.run(() => gBrowser.removeTab(gBrowser.selectedTab));
    }
    await sees("a page that somebody closes is closed on the phone too", { Tabs: ["News"], "Short film": ["Location", "Casting", "script"], Taxes: ["receipt"], Novel: ["words"] }, onPhone);

    // --- a project gets another name ----------------------------------------------------------------------------------
    names.taxes = "Taxes 2026";
    desktop.show("taxes");
    await use("Taxes");
    await sees("a project that is called something else takes its group along", ["Tabs", "Short film", "Taxes 2026", "Novel"], async () => Object.keys(await onPhone()));

    // --- a window closes, and comes back ---------------------------------------------------------------------------------
    desktop.show("short-film");
    await use("Short film");
    await go(site("letter"));
    await write("Dear Ana, ");
    await close();
    await sees("a window that closes leaves its pages asleep in another one", ["Casting", "Location", "letter"], async () => (await screen()).flatMap(([, , behind]) => behind));
    await sees("and they are still on the phone", ["Location", "Casting", "letter"], async () => (await onPhone())["Short film"]);
    await again();
    await sees("they come back with the next window", ["Short film", ["Location", "Casting", "letter*"], []], async () => (await screen()).find(([group]) => group === "Short film"));
    await into("Short film");
    await sees("with the way back, and with what was typed", [true, "Dear Ana, "], inFront);

    // --- a page gets a window of its own ------------------------------------------------------------------------------------
    await firefox.run(() => void gBrowser.replaceTabWithWindow(gBrowser.selectedTab));
    await sees("a page in a window of its own stays in its group", [["Short film", ["Location", "Casting*"], []], ["Short film", ["letter*"], []]], async () => (await screen()).filter(([group]) => group === "Short film").sort());
    await sees("and is there once", ["letter", "Location", "Casting"], async () => (await onPhone())["Short film"].toSorted((a, b) => ["letter", "Location", "Casting"].indexOf(a) - ["letter", "Location", "Casting"].indexOf(b)));

    // --- the next morning ----------------------------------------------------------------------------------------------------
    await firefox.quit();
    desktop.show("novel");
    firefox = await start(site("mail"));
    await sees("somebody starts it with a link, and sees that page and the project", ["mail*", "words"], async () => (await screen()).flatMap(([group, pages]) => group === "Novel" ? pages : [group]).map(name => name.replace(/^words\*$/, "words")).sort());
    await sees("and only that window came", 1, came);
    await sees("and that page is in the history", ["mail"], () => firefox.run(async () => {
        const { here } = ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync;
        return (await here.visits.read("", null, 1)).map(({ title }) => title);
    }));
    await sees("all others are there, asleep", ["Casting", "Location", "letter", "receipt"], async () => (await screen()).flatMap(([, , behind]) => behind).sort());
    await sees("with what was typed in them", ["Dear Ana, "], () => firefox.run(() => gBrowser.tabs.map(tab => JSON.parse(SessionStore.getTabState(tab)).formdata).flatMap(typed => Object.values({ ...typed?.id, ...typed?.xpath }))));

    // --- what somebody does on the phone ---------------------------------------------------------------------------------------
    desktop.show("taxes");
    await again();
    await sees("a window for the taxes", ["Taxes 2026", ["receipt*"], []], async () => (await screen()).find(([group]) => group === "Taxes 2026"));
    await onPhone();
    phone.change(session => {
        const { id } = session.groups.find(({ name }) => name === "Taxes 2026");
        session.tabs = session.tabs.filter(({ group }) => group !== id);
        session.groups = session.groups.filter(group => group.id !== id);
    });
    await phone.sync();
    await meet();
    await sees("a group deleted on the phone is empty here", ["Taxes 2026", ["*"], []], async () => (await screen()).find(([group]) => group === "Taxes 2026"));
    await sees("and doesn't come back by itself", ["Tabs", "Short film", "Novel"], async () => Object.keys(await onPhone()));
    await into("Taxes 2026");
    await go(site("refund"));
    await sees("only with a page in it", ["refund"], async () => (await onPhone())["Taxes 2026"]);
    phone.change(session => {
        const id = crypto.randomUUID();
        session.groups.push({ id, name: "taxes 2026 " });
        session.tabs.push(page(id, "Bank", 4));
    });
    await phone.sync();
    await meet();
    await sees("two groups with its name become one", { Tabs: ["News"], "Short film": 3, Novel: 2, "Taxes 2026": ["refund", "Bank"] }, async () => {
        const all = await onPhone();
        return { ...all, "Short film": all["Short film"].length, Novel: all.Novel.length };
    });
    await sees("in the window too", ["Taxes 2026", ["refund*", "Bank"], []], async () => (await screen()).find(([group]) => group === "Taxes 2026"));

    // --- a project without a name ---------------------------------------------------------------------------------------------------
    names["my-project"] = "";
    desktop.show("my-project");
    await again();
    await sees("a project without a name has the first group", ["Tabs", ["News*"], []], async () => (await screen()).find(([group]) => group === "Tabs"));
    names["my-project"] = "Everything else";
    desktop.show("my-project");
    await use("Tabs");
    await go(site("weather"));
    await sees("and keeps it, with its name on the phone", ["weather"], async () => (await onPhone()).Tabs);

    // --- beside a private window -------------------------------------------------------------------------------------------
    // Nobody is there to take the pages of the last window then.
    await firefox.quit();
    desktop.show("my-project");
    firefox = await start();
    await into("Tabs");
    const everything = await onPhone(), secret = await firefox.run(async () => {
        const window = OpenBrowserWindow({ private: true }), { NavigableManager } = ChromeUtils.importESModule("chrome://remote/content/shared/NavigableManager.sys.mjs");
        await window.delayedStartupPromise;
        return NavigableManager.getIdForBrowsingContext(window.browsingContext);
    });
    await go(site("forecast"));
    await write("Tomorrow");
    await close();
    await sees("only a private window is left", [], screen);
    phone.change(session => session.tabs = session.tabs.filter(({ title }) => title !== "Bank"));
    await phone.sync();
    await firefox.goTo(secret);
    await meet();
    await again();
    const rest = { ...everything, Tabs: ["forecast"], "Taxes 2026": ["refund"] }, behind = Object.entries(rest).flatMap(([group, pages]) => group === "Tabs" ? [] : pages).sort();
    await sees("the last window comes back with all pages, except what the phone closed", [["Tabs", ["forecast*"], behind]], screen);
    await into("Tabs");
    await sees("and with what was typed there", [true, "Tomorrow"], inFront);
    await close();
    await firefox.goTo(secret);
    await firefox.run(() => void SessionStore.undoCloseWindow(0));
    await sees("whoever reopens it has no page twice", [["Tabs", ["forecast*"], behind]], screen);
    await sees("on the phone neither", rest, onPhone);

    await again(site("news"));
    desktop.show("novel");
    await again();
    await sees("two windows, in two projects", ["Novel", "Tabs"], async () => (await screen()).map(([group]) => group));
    rest.Tabs = ["forecast", "news"];
    await sees("the phone has the news too", rest, onPhone);
    await firefox.quit();
    firefox = await start("--private-window");
    await sees("somebody can begin with a private window", [], screen);
    await again();
    await sees("and the pages come with the first other one", [["Novel", rest.Novel, [...rest.Tabs, ...rest["Short film"], ...rest["Taxes 2026"]].sort()]], async () => (await screen()).map(([group, pages, behind]) => [group, pages.map(name => name.replace("*", "")), behind]));
    await sees("each of them once", rest, onPhone);

    // --- a morning in a project where it wasn't open -------------------------------------------------------------------------
    desktop.show("short-film");
    await again();
    await sees("again two windows", ["Novel", "Short film"], async () => (await screen()).map(([group]) => group));
    await firefox.quit();
    names.podcast = "Podcast";
    desktop.show("podcast");
    firefox = await start();
    await sees("it starts with an empty page, and all others are there, asleep", [["Podcast", ["*"], Object.values(rest).flat().sort()]], screen);
    await sees("no other window came", 1, came);
    desktop.show("short-film");
    await again();
    await sees("they come back in their project", rest["Short film"], async () => (await screen()).find(([group]) => group === "Short film")?.[1].map(name => name.replace("*", "")));
    await into("Short film");
    await firefox.run(() => void (gBrowser.selectedTab = gBrowser.tabs.find(tab => tab.label === "letter")));
    await sees("and what somebody typed days ago is still in its page", [true, "Dear Ana, "], inFront);
    await sees("on the phone nothing happened", rest, onPhone);
} catch (error) {
    fail(`it broke off: ${error.stack}`);
}
await finish(ours, "projects");
