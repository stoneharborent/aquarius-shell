// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pages.mjs: the pages in Firefox's windows, and their records
// =============================================================================
// Every page has an id that stays with it, also when Firefox starts again: Firefox keeps
// it together with the page. A window shows one group. The pages of the others are
// hidden, or not there at all until somebody wants to see them.
//
//   - A page only counts as closed when somebody closed it. A window that closes leaves
//     its pages asleep in another one, where nobody sees them, and they come back with the
//     next window. So each of them keeps its way back, and what was typed in it. If only a
//     private window is left, Firefox itself keeps them until then.
//   - What another device opened comes in asleep. It loads when somebody looks at it.
//   - An open page keeps showing what it shows, whatever another device did with it. The
//     next step somebody makes in it is what the others get. So two devices never pull a
//     page to and fro.
//   - An empty page, a page of Firefox itself, or a file of this computer has no record.
// =============================================================================
import { GROUP, ID, SEEN, SHOWN, TITLE } from "./last.mjs";
import { part } from "./parts.mjs";
import { openProject } from "./projects.mjs";
import { DEFAULT_GROUP, isWeb, sessionOf, weave } from "./records.mjs";

const { BrowserWindowTracker } = part("resource:///modules/BrowserWindowTracker.sys.mjs");
const { setTimeout } = part("resource://gre/modules/Timer.sys.mjs");

const HOUR = 3600000, SETTLED = 1000;
const ASLEEP = { createLazyBrowser: true, inBackground: true, skipAnimation: true, skipBackgroundNotify: true };

const windowOf = tab => tab.ownerDocument.defaultView;
const read = (tab, name) => windowOf(tab).SessionStore.getCustomTabValue(tab, name);
const write = (tab, name, value) => windowOf(tab).SessionStore.setCustomTabValue(tab, name, value);
export const isAsleep = tab => !tab.linkedPanel;
// Nobody would miss it. Firefox itself can't say that of a page that sleeps, and it also calls one
// empty that is just waking up.
export const isEmpty = tab => !read(tab, ID) && (isAsleep(tab) ? windowOf(tab).isBlankPageURL(tab.linkedBrowser.currentURI.spec) : tab.isEmpty);

// The one that was used last comes first. Private windows are never looked at, and one that still
// opens isn't there yet.
const everyWindow = () => BrowserWindowTracker.getOrderedWindows({ private: false }).filter(window => !window.closed && window.toolbar.visible);
const isReady = window => window.gBrowserInit?.delayedStartupFinished === true;
export const windows = () => everyWindow().filter(isReady);
export const areReady = () => everyWindow().every(isReady);
export const tabsIn = window => [...window.gBrowser.tabs].filter(tab => !tab.closing);

export function addressOf(tab) {
    const address = tab.linkedBrowser.currentURI?.spec ?? "", plain = address.startsWith("about:reader?") ? new URLSearchParams(address.slice(13)).get("url") ?? "" : address;
    return isWeb(plain) ? plain : "";
}
export function titleOf(tab) {
    // First, because Firefox wakes a page up when it is asked for more than its address.
    if (isAsleep(tab))
        return tab.label;
    // Not what stands there in place of a page, like "Problem loading page".
    const { currentURI, documentURI, contentTitle } = tab.linkedBrowser;
    return documentURI?.scheme === currentURI?.scheme && contentTitle || "";
}
// What was closed in this window a moment ago, the last one first, and only in the project it shows.
export function closedIn(window) {
    const { SessionStore } = window, group = SessionStore.getCustomWindowValue(window, GROUP);
    return SessionStore.getClosedTabDataForWindow(window).filter(({ state }) => (state.extData?.[GROUP] ?? "") === group)
        .map(({ closedId, title, state }) => ({ id: closedId, title: state.extData?.[TITLE] ?? title, url: state.entries[(state.index || state.entries.length) - 1]?.url ?? "" }));
}
// Where it was when that was written down the last time. A page that wakes up is blank until its site answers.
export const wasAt = tab => read(tab, SHOWN);
// Somebody went on in it, and that isn't written down yet.
const isFurther = tab => addressOf(tab) !== "" && addressOf(tab) !== read(tab, SHOWN);
// It wasn't opened to be empty. The first page of a window can still be on its way.
function hasLink(window) {
    const address = window.arguments?.[0] ?? "";
    return address !== "" && !window.isBlankPageURL(address);
}
const lastSeen = tabs => tabs.toSorted((one, other) => read(one, SEEN) < read(other, SEEN) ? 1 : -1)[0];

