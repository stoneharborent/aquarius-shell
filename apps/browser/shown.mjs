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
import { askedFor, isComing, isFree, watch } from "./coming.mjs";
import { complain } from "./complain.mjs";
import { addressOf, closedIn, isAsleep, isEmpty, tabsIn, titleOf, wasAt } from "./pages.mjs";
import { part } from "./parts.mjs";
import { openProject } from "./projects.mjs";
import { DEFAULT_GROUP, isWeb, plainAddress, sessionOf } from "./records.mjs";
import { NEWS, Sync } from "./sync.mjs";

const { PlacesUtils } = part("resource://gre/modules/PlacesUtils.sys.mjs");
const { PrivateBrowsingUtils } = part("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");

const NO_NAME = "My project";           // the desktop calls it that too
const PATIENCE = 2000;                  // how long a new window waits for its pages
const UNSAFE = ["not-secure", "secure-cert-user-overridden"];
const MADE = ["blob", "data", "moz-extension"];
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

// The part of a host that somebody owns, and what stands before it.
function halves(uri, host) {
    try {
        const own = Services.eTLD.getBaseDomain(uri), shown = Services.io.newURI(`https://${own}`).displayHost;
        return host.endsWith(shown) ? { before: host.slice(0, -shown.length), name: shown } : { before: "", name: host };
    } catch {
        return { before: "", name: host };          // a number, or a computer in the house
    }
}

