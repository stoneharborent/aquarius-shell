// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// coming.mjs: pages that are on their way
// =============================================================================
// Firefox calls a page busy once its site was asked. For a moment before that it looks like
// an empty one, and an empty one is where somebody begins: the favorites lie over it, and the
// keys go to the address field. So what a page is for is written down here from the start.
//
//   - Somebody, another app or a page asked for an address. If nothing begins to load, because
//     Firefox doesn't go to every address, the page counts as empty after all.
//   - A page that another one opened is never where somebody begins. The other one can write
//     into it, and as long as it can, nobody is told that a site is there that hasn't answered.
//   - An address can turn out to be a file. No page comes then, and Firefox leaves the address in
//     the field, where the next one would be written behind it. It also does that when an add-on
//     looks at every page and the first one needs a process of its own. So as soon as it is clear
//     what came of an address, the field says again where somebody is.
//   - The page in front may want to save something first, and one that is busy takes its time for
//     that. Firefox shows nothing then, as if Return had been forgotten.
//   - A site can't be reached. Firefox has a page that says so, and brings it a moment later.
// =============================================================================
import { isAsleep } from "./pages.mjs";
import { NEWS } from "./sync.mjs";

const { STATE_START, STATE_STOP, STATE_IS_NETWORK } = Ci.nsIWebProgressListener;
const PATIENCE = 10000;                 // how long it may take until something begins to load, on a busy computer, too
const SOON = 1000;                      // until Firefox says that a site can't be reached
const LONG = 60000;                     // and until a busy page lets go
const RETURN = "urlbar-user-start-navigation", IS_OTHER = /^(?!https?:)[a-z][a-z\d+.-]*:/i; // no page may come of these
const asked = new WeakMap();            // the addresses, by the browser they are for
const others = new WeakSet();           // the browsers that a page opened

// What stands in the field in place of the address. Firefox 163 has another name for it.
const typedIn = ({ userTypedValue, urlbarOverrideValue }) => userTypedValue || urlbarOverrideValue || "";

// What a page is for, as long as nothing answers. It is "" if nobody knows, or if nothing is on its way.
export const askedFor = tab => asked.get(tab.linkedBrowser) ?? "";
export const isComing = tab => tab.hasAttribute("busy") || asked.has(tab.linkedBrowser);
// Nothing is in it and nothing will be, unless somebody goes somewhere.
export const isFree = tab => !isComing(tab) && !others.has(tab.linkedBrowser) && tab.ownerDocument.defaultView.isBlankPageURL(tab.linkedBrowser.currentURI.spec);

const forget = browser => asked.delete(browser) && Services.obs.notifyObservers(null, NEWS);
export function ask(browser, address, patience = PATIENCE) {
    const { gBrowser, setTimeout } = browser.ownerDocument.defaultView;
    asked.set(browser, address);
    setTimeout(() => asked.get(browser) === address && !gBrowser.getTabForBrowser(browser)?.hasAttribute("busy") && forget(browser), patience);
}
// Somebody has changed their mind.
export function stop({ gBrowser, BrowserCommands }) {
    BrowserCommands.stop();
    forget(gBrowser.selectedBrowser);
}
export function openedByPage(browser, address) {
    others.add(browser);
    if (address && !address.spec.startsWith("about:"))
        ask(browser, browser.browsingContext.opener ? "" : address.spec);
}

export function watch(window) {
    const { gBrowser, gBrowserInit, gURLBar, isBlankPageURL } = window, [link] = [gBrowserInit.uriToLoadPromise].flat();
    if (typeof link === "string" && !isBlankPageURL(link))
        ask(gBrowser.selectedBrowser, link);
    // Firefox tells of a new page first, and writes down right after that what it is for. So we look a
    // moment later. For a link from another app that is still too early, because no script opens it. By the
    // time Firefox turns to the page, it is known.
    const fresh = new WeakSet(), learn = browser => fresh.has(browser) && typedIn(browser) && ask(browser, typedIn(browser));
    gBrowser.tabContainer.addEventListener("TabOpen", ({ target: tab }) => {
        if (isAsleep(tab))
            return;
        fresh.add(tab.linkedBrowser);
        Promise.resolve().then(() => learn(tab.linkedBrowser));
    });
    gBrowser.tabContainer.addEventListener("TabSelect", ({ target: { linkedBrowser: browser } }) => {
        learn(browser);
        fresh.delete(browser);
    });
    // Somebody pressed Return, and right after that Firefox puts the address where `typedIn` finds it. If nothing keeps
    // the page in front, it already loads by then.
    const goes = () => {
        const { selectedTab: tab, selectedBrowser: browser } = gBrowser;
        if (!gURLBar.focused)
            return;
        Promise.resolve().then(() => {
            if (tab.hasAttribute("busy") || !typedIn(browser) || IS_OTHER.test(typedIn(browser)))
                return;
            ask(browser, typedIn(browser), LONG);
            Services.obs.notifyObservers(null, NEWS);
        });
    };
    Services.obs.addObserver(goes, RETURN);
    window.addEventListener("unload", () => Services.obs.removeObserver(goes, RETURN), { once: true });
    // "Leave this page?" For whoever stays, nothing is on its way any more.
    gBrowser.addEventListener("DOMModalDialogClosed", ({ target: browser, detail }) => detail?.promptType === "beforeunload" && !detail.areLeaving && forget(browser));
    // The address has done its work, so it leaves the field. Somebody may have typed something else in
    // the meantime. That stays, and so do the words of a search: Firefox has put them back there.
    const clear = browser => {
        const address = asked.get(browser);
        asked.delete(browser);
        if (!address || address !== typedIn(browser))
            return;
        if (browser !== gBrowser.selectedBrowser)
            browser.userTypedValue = browser.urlbarOverrideValue = null;
        else if (!gURLBar.hasAttribute("persistsearchterms"))
            gURLBar.handleRevert();
    };
    gBrowser.addTabsProgressListener({
        onStateChange(browser, { isTopLevel }, _request, flags, status) {
            if (!isTopLevel || !(flags & STATE_IS_NETWORK))
                return;
            fresh.delete(browser);
            // Whoever is still typing hasn't asked for that yet. Return does, and the keys leave the field
            // only when somebody lets go of it.
            const isTyping = browser === gBrowser.selectedBrowser && gURLBar.focused;
            if (flags & STATE_START && typedIn(browser) && (browser.isNavigating || !isTyping))
                asked.set(browser, typedIn(browser));
            else if (flags & STATE_STOP && Components.isSuccessCode(status))
                clear(browser);
            // Nobody stopped it, so Firefox's word about it is on its way.
            else if (flags & STATE_STOP && status !== Cr.NS_BINDING_ABORTED)
                ask(browser, asked.get(browser) ?? "", SOON);
            else if (flags & STATE_STOP)
                asked.delete(browser);
        },
        onLocationChange(browser, { isTopLevel }, _request, { spec }) {
            if (!isTopLevel || isBlankPageURL(spec))
                return;
            clear(browser);
            others.delete(browser);
        },
    });
}