export class Pages {
    // `changed` is told when there is something new to look at.
    constructor(book, projects, changed) {
        this.book = book;
        this.projects = projects;
        this.changed = changed;
        this.project = new WeakMap();   // the project each window is in
        this.meant = new WeakMap();     // the group a new window is opened for
        this.closed = new Set();        // closed here, and not written down yet
        this.areBack = false;           // the windows of the last time
        this.fresh = new WeakSet();     // their title counts. Later ones like "(3) Inbox" don't
        this.settled = new WeakSet();   // windows that have the pages they came for
        this.given = new Set();         // pages that went to another project a moment ago
    }

    // --- what happens in a window -----------------------------------------------------------
    watch(window) {
        const { gBrowser } = window, now = () => new Date().toISOString();
        const on = (name, hear) => gBrowser.tabContainer.addEventListener(name, event => {
            hear(event.target, event.detail);
            this.changed();
        });
        on("TabOpen", tab => read(tab, GROUP) || write(tab, GROUP, this.groupIn(window)));
        on("TabMove", () => {});
        // Firefox remembers a closed page by the words on its tab. When a site couldn't be reached, they only
        // say that.
        gBrowser.tabContainer.addEventListener("TabClose", ({ target: tab }) => write(tab, TITLE, titleOf(tab)), true);
        on("TabClose", (tab, { adoptedBy }) => {
            const id = read(tab, ID);
            if (id && !adoptedBy)
                this.closed.add(id);
        });
        // Only when somebody leaves a page it counts as seen. Otherwise one that was just closed on the
        // phone would come back because it is in front here.
        const seen = tab => write(tab, SEEN, now());
        on("TabSelect", (tab, { previousTab }) => {
            this.fresh.add(tab);
            if (previousTab && !previousTab.closing) {
                this.fresh.add(previousTab);
                seen(previousTab);
            }
            if (this.groupOf(tab) === this.groupIn(window))
                return;
            // Somebody went to a page of another group, for example from the address field. Or
            // the last page of this one was closed, and then an empty one takes its place.
            if (previousTab?.closing)
                this.fill(window);
            else
                this.turnTo(window, this.groupOf(tab));
        });
        gBrowser.tabContainer.addEventListener("TabAttrModified", ({ target: tab, detail }) => {
            if (this.fresh.has(tab) && detail.changed.includes("label"))
                this.changed();
        });
        gBrowser.addTabsProgressListener({
            onLocationChange: (_browser, progress) => {
                if (progress.isTopLevel)
                    this.changed();
            },
        });
        window.addEventListener("deactivate", () => {
            seen(gBrowser.selectedTab);
            this.changed();
        });
        let later = 0;
        window.addEventListener("activate", () => {
            // The desktop writes down which project is open while it already brings the windows. So
            // while somebody goes from one to another, nobody knows for sure where a window is.
            const project = openProject()?.key;
            window.clearTimeout(later);
            later = window.setTimeout(() => {
                if (openProject()?.key === project && Services.focus.activeWindow === window)
                    this.stay(window);
                if (this.projects.follow())
                    this.show([]);
            }, SETTLED);
        });
        // Firefox asks here whether it may close. It has to wait until its pages are somewhere else.
        const { WindowIsClosing } = window;
        window.WindowIsClosing = window.onclose = event => {
            const may = WindowIsClosing(event);
            if (!may)
                return false;
            if (!windows().some(one => one !== window)) {
                seen(gBrowser.selectedTab);
                return true;
            }
            this.leave(window);
            return false;
        };
    }

