// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// window.mjs: our own window around Firefox's pages
// =============================================================================
// Firefox builds its window, and just before anybody can see it ours goes over it: the
// head, the column with the pages, and the page where one starts. Everything that shows a
// website stays Firefox's own, and so does the field for the address.
//
// Each of our parts only draws what shown.mjs says. If one of them breaks, for example
// because a new Firefox is different, the window becomes Firefox's own again and says so.
// Nobody is left without a browser.
// =============================================================================
import { complain } from "../complain.mjs";
import { Fetched } from "../downloads.mjs";
import { part } from "../parts.mjs";
import { letPicturesCome } from "../pulled.mjs";
import { Shown } from "../shown.mjs";
import { ask } from "./ask.mjs";
import { Cards, Saved, tellWhenHere } from "./downloads.mjs";
import { Head } from "./head.mjs";
import { Past } from "./history.mjs";
import { Layers } from "./layer.mjs";
import { cutCorners, dress, paintInside, undress } from "./look.mjs";
import { tidy } from "./menus.mjs";
import { Pieces, put } from "./pieces.mjs";
import { Choices } from "./settings.mjs";
import { Side } from "./side.mjs";
import { openSite } from "./site.mjs";
import { keepSize } from "./size.mjs";
import { StartPage } from "./start-page.mjs";

const { webrtcUI } = part("resource:///modules/webrtcUI.sys.mjs");
const SIZE = [1120, 700];               // of the very first window
const frames = new WeakMap();
export const frameOf = window => frames.get(window);

// What happens in place of something that Firefox would do, by the name of its command or key.
// Null is for what there isn't in this browser.
const INSTEAD = {
    cmd_newNavigatorTab: frame => frame.fresh(),
    cmd_newNavigatorTabNoEvent: frame => frame.fresh(),
    cmd_close: (frame, event) => frame.shut(event),
    "Browser:AddBookmarkAs": frame => frame.star(),
    "Browser:ShowAllHistory": frame => frame.open("history"),
    key_gotoHistory: frame => frame.open("history"),
    "Tools:Sanitize": frame => frame.open("history")?.clear(),
    "Tools:Downloads": frame => frame.open("downloads"),
    "our-settings-key": frame => frame.open("settings"),
    "History:RestoreLastClosedTabOrWindowOrSession": frame => frame.shown.reopen(),
    // A closed window comes back when somebody opens its project. On a Mac, Shift Cmd N is a private one.
    "History:UndoCloseWindow": ({ window }) => window.OpenBrowserWindow({ private: true }),
    // Firefox would search with one engine only, and take no address.
    "Tools:Search": frame => frame.document.getElementById("Browser:OpenLocation").doCommand(),
    "View:PageInfo": frame => frame.about(frame.window.gBrowser.selectedTab),
    "context-copylink": frame => frame.take(),
    "Browser:Screenshot": null,
    "Browser:ShowAllBookmarks": null,
    "Browser:BookmarkAllTabs": null,
    "Browser:AddTabSplitView": null,
    cmd_CustomizeToolbars: null,
    bookmarkAllTabsKb: null,
    viewBookmarksSidebarKb: null,
    viewBookmarksToolbarKb: null,
    toggleSidebarKb: null,
    viewOpenTabsSidebarKb: null,
    key_showAllTabs: null,
};
// The pages by their place in the column, with Cmd as on a Mac, and with Alt as Firefox has it here.
const PLACES = [1, 2, 3, 4, 5, 6, 7, 8, 9], LAST = 9;
for (const at of PLACES)
    INSTEAD[`our-key-${at}`] = INSTEAD[at === LAST ? "key_selectLastTab" : `key_selectTab${at}`] = frame => frame.turnTo(at);

