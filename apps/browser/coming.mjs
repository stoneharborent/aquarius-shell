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
//     the field, where the next one would be written behind it. So the field says again where
//     somebody is.
// =============================================================================
import { isAsleep } from "./pages.mjs";
import { NEWS } from "./sync.mjs";

const { STATE_START, STATE_STOP, STATE_IS_NETWORK } = Ci.nsIWebProgressListener;
const PATIENCE = 2000;                  // how long it may take until something begins to load
const asked = new WeakMap();            // the addresses, by the browser they are for
const others = new WeakSet();           // the browsers that a page opened

// What stands in the field in place of the address. Firefox 163 has another name for it.
const typedIn = ({ userTypedValue, urlbarOverrideValue }) => userTypedValue || urlbarOverrideValue || "";

// What a page is for, as long as nothing answers. It is "" if nobody knows, or if nothing is on its way.
export const askedFor = tab => asked.get(tab.linkedBrowser) ?? "";
export const isComing = tab => tab.hasAttribute("busy") || asked.has(tab.linkedBrowser);
// Nothing is in it and nothing will be, unless somebody goes somewhere.
export const isFree = tab => !isComing(tab) && !others.has(tab.linkedBrowser) && tab.ownerDocument.defaultView.isBlankPageURL(tab.linkedBrowser.currentURI.spec);

export function ask(browser, address) {
    const { gBrowser, setTimeout } = browser.ownerDocument.defaultView;
    asked.set(browser, address);
    setTimeout(() => {
        if (asked.get(browser) === address && !gBrowser.getTabForBrowser(browser)?.hasAttribute("busy")) {
            asked.delete(browser);
            Services.obs.notifyObservers(null, NEWS);
        }
    }, PATIENCE);
}
export function openedByPage(browser, address) {
    others.add(browser);
    if (address && !address.spec.startsWith("about:"))
        ask(browser, browser.browsingContext.opener ? "" : address.spec);
}

export function watch(window) {
    const { document, gBrowser, gBrowserInit, gURLBar, isBlankPageURL } = window, [link] = [gBrowserInit.uriToLoadPromise].flat();
    if (typeof link === "string" && !isBlankPageURL(link))
        ask(gBrowser.selectedBrowser, link);
    // Firefox tells of a new page first and writes down right after that what it is for.
    gBrowser.tabContainer.addEventListener("TabOpen", ({ target: tab }) => Promise.resolve().then(() => {
        if (!isAsleep(tab) && typedIn(tab.linkedBrowser))
            ask(tab.linkedBrowser, typedIn(tab.linkedBrowser));
    }));
    gBrowser.addTabsProgressListener({
        onStateChange(browser, { isTopLevel }, _request, flags, status) {
            if (!isTopLevel || !(flags & STATE_IS_NETWORK))
                return;
            const typed = typedIn(browser), isInFront = browser === gBrowser.selectedBrowser;
            // Whoever is still typing hasn't asked for that yet.
            if (flags & STATE_START && typed && !(isInFront && gURLBar.focused))
                asked.set(browser, typed);
            if (!(flags & STATE_STOP))
                return;
            const address = asked.get(browser);
            asked.delete(browser);
            // Somebody may have typed something else in the meantime. That stays.
            if (!address || address !== typed || !Components.isSuccessCode(status))
                return;
            if (!isInFront) {
                browser.userTypedValue = browser.urlbarOverrideValue = null;
                return;
            }
            gURLBar.handleRevert();
            // The keys went to the page that didn't come. Whoever is still on the start page types on.
            if (document.activeElement === browser && isBlankPageURL(browser.currentURI.spec))
                gURLBar.focus();
        },
        onLocationChange(browser, { isTopLevel }, _request, { spec }) {
            if (!isTopLevel || isBlankPageURL(spec))
                return;
            asked.delete(browser);
            others.delete(browser);
        },
    });
}