    // --- a window comes, and goes ----------------------------------------------------------------
    // The windows of the last time were in other projects too, and now they would all be in the
    // one that is open. So only what belongs there stays on the screen.
    async begin() {
        this.areBack = true;
        const all = windows(), group = this.projects.group();
        // Their first page still goes into the tab that is in front, whichever that is.
        await Promise.all(all.map(window => window.gBrowserInit.uriToLoadPromise));
        if (group === undefined) {
            await Promise.all(all.map(window => this.enter(window)));
            return;
        }
        // Somebody can start it with a link, and that page has no group yet.
        const right = all.filter(window => this.groupIn(window) === group || hasLink(window)), stay = right.length > 0 ? right : all.slice(0, 1);
        const fresh = all.flatMap(tabsIn).filter(tab => !read(tab, GROUP));
        fresh.forEach(tab => write(tab, GROUP, group));
        await Promise.all(all.filter(window => !stay.includes(window)).map(window => this.leave(window, stay[0], fresh)));
        for (const window of stay) {
            this.stay(window);
            this.turnTo(window, group);
            this.greet(window, fresh);
        }
    }
    isSettled(window) {
        return this.settled.has(window);
    }
    // The group a new window is for, or nothing if it isn't for a certain one.
    goalOf(window) {
        const own = [this.meant.get(window), window.SessionStore.getCustomWindowValue(window, GROUP), ...tabsIn(window).map(tab => read(tab, GROUP))];
        return own.find(group => this.isGroup(group)) ?? this.projects.group();
    }
    // A new window shows the group of the page it was made for, or of the project somebody is in,
    // or it goes on with the group of the window before.
    async enter(window) {
        await window.gBrowserInit.uriToLoadPromise;
        const fresh = tabsIn(window).filter(tab => !read(tab, GROUP)), before = windows().find(one => one !== window), goal = this.goalOf(window);
        const last = this.fetch(window), group = goal ?? (before ? this.groupIn(before) : this.isGroup(last) ? last : DEFAULT_GROUP);
        fresh.forEach(tab => write(tab, GROUP, group));
        this.catchUp(window);
        this.stay(window);
        this.turnTo(window, group);
        this.greet(window, fresh);
    }
    // Whoever comes back to a project sees the page of the last time there, and not the empty one that
    // the window came with.
    greet(window, fresh) {
        this.settled.add(window);
        const { gBrowser } = window, more = tabsIn(window).filter(tab => !tab.hidden && !fresh.includes(tab)), close = tab => gBrowser.removeTab(tab, { animate: false });
        // An empty one was meant to be in front (last.mjs), and now a link is.
        tabsIn(window).filter(tab => fresh.includes(tab) && isAsleep(tab) && isEmpty(tab)).forEach(close);
        if (more.length === 0 || hasLink(window))
            return;
        if (!more.includes(gBrowser.selectedTab))
            gBrowser.selectedTab = lastSeen(more);
        tabsIn(window).filter(tab => fresh.includes(tab) && !read(tab, ID) && addressOf(tab) === "").forEach(close);
    }
    // Brings the pages of the windows that Firefox kept, asleep and with everything they had. Gives the
    // group that the last of them showed.
    fetch(window) {
        const { SessionStore, gBrowser } = window, kept = SessionStore.getClosedWindowData(), isOurs = ({ tabs }) => tabs.some(({ extData }) => extData?.[GROUP]);
        for (const state of kept.filter(isOurs).flatMap(({ tabs }) => tabs)) {
            const { url = "" } = state.entries[(state.index || state.entries.length) - 1] ?? {};
            if (url !== "" && !window.isBlankPageURL(url))
                window.SessionStore.setTabState(gBrowser.addTrustedTab(url, ASLEEP), state);
        }
        // Whoever reopens a closed window would have them twice. The later ones move up when one is gone.
        for (let at = kept.length - 1; at >= 0; at--) {
            if (isOurs(kept[at]))
                SessionStore.forgetClosedWindow(at);
        }
        return kept.find(isOurs)?.extData?.[GROUP];
    }
    // What another device did in the meantime with the pages that come back in this window.
    catchUp(window) {
        for (const tab of tabsIn(window)) {
            const record = this.book.records.get(read(tab, ID));
            if (record?.deletedAt)
                window.gBrowser.removeTab(tab, { animate: false, skipPermitUnload: true, closeWindowWithLastTab: false });
            else if (record)
                this.adopt(record.id, tab, record.fields);
        }
    }
    // Its pages go to another window, and sleep there. An empty one that it came with doesn't.
    async leave(window, to = null, fresh = []) {
        const { gBrowser } = window;
        // Firefox only writes down now and then what somebody typed, and where they were before. A page
        // that hangs can't stop it for long.
        await Promise.race([Promise.all(tabsIn(window).map(tab => gBrowser.prepareDiscardBrowser(tab))), new Promise(over => setTimeout(over, SETTLED))]);
        try {
            const other = to ?? windows().find(one => one !== window);
            if (!other || window.closed)
                return;
            // With an empty one in front no other wakes up to take its place. And the window stays until
            // they are all gone: a last page that takes it along would lose what was typed.
            gBrowser.selectedTab = gBrowser.addTrustedTab(window.BROWSER_NEW_TAB_URL, { skipAnimation: true });
            const moved = tabsIn(window).filter(tab => !isEmpty(tab) && (!fresh.includes(tab) || addressOf(tab))).map(tab => this.move(tab, other)).filter(tab => tab);
            this.fill(other);
            moved.forEach(tab => this.sleep(tab));
        } finally {
            window.close();
        }
    }
    // Firefox loses our notes on a page that sleeps on the way to another window.
    move(tab, window) {
        const notes = [ID, GROUP, SEEN, SHOWN].map(name => [name, read(tab, name)]), moved = window.gBrowser.adoptTab(tab);
        if (moved)
            notes.forEach(([name, value]) => write(moved, name, value));
        return moved;
    }
    async sleep(tab) {
        const { gBrowser } = windowOf(tab);
        if (isAsleep(tab))
            return;
        await gBrowser.prepareDiscardBrowser(tab);
        // When there was no connection, it is still called what it was called before.
        const title = titleOf(tab) || this.book.records.get(read(tab, ID))?.fields.title;
        gBrowser.discardBrowser(tab, { forceDiscard: true, renderDiscarded: false, skipOnClose: false });
        if (title)
            gBrowser.setInitialTabTitle(tab, title);
        this.fill(windowOf(tab));
    }
    // A window is in the project that was open when it came, or when somebody last used it.
    stay(window) {
        const project = openProject();
        if (project && !project.shown.includes(this.project.get(window)))
            this.project.set(window, project.key);
    }
    // Where a link from another app belongs: into the window that was used last in this project.
    // Null says that there is none yet, and nothing that there are no projects.
    windowHere() {
        const project = openProject();
        return project ? windows().find(window => this.project.get(window) === project.key) ?? null : undefined;
    }
    // To the pages of another group. The windows of its project are somewhere else, so the whole desktop
    // goes there. A group without a project, like one from the phone, is shown right here.
    async visit(window, group) {
        const key = this.projects.projectOf(group), isThere = key && key !== this.project.get(window) && await this.projects.goTo(key), all = windows();
        const right = all.find(one => this.groupIn(one) === group) ?? (isThere ? all.find(one => this.project.get(one) === key) : window);
        if (right) {
            this.turnTo(right, group);
            right.focus();
            return;
        }
        const first = window.OpenBrowserWindow();
        this.project.set(first, key);
        this.meant.set(first, group);
    }
    // Somebody puts a page into another group. It sleeps there, and is the first one they see when they come.
    give(tab, group) {
        write(tab, GROUP, group);
        write(tab, SEEN, new Date().toISOString());
        this.given.add(read(tab, ID));
        this.fill(windowOf(tab));
        windowOf(tab).gBrowser.moveTabToEnd(tab);
        this.sleep(tab);
        this.changed();
    }
    // A link doesn't have to leave an empty page behind.
    hasRoom(window) {
        return isEmpty(window.gBrowser.selectedTab);
    }