// The picture of a site, for a page that sleeps and for a favorite. Firefox has it if somebody was
// there on this computer. Nobody goes there to fetch one. It is "" when there is none, and nothing
// as long as nobody knows.
const pictures = new Map();
function pictureOf(address) {
    if (!pictures.has(address)) {
        pictures.set(address, undefined);
        PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(address)).catch(complain).then(picture => {
            pictures.set(address, picture ? `page-icon:${address}` : "");
            tellAll();
        });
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
        window.setTimeout(() => {
            this.isLate = true;
            soon();
        }, PATIENCE);
        EVENTS.forEach(name => window.gBrowser.tabContainer.addEventListener(name, soon));
        window.gBrowser.addTabsProgressListener({ onLocationChange: soon, onSecurityChange: soon });
        watch(window);
        // Firefox gives every page another picture then, and says so nowhere.
        window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", soon);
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
        const group = pages.groups().find(({ id }) => id === this.group);
        return group ? nameOf(group, pages) : "";
    }
    // A new window is empty for a moment, and already has the name of the project it is for.
    get group() {
        const { pages } = Sync.here;
        return !this.isSettled && pages.goalOf(this.window) || pages.groupIn(this.window);
    }
    // Every page in their order. An empty one isn't a page yet.
    get pages() {
        const { gBrowser } = this.window;
        return tabsIn(this.window).filter(tab => !tab.hidden && (isComing(tab) || !isEmpty(tab))).map(tab => {
            const { address, title } = this.placeOf(tab), host = hostOf(address || askedFor(tab));
            return {
                tab, host, title: title || host || tab.label,
                picture: tab.getAttribute("image") || (this.isPrivate || address === "" ? "" : pictureOf(address)),
                inFront: tab === gBrowser.selectedTab, sleeps: isAsleep(tab), loads: isComing(tab),
                sound: tab.hasAttribute("muted") ? "off" : tab.hasAttribute("soundplaying") ? "on" : "",
                uses: tab.getAttribute("sharing") ?? "",            // "camera", "microphone" or "screen"
            };
        });
    }
    // Where it is, and what it is called. One that wakes up is blank for a moment, and every page is
    // without a title until it has loaded. Then it keeps the one it had.
    placeOf(tab) {
        const isWaking = this.isWaking(tab);
        let place = this.places.get(tab);
        // The first page of a new window was never seen here, but it was written down.
        if (isWaking && !place?.address && wasAt(tab))
            place = { address: wasAt(tab), title: tab.label };
        else if (!isWaking || !place) {
            const address = addressOf(tab);
            place = { address, title: titleOf(tab) || (place?.address === address ? place.title : "") };
        }
        this.places.set(tab, place);
        return place;
    }
    isWaking(tab) {
        return this.window.SessionStore.isTabRestoring(tab);
    }
    // A new window can be meant for pages that come a moment later.
    get isSettled() {
        return this.isPrivate || this.isLate || Boolean(Sync.here?.pages.isSettled(this.window));
    }
    // Nothing is open in the page in front: that is where the favorites are.
    get isStart() {
        const { selectedTab: tab } = this.window.gBrowser;
        return this.isSettled && !this.isWaking(tab) && isFree(tab);
    }
    // The page in front is on its way.
    get loads() {
        return isComing(this.window.gBrowser.selectedTab);
    }
    // The other projects, with how many pages are open there. A group that is no project on this
    // computer was made on the phone.
    get others() {
        const pages = this.isPrivate ? null : Sync.here?.pages;
        if (!pages)
            return [];
        const count = Object.groupBy(sessionOf(pages.book).tabs, ({ group }) => group), here = this.group;
        return pages.groups().filter(({ id }) => id !== here).map(group => ({
            id: group.id, name: nameOf(group, pages), count: count[group.id]?.length ?? 0, isProject: Boolean(pages.projects.projectOf(group.id)),
        }));
    }
    // Whether anybody knows which ones there are.
    get knowsFavorites() {
        return Sync.here !== null;
    }
    get favorites() {
        return Sync.here ? sessionOf(Sync.here.book).favorites.map(one => ({ ...one, host: hostOf(one.url), picture: pictureOf(one.url) })) : [];
    }
    // What was closed here a moment ago, the last one first. Private pages aren't remembered.
    get closed() {
        return this.isPrivate ? [] : closedIn(this.window).map(one => ({ ...one, host: hostOf(one.url) }));
    }
    // The favorite that a page is, if it is one.
    favoriteOf(tab) {
        const { address } = this.placeOf(tab), plain = plainAddress(address);
        return address === "" ? null : this.favorites.find(({ url }) => plainAddress(url) === plain) ?? null;
    }
    get favorite() {
        return this.favoriteOf(this.window.gBrowser.selectedTab);
    }

    // Where somebody is, for the line at the top: { kind, before, name, isSafe }. What counts in an address
    // is its end, before the first slash. "paypal.com.example.org" belongs to example.org. Of a page that is
    // still on its way nobody knows yet whether others can read along.
    get address() {
        const { gBrowser, gIdentityHandler } = this.window, tab = gBrowser.selectedTab, { currentURI: uri } = tab.linkedBrowser;
        const next = this.isWaking(tab) ? this.placeOf(tab).address : askedFor(tab);
        if (isWeb(next))
            return { kind: "comes", ...halves(Services.io.newURI(next), hostOf(next)), isSafe: true };
        if (uri.schemeIs("file"))
            return { kind: "file", before: "", name: decodeURIComponent(uri.filePath).replace(/\/$/, "").split("/").at(-1) || "/", isSafe: true };
        const host = isWeb(uri.spec) ? hostOf(uri.spec) : "";
        if (host === "")
            return { kind: "own", before: "", isSafe: true, ...this.makerOf(tab) };
        const state = gIdentityHandler.getConnectionSecurityInformation();
        return { kind: "web", ...halves(uri, host), isSafe: !UNSAFE.includes(state), isBroken: state.endsWith("-error-page") };
    }

    // Firefox's own pages have a name. Anybody else's without an address could call itself "bank.com". So whoever
    // made it stands there: an add-on, or the site that filled an empty page.
    makerOf({ label, linkedBrowser: { currentURI: uri, contentPrincipal: who } }) {
        // Something can stand behind the address of an empty page: "about:blank#bank.com".
        const isBlank = this.window.isBlankPageURL(uri.spec.split(/[?#]/)[0]);
        if (!isBlank && !MADE.includes(uri.scheme))
            return { name: label };
        if (isBlank && this.loads)
            return { name: "" };
        if (who?.isContentPrincipal && isWeb(who.spec))
            return { ...halves(who.URI, hostOf(who.spec)), isSafe: who.isOriginPotentiallyTrustworthy };
        return { name: who?.addonPolicy?.name ?? (isBlank ? "" : "A page without a site") };
    }

    // What is known of any address.
    site(url) {
        return { host: hostOf(url), picture: pictureOf(url) };
    }

    // --- what somebody does with it ----------------------------------------------------------------
    // One empty page is enough.
    open() {
        const { gBrowser, gURLBar, BrowserCommands } = this.window, empty = tabsIn(this.window).find(tab => !tab.hidden && isEmpty(tab) && isFree(tab));
        if (!empty) {
            BrowserCommands.openTab();
        } else if (empty === gBrowser.selectedTab) {
            gURLBar.focus();
            gURLBar.select();
        } else {
            gBrowser.moveTabToEnd(empty);
            gBrowser.selectedTab = empty;
        }
    }
    // Brings back one that was closed, with its way back.
    reopen(one = this.closed[0]) {
        if (one)
            this.window.SessionStore.undoCloseById(one.id, true, this.window);
    }
    // To a site: `where` is what a click means to Firefox, and `isBehind` whether a new page waits behind the
    // one in front. A plain click goes to the page that is open already, or takes the place of an empty one
    // in front, and never that of another page.
    go(url, where = "current", isBehind = false) {
        const open = where === "current" && this.pages.find(({ tab }) => plainAddress(this.placeOf(tab).address) === plainAddress(url));
        if (open)
            this.window.gBrowser.selectedTab = open.tab;
        else if (where === "current")
            this.window.openWebLinkIn(url, this.isStart ? "current" : "tab", {});
        else
            this.window.openWebLinkIn(url, where, { inBackground: isBehind });
    }
    // The page in front becomes a favorite, or it isn't one any more.
    star() {
        return this.favorite ? this.unstar(this.favorite) : this.keep(this.window.gBrowser.selectedTab);
    }
    async keep(tab, next) {
        const { address, title } = this.placeOf(tab), url = this.favoriteOf(tab)?.url ?? address;
        if (address !== "")
            await Sync.here.favorites.add({ title: title || hostOf(address), url }, next);
    }
    unstar(favorite) {
        return Sync.here.favorites.remove(favorite);
    }
    // To another project, alone or with a page in the hand.
    visit(group) {
        return Sync.here.pages.visit(this.window, group);
    }
    give(tab, group) {
        Sync.here.pages.give(tab, group);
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
