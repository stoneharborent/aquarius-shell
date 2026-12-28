// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// shown.mjs: what there is to show in a window
// =============================================================================
// The pages in it, the other projects, and the favorites, without a word on how any of
// that looks. A window is there before the records are read. Its pages come from Firefox,
// so they can be shown at once, and the rest joins them a moment later.
//
// A private window has its own pages, and the favorites. It knows nothing of projects.
// =============================================================================
import { addressOf, isAsleep, isEmpty, tabsIn, titleOf } from "./pages.mjs";
import { part } from "./parts.mjs";
import { openProject } from "./projects.mjs";
import { DEFAULT_GROUP, plainAddress, sessionOf } from "./records.mjs";
import { NEWS, Sync } from "./sync.mjs";

const { PlacesUtils } = part("resource://gre/modules/PlacesUtils.sys.mjs");
const { PrivateBrowsingUtils } = part("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");

const NO_NAME = "My project";           // the desktop calls it that too
const EVENTS = ["TabOpen", "TabClose", "TabSelect", "TabMove", "TabShow", "TabHide", "TabAttrModified"];
const tellAll = () => Services.obs.notifyObservers(null, NEWS);

// A name that only looks like a well-known one is written so that it doesn't.
function hostOf(address) {
    try {
        return Services.io.newURI(address).displayHost.replace(/^www\./, "");
    } catch {
        return "";
    }
}

// The picture of a site, for a page that sleeps and for a favorite. Firefox has it if somebody was
// there on this computer. Nobody goes there to fetch one.
const pictures = new Map();
function pictureOf(address) {
    if (!pictures.has(address)) {
        pictures.set(address, "");
        PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(address)).then(picture => {
            if (picture) {
                pictures.set(address, `page-icon:${address}`);
                tellAll();
            }
        }, error => console.error("MiracleOS:", error));
    }
    return pictures.get(address);
}
PlacesObservers.addListener(["favicon-changed"], events => {
    if (events.filter(({ url }) => pictures.delete(url)).length > 0)
        tellAll();
});

export class Shown {
    // `tell` hears that something is different. That is once for everything that happened since
    // the last picture on the screen, and not at all while nobody can see the window.
    constructor(window, tell) {
        this.window = window;
        this.isPrivate = PrivateBrowsingUtils.isWindowPrivate(window);
        this.places = new WeakMap();    // what was shown of a page the last time
        let next = 0;
        const soon = () => next ||= window.requestAnimationFrame(() => {
            next = 0;
            tell();
        });
        EVENTS.forEach(name => window.gBrowser.tabContainer.addEventListener(name, soon));
        window.gBrowser.addTabsProgressListener({ onLocationChange: soon });
        Services.obs.addObserver(soon, NEWS);
        window.addEventListener("unload", () => Services.obs.removeObserver(soon, NEWS), { once: true });
    }

    // --- what is there --------------------------------------------------------------------------
    // The project somebody is in.
    get name() {
        if (this.isPrivate)
            return "Private";
        const pages = Sync.here?.pages, project = openProject();
        if (!pages)
            return project ? project.names[project.key] || NO_NAME : "";
        const group = pages.groups().find(({ id }) => id === pages.groupIn(this.window));
        return group ? nameOf(group, pages) : "";
    }
    // Every page in their order. An empty one isn't a page yet.
    get pages() {
        const { gBrowser } = this.window;
        return tabsIn(this.window).filter(tab => !tab.hidden && !isEmpty(tab)).map(tab => {
            const { address, title } = this.placeOf(tab), host = hostOf(address);
            return {
                tab, host, title: title || host || tab.label,
                picture: tab.getAttribute("image") || (this.isPrivate || address === "" ? "" : pictureOf(address)),
                inFront: tab === gBrowser.selectedTab, sleeps: isAsleep(tab), loads: tab.hasAttribute("busy"),
                sound: tab.hasAttribute("muted") ? "off" : tab.hasAttribute("soundplaying") ? "on" : "",
                uses: tab.getAttribute("sharing") ?? "",            // "camera", "microphone" or "screen"
            };
        });
    }
    // Where it is, and what it is called. One that wakes up is blank for a moment, and every page is
    // without a title until it has loaded. Then it keeps the one it had.
    placeOf(tab) {
        const before = this.places.get(tab);
        if (before && this.isWaking(tab))
            return before;
        const address = addressOf(tab), place = { address, title: titleOf(tab) || (before?.address === address ? before.title : "") };
        this.places.set(tab, place);
        return place;
    }
    isWaking(tab) {
        return this.window.SessionStore.isTabRestoring(tab);
    }
    // Nothing is open in the page in front: that is where the favorites are.
    get isStart() {
        const { gBrowser } = this.window, tab = gBrowser.selectedTab;
        return !this.isWaking(tab) && !tab.hasAttribute("busy") && this.window.isBlankPageURL(tab.linkedBrowser.currentURI.spec);
    }
    // What is open elsewhere, with how many pages that is.
    get others() {
        const pages = this.isPrivate ? null : Sync.here?.pages;
        if (!pages)
            return [];
        const count = Object.groupBy(sessionOf(pages.book).tabs, ({ group }) => group);
        return pages.groups().filter(({ id }) => id !== pages.groupIn(this.window) && count[id]).map(group => ({ id: group.id, name: nameOf(group, pages), count: count[group.id].length }));
    }
    get favorites() {
        return Sync.here ? sessionOf(Sync.here.book).favorites.map(one => ({ ...one, host: hostOf(one.url), picture: pictureOf(one.url) })) : [];
    }
    // The favorite that is the page in front, if it is one.
    get favorite() {
        const { address } = this.placeOf(this.window.gBrowser.selectedTab), plain = plainAddress(address);
        return address === "" ? null : this.favorites.find(({ url }) => plainAddress(url) === plain) ?? null;
    }

    // --- what somebody does with it ----------------------------------------------------------------
    // One empty page is enough.
    open() {
        const { gBrowser, gURLBar, BrowserCommands } = this.window, empty = tabsIn(this.window).find(tab => !tab.hidden && isEmpty(tab));
        if (!empty) {
            BrowserCommands.openTab();
            return;
        }
        gBrowser.selectedTab = empty;
        gURLBar.select();
    }
    // The page in front becomes a favorite, or it isn't one any more.
    async star() {
        const { favorites } = Sync.here, tab = this.window.gBrowser.selectedTab, url = addressOf(tab);
        if (this.favorite)
            await favorites.remove(this.favorite);
        else if (url !== "")
            await favorites.add({ title: titleOf(tab) || hostOf(url), url });
    }
    // To another project.
    visit(group) {
        return Sync.here.pages.visit(this.window, group);
    }
    // In front of another page, or behind the last one.
    move(tab, next = null) {
        const { gBrowser } = this.window;
        if (next)
            gBrowser.moveTabBefore(tab, next);
        else
            gBrowser.moveTabAfter(tab, this.pages.at(-1).tab);
    }
}

// The first group is called Tabs on the phone. A project without a name has it.
function nameOf(group, { projects }) {
    return group.id === DEFAULT_GROUP && projects.projectOf(DEFAULT_GROUP) ? NO_NAME : group.name;
}