    // --- how it looks now ------------------------------------------------------------------------
    groupIn(window) {
        return window.SessionStore.getCustomWindowValue(window, GROUP) || DEFAULT_GROUP;
    }
    groupOf(tab) {
        const group = read(tab, GROUP);
        return this.isGroup(group) ? group : DEFAULT_GROUP;
    }
    // Every group there is, also those nobody else knows of yet.
    groups() {
        return [...sessionOf(this.book).groups, ...this.projects.waiting];
    }
    isGroup(id) {
        return this.projects.isThere(id) || this.projects.waiting.some(group => group.id === id);
    }
    // As long as those of the last time are on their way, there are none. Otherwise their pages would
    // come a second time, from the records.
    get windows() {
        return this.areBack ? windows() : [];
    }
    // Every page that has a record, by its id. A tab that was doubled comes after the first one
    // and has its name, so it gets one of its own.
    open() {
        const all = new Map();
        for (const tab of this.windows.flatMap(tabsIn)) {
            const id = read(tab, ID);
            if (id && !all.has(id)) {
                all.set(id, tab);
            } else if (addressOf(tab)) {
                const own = Services.uuid.generateUUID().toString().slice(1, -1);
                write(tab, ID, own);
                write(tab, SHOWN, "");
                all.set(own, tab);
            }
        }
        return all;
    }
    // For noteSession(): what is on the screen, and what isn't there right now.
    look() {
        const tabs = this.open(), session = sessionOf(this.book), known = new Map(session.tabs.filter(tab => !this.closed.has(tab.id)).map(tab => [tab.id, tab]));
        this.closed.clear();
        const isPage = id => known.has(id) || tabs.has(id) && addressOf(tabs.get(id)) !== "";
        // What went to another project comes last there, as a new page would.
        const order = weave([...known.keys()], this.windows.map(window => tabsIn(window).map(tab => read(tab, ID)).filter(isPage))).toSorted((a, b) => this.given.has(a) - this.given.has(b));
        this.given.clear();
        const pages = order.map(id => tabs.has(id) ? this.describe(id, tabs.get(id), known.get(id)) : known.get(id));
        return {
            // The first group is there without a record. Whoever gave it a name on another
            // device doesn't lose it to a new computer.
            groups: [...session.groups.filter(group => this.book.records.has(group.id)), ...this.projects.waiting.filter(({ id }) => pages.some(page => page.group === id))],
            tabs: pages,
        };
    }
    describe(id, tab, known) {
        const address = addressOf(tab), moved = isFurther(tab), title = titleOf(tab);
        if (moved) {
            write(tab, SHOWN, address);
            this.fresh.add(tab);
        }
        const takes = this.fresh.has(tab) && title !== "" && address !== "";
        if (takes)
            this.fresh.delete(tab);
        // Somebody who reads one page for days still has it. Other devices close what nobody
        // looked at for a week.
        const window = windowOf(tab), seen = read(tab, SEEN);
        if (!seen || tab.selected && Services.focus.activeWindow === window && Date.now() - Date.parse(seen) > HOUR)
            write(tab, SEEN, known?.seen && !seen ? known.seen : new Date().toISOString());
        return { id, group: this.groupOf(tab), url: moved ? address : known?.url || address, title: takes || !known ? title : known.title, seen: read(tab, SEEN) };
    }