export class Frame {
    constructor(window) {
        const { document } = window;
        Object.assign(this, { window, document, pieces: new Pieces(document), isSmall: !window.toolbar.visible, parts: [] });
        this.shown = new Shown(window, () => this.draw());
        dress(window, this.shown.isPrivate);
        this.head = new Head(this);
        this.parts.push(this.head);
        // A small window that a page opens is only that page, and where it comes from.
        if (this.isSmall) {
            keepTitle(window);
            window.delayedStartupPromise.then(() => plainTitle(window)).catch(complain);
        } else {
            lower(document);
            this.layers = new Layers(this, { history: Past, downloads: Saved, settings: Choices });
            this.cards = new Cards(this);
            this.parts.unshift(this.layers);
            this.parts.push(new Side(this), new StartPage(this));
            this.addKeys();
            if (!this.shown.isPrivate)
                keepSize(window);
            window.delayedStartupPromise.then(() => this.fetch()).catch(complain);
        }
        this.instead = event => this.command(event);
        document.addEventListener("command", this.instead, true);
        document.addEventListener("popupshowing", tidy);
        letPicturesCome(window);
        this.draw();
    }
    // What Firefox has no key for on this system.
    addKeys() {
        const { document } = this, keys = document.createXULElement("keyset"), key = (id, key) => put(document.createXULElement("key"), { id, key, modifiers: "accel" });
        keys.append(key("our-settings-key", ","), ...PLACES.map(at => key(`our-key-${at}`, at)));
        document.getElementById("mainKeyset").after(keys);
        this.keys = keys;
    }
    // The downloads come once the window is there. They change several times a second, and the rest of
    // the window doesn't.
    async fetch() {
        const { window, shown } = this;
        let next = 0;
        this.fetched = await Fetched.start(shown.isPrivate, () => next ||= window.requestAnimationFrame(() => {
            next = 0;
            this.drawDownloads();
        }));
        window.addEventListener("unload", () => this.fetched.end(), { once: true });
        this.drawDownloads();
    }
    drawDownloads() {
        this.show([this.cards, ...this.layers.front instanceof Saved ? [this.layers.front] : []]);
    }
    draw() {
        this.document.documentElement.toggleAttribute("our-early", !this.isSmall && !this.shown.isSettled);
        this.show(this.parts);
    }
    show(parts) {
        try {
            parts.forEach(part => part.draw());
        } catch (error) {
            this.giveBack(error);
        }
    }
    // Firefox's own window again, as it would be without us.
    giveBack(error) {
        complain("our window didn't work:", error);
        const { window, document } = this;
        this.layers?.end();
        Object.assign(this, { parts: [], layers: null, cards: null });
        frames.delete(window);
        document.removeEventListener("command", this.instead, true);
        document.removeEventListener("popupshowing", tidy);
        this.keys?.remove();
        document.querySelectorAll('[class^="our-"]').forEach(one => one.remove());
        document.getElementById("navigator-toolbox").append(document.getElementById("notifications-toolbar"));
        undress(window);
        tell(window);
    }

    // --- what somebody does ------------------------------------------------------------------------
    command(event) {
        const { id } = event.target;
        if (!(id in INSTEAD))
            return;
        event.stopPropagation();
        event.preventDefault();
        INSTEAD[id]?.(this, event);
    }
    // The history, the downloads or the settings, over the page.
    open(name) {
        return this.layers?.show(name);
    }
    hide() {
        this.layers?.hide();
    }
    fresh() {
        this.hide();
        this.shown.open();
    }
    // The last one is always the last, however many there are.
    turnTo(at) {
        const { pages } = this.shown, page = at === LAST ? pages.at(-1) : pages[at - 1];
        if (!page)
            return;
        this.window.gBrowser.selectedTab = page.tab;
        this.hide();
    }
    // To a site: here, or into a page behind this one, as the click says.
    go(url, event) {
        const where = this.window.BrowserUtils.whereToOpenLink(event, false, true);
        if (where === "current")
            this.hide();
        this.shown.go(url, where, true);
    }
    ask(what) {
        return ask(this, what);
    }
    // A menu under a button, in line with the side of it that is nearer to the edge, or where the
    // mouse is.
    pop(rows, under) {
        const { document } = this, popup = this.pieces.menu(rows);
        popup.addEventListener("popuphidden", ({ target }) => target === popup && popup.remove());
        document.getElementById("mainPopupSet").append(popup);
        if (under.localName)
            this.hang(popup, under);
        else
            popup.openPopupAtScreen(under.screenX, under.screenY, true, under);
    }
    // The button stays lit for as long.
    hang(popup, under, how) {
        const { left, width } = under.getBoundingClientRect(), says = is => under.setAttribute("aria-expanded", is);
        popup.setAttribute("consumeoutsideclicks", "true");
        popup.addEventListener("popuphidden", ({ target }) => target === popup && says(false));
        says(true);
        popup.openPopup(under, how ?? { position: left + width / 2 > this.window.innerWidth / 2 ? "after_end" : "after_start", y: 6 });
    }
    // What is in front goes: what lies over the page, or the page. With nothing left in it, the window does.
    shut(event) {
        const { BrowserCommands } = this.window;
        if (this.layers?.front)
            this.hide();
        else if (this.shown.isStart && this.shown.pages.length === 0)
            BrowserCommands.tryToCloseWindow(event);
        else
            BrowserCommands.closeTabOrWindow(event);
    }
    async star() {
        const had = this.shown.favorite !== null;
        await this.shown.star();
        this.say(had ? "It isn't one of your favorites anymore" : "Added to your favorites");
    }
    // Without what only follows somebody around.
    copy() {
        const { window } = this, address = Services.io.createExposableURI(window.gBrowser.currentURI);
        const plain = Cc["@mozilla.org/url-query-string-stripper;1"].getService(Ci.nsIURLQueryStringStripper).stripForCopyOrShare(address) ?? address;
        Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(plain.displaySpec);
        this.say("The address is copied");
    }
    // The address of the link that the menu is on.
    take() {
        this.window.gContextMenu.copyStrippedLink();
        this.say("The address is copied");
    }
    say(text) {
        this.head.say(text);
    }
    // What this site is, and what it may do.
    about(tab) {
        this.window.gBrowser.selectedTab = tab;
        this.hide();
        openSite(this, this.head.lock);
    }
}

