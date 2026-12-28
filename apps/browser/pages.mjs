// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pages.mjs: the pages in Firefox's windows, and their records
// =============================================================================
// Every page has an id that stays with it, also when Firefox starts again: Firefox keeps
// it together with the page. A window shows one group. The pages of the others are
// hidden, or not there at all until somebody wants to see them.
//
//   - A page only counts as closed when somebody closed it. A window that closes takes
//     its pages off the screen, and they come back with the next one.
//   - What another device opened comes in asleep. It loads when somebody looks at it.
//   - An open page keeps showing what it shows, whatever another device did with it. The
//     next step somebody makes in it is what the others get. So two devices never pull a
//     page to and fro.
//   - An empty page, a page of Firefox itself, or a file of this computer has no record.
// =============================================================================
import { PrivateBrowsingUtils } from "resource://gre/modules/PrivateBrowsingUtils.sys.mjs";
import { DEFAULT_GROUP, isWeb, sessionOf, weave } from "./records.mjs";

const ID = "miracle-id", GROUP = "miracle-group", SEEN = "miracle-seen", SHOWN = "miracle-shown";
const HOUR = 3600000;

const windowOf = tab => tab.ownerDocument.defaultView;
const read = (tab, name) => windowOf(tab).SessionStore.getCustomTabValue(tab, name);
const write = (tab, name, value) => windowOf(tab).SessionStore.setCustomTabValue(tab, name, value);
const isAsleep = tab => !tab.linkedPanel;

// Private windows are never looked at.
export function windows() {
    return [...Services.wm.getEnumerator("navigator:browser")].filter(window =>
        !window.closed && window.gBrowserInit?.delayedStartupFinished && window.toolbar.visible && !PrivateBrowsingUtils.isWindowPrivate(window));
}
const tabsIn = window => [...window.gBrowser.tabs].filter(tab => !tab.closing);

function addressOf(tab) {
    const address = tab.linkedBrowser.currentURI?.spec ?? "", plain = address.startsWith("about:reader?") ? new URLSearchParams(address.slice(13)).get("url") ?? "" : address;
    return isWeb(plain) ? plain : "";
}
const titleOf = tab => isAsleep(tab) ? tab.label : tab.linkedBrowser.contentTitle || "";

export class Pages {
    // `changed` is told when there is something new to look at.
    constructor(book, changed) {
        this.book = book;
        this.changed = changed;
        this.closed = new Set();        // closed here, and not written down yet
        this.fresh = new WeakSet();     // their title counts. Later ones like "(3) Inbox" don't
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
        on("TabClose", (tab, { adoptedBy }) => {
            const id = read(tab, ID);
            if (id && !adoptedBy)
                this.closed.add(id);
        });
        on("TabSelect", (tab, { previousTab }) => {
            for (const one of [tab, previousTab].filter(one => one && !one.closing)) {
                write(one, SEEN, now());
                this.fresh.add(one);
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
        window.addEventListener("activate", () => {
            write(gBrowser.selectedTab, SEEN, now());
            this.changed();
        });
    }

    // --- how it looks now ------------------------------------------------------------------------
    groupIn(window) {
        return window.SessionStore.getCustomWindowValue(window, GROUP) || DEFAULT_GROUP;
    }
    groupOf(tab) {
        const group = read(tab, GROUP), known = this.book.records.get(group);
        return known && !known.deletedAt ? group : DEFAULT_GROUP;
    }
    // Every page that has a record, by its id. A tab that was doubled comes after the first one
    // and has its name, so it gets one of its own.
    open() {
        const all = new Map();
        for (const tab of windows().flatMap(tabsIn)) {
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
        const order = weave([...known.keys()], windows().map(window => tabsIn(window).map(tab => read(tab, ID)).filter(isPage)));
        return {
            // The first group is there without a record. Whoever gave it a name on another
            // device doesn't lose it to a new computer.
            groups: session.groups.filter(group => this.book.records.has(group.id)),
            tabs: order.map(id => tabs.has(id) ? this.describe(id, tabs.get(id), known.get(id)) : known.get(id)),
        };
    }
    describe(id, tab, known) {
        const address = addressOf(tab), moved = address !== "" && address !== read(tab, SHOWN), title = titleOf(tab);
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
        windows().forEach(window => this.fill(window));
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
        if (!isAsleep(tab) || !isWeb(url) || url === addressOf(tab))
            return;
        // A page that sleeps can't be told another address, so another one takes its place.
        const window = windowOf(tab);
        write(tab, ID, "");
        this.add(window, { id, group: this.groupOf(tab), url, title, seen: read(tab, SEEN) }, window.gBrowser.tabs.indexOf(tab));
        window.gBrowser.removeTab(tab, { animate: false, skipSessionStore: true, closeWindowWithLastTab: false });
    }
    add(window, { id, group, url, title, seen }, tabIndex) {
        const tab = window.gBrowser.addTab(url, { createLazyBrowser: true, lazyTabTitle: title || url, tabIndex, inBackground: true, skipAnimation: true, skipBackgroundNotify: true,
            triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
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
                gBrowser.adoptTab(tab);
        }
        const mine = tabsIn(window).filter(tab => this.groupOf(tab) === group);
        mine.forEach(tab => gBrowser.showTab(tab));
        if (!mine.includes(gBrowser.selectedTab)) {
            const last = mine.toSorted((a, b) => read(a, SEEN) < read(b, SEEN) ? 1 : -1)[0];
            gBrowser.selectedTab = last ?? gBrowser.addTrustedTab(window.BROWSER_NEW_TAB_URL);
        }
        tabsIn(window).filter(tab => this.groupOf(tab) !== group).forEach(tab => gBrowser.hideTab(tab));
        // Only the places of pages with a record change hands. The others stay beside them.
        const place = new Map(session.tabs.map((page, at) => [page.id, at])), here = tabsIn(window).filter(tab => place.has(read(tab, ID)));
        const slots = here.map(tab => gBrowser.tabs.indexOf(tab));
        here.toSorted((a, b) => place.get(read(a, ID)) - place.get(read(b, ID))).forEach((tab, at) => gBrowser.moveTabTo(tab, { tabIndex: slots[at] }));
    }
}