    // --- what another device did -------------------------------------------------------------------
    async show(changed) {
        for (const [from, to] of this.projects.join()) {
            for (const window of this.windows) {
                tabsIn(window).filter(tab => read(tab, GROUP) === from).forEach(tab => write(tab, GROUP, to));
                if (this.groupIn(window) === from)
                    window.SessionStore.setCustomWindowValue(window, GROUP, to);
            }
        }
        const tabs = this.open();
        for (const { id, type, fields, deletedAt } of changed) {
            const tab = type === "Tab" ? tabs.get(id) : null;
            if (!tab || tab.closing)
                continue;
            if (deletedAt)
                await this.shut(tab);
            else
                this.adopt(id, tab, fields);
        }
        for (const window of this.windows)
            this.isGroup(this.groupIn(window)) ? this.fill(window) : this.turnTo(window, this.projects.group() ?? DEFAULT_GROUP);
    }
    async shut(tab) {
        // A letter that is half written stays, and then it comes back on the others too.
        if (!isAsleep(tab) && !(await tab.linkedBrowser.asyncPermitUnload("dontUnload")).permitUnload) {
            this.changed();
            return;
        }
        if (tab.closing)
            return;
        windowOf(tab).gBrowser.removeTab(tab, { animate: false, skipPermitUnload: true, closeWindowWithLastTab: false });
    }
    adopt(id, tab, { groupID, url, title, lastViewed }) {
        if (groupID)
            write(tab, GROUP, groupID.toLowerCase());
        if (lastViewed > read(tab, SEEN))
            write(tab, SEEN, lastViewed);
        if (!isAsleep(tab) || !isWeb(url) || url === addressOf(tab) || isFurther(tab))
            return;
        // A page that sleeps can't be told another address, so another one takes its place.
        const window = windowOf(tab);
        write(tab, ID, "");
        this.add(window, { id, group: this.groupOf(tab), url, title, seen: read(tab, SEEN) }, window.gBrowser.tabs.indexOf(tab));
        window.gBrowser.removeTab(tab, { animate: false, skipSessionStore: true, closeWindowWithLastTab: false });
    }
    add(window, { id, group, url, title, seen }, tabIndex) {
        const tab = window.gBrowser.addTrustedTab(url, { ...ASLEEP, lazyTabTitle: title || url, tabIndex });
        for (const [name, value] of [[ID, id], [GROUP, group], [SEEN, seen], [SHOWN, url]])
            write(tab, name, value);
        return tab;
    }