// Firefox leaves the line above a small window to the system. But ours has all that is in there, and the
// address too, so there would be two.
function keepTitle({ CustomTitlebar: title }) {
    const { allowedBy } = title;
    title.allowedBy = (why, is) => allowedBy.call(title, why, is || why === "non-popup");
    title.allowedBy("non-popup", true);
}

// Firefox shows no address in a small window of an add-on, so whose it is stands in its title. Here our
// line says that. What Firefox keeps of its windows it has written down by then.
function plainTitle({ document: { documentElement: root }, gBrowser }) {
    root.removeAttribute("web-extension-popup-window");
    gBrowser.updateTitlebar();
}

// A bar with a message, for example about a window that a page wanted to open, belongs over that page.
// Firefox lays it over the whole window, and there it would push the column down.
function lower(document) {
    document.getElementById("tabbrowser-tabbox").prepend(document.getElementById("notifications-toolbar"));
}

function tell(window) {
    const { gNotificationBox } = window;
    gNotificationBox?.appendNotification("miracle-window", {
        label: "The usual look of this window didn't work, so it looks different for now. Your pages are all there.", priority: gNotificationBox.PRIORITY_WARNING_MEDIUM,
    });
}

function furnish(window) {
    if (window.document.documentElement.getAttribute("windowtype") !== "navigator:browser")
        return;
    try {
        frames.set(window, new Frame(window));
    } catch (error) {
        complain("our window didn't start:", error);
        window.document.querySelectorAll('[class^="our-"]').forEach(one => one.remove());
        undress(window);
        tell(window);
    }
}

export function start() {
    for (const work of [cutCorners, paintInside])
        try {
            work();
        } catch (error) {
            complain("a part of the look is missing:", error);
        }
    // Firefox's sign for a camera in use is a small window of its own, and here it would lie anywhere on
    // the screen. Ours is in the column, beside the page that uses it.
    Object.defineProperty(webrtcUI, "showGlobalIndicator", { value: false });
    tellWhenHere().catch(complain);
    // Without a size from the last time, Firefox takes all of a small screen.
    Services.obs.addObserver(window => window.addEventListener("MozBeforeInitialXULLayout", () => {
        const root = window.document.documentElement;
        if (root.getAttribute("windowtype") !== "navigator:browser" || root.hasAttribute("width"))
            return;
        root.setAttribute("width", Math.min(SIZE[0], window.screen.availWidth - 60));
        root.setAttribute("height", Math.min(SIZE[1], window.screen.availHeight - 60));
    }, { capture: true, once: true }), "domwindowopened");
    Services.obs.addObserver(furnish, "browser-window-before-show");
}