    // --- one group in one window -------------------------------------------------------------------
    // Shows this group, and goes to the page in it that was looked at last.
    turnTo(window, group) {
        window.SessionStore.setCustomWindowValue(window, GROUP, group);
        this.fill(window);
    }
    // Brings the window to what the records say: every page of its group is there, in order,
    // and no other one is seen.
    fill(window) {
        const { gBrowser } = window, group = this.groupIn(window), session = sessionOf(this.book), tabs = this.open();
        for (const page of session.tabs.filter(page => page.group === group && isWeb(page.url) && !this.closed.has(page.id))) {
            const tab = tabs.get(page.id);
            if (!tab)
                this.add(window, page);
            else if (tab.hidden && windowOf(tab) !== window)
                this.move(tab, window);
        }
        const mine = tabsIn(window).filter(tab => this.groupOf(tab) === group);
        mine.forEach(tab => gBrowser.showTab(tab));
        if (!mine.includes(gBrowser.selectedTab)) {
            gBrowser.selectedTab = lastSeen(mine) ?? gBrowser.addTrustedTab(window.BROWSER_NEW_TAB_URL);
        }
        for (const tab of tabsIn(window).filter(tab => this.groupOf(tab) !== group))
            isEmpty(tab) ? gBrowser.removeTab(tab, { animate: false }) : gBrowser.hideTab(tab);
        // Only the places of pages with a record change hands. The others stay beside them.
        const place = new Map(session.tabs.map((page, at) => [page.id, at])), here = tabsIn(window).filter(tab => place.has(read(tab, ID)));
        const slots = here.map(tab => gBrowser.tabs.indexOf(tab));
        here.toSorted((a, b) => place.get(read(a, ID)) - place.get(read(b, ID))).forEach((tab, at) => gBrowser.moveTabTo(tab, { tabIndex: slots[at] }));
        // An empty one waits at the end, where "New page" stands in the column. So that is where a page
        // stays when somebody begins one there, also while it is on its way. One that a link opened stays
        // beside the page with the link.
        const isNew = tab => !read(tab, ID) && !tab.openerTab && window.isBlankPageURL(tab.linkedBrowser.currentURI.spec);
        tabsIn(window).filter(tab => !tab.hidden && isNew(tab)).forEach(tab => gBrowser.moveTabToEnd(tab));
    }
}
