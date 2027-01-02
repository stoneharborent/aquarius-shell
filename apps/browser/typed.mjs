// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// typed.mjs: what somebody types at the top
// =============================================================================
// It is an address, or it is words for the search engine from the settings. Nothing else.
//
// In Firefox the same field can belong to one other search engine for a while, or to the
// history alone. A sign in the field says so, and ours has none. Whoever types an address
// there doesn't get to it, because it is only searched for. These are the ways to there:
//
//   - A page with the results of another engine, for example by a link to Google. Here it
//     shows its address, as every other page does.
//   - An @, or a sign like ^ and a space. Here these are letters like any other.
//   - Cmd or Alt with an arrow. Here nothing happens then.
//
// And whoever is in this field stays there until they leave it themselves (`staysThere`).
// =============================================================================
import { complain } from "./complain.mjs";
import { part } from "./parts.mjs";

const PLACE = "moz-src:///browser/components/urlbar/";
// Who brings the rows for an @. And who knows the name of a page when somebody types its address: it writes
// http:// there, although the secure page opens.
const WITHOUT = ["AliasEngines", "TokenAliasEngines", "RestrictKeywords", "RestrictKeywordsAutofill", "HistoryUrlHeuristic"];

function forAll() {
    const { UrlbarSearchTermsPersistence: words } = part(`${PLACE}UrlbarSearchTermsPersistence.sys.mjs`), { setPersistenceState } = words;
    words.setPersistenceState = function (state, address) {
        setPersistenceState.call(this, state, address);
        if (!state.persist.isDefaultEngine)
            state.persist.searchTerms = "";
    };
    const helpers = part(`${PLACE}UrlbarProvidersManager.sys.mjs`).ProvidersManager.getInstanceForSap("urlbar"), helper = name => helpers.getProvider(`UrlbarProvider${name}`);
    WITHOUT.map(helper).filter(Boolean).forEach(one => helpers.unregisterProvider(one));
    // This one sees such a sign.
    helper("HeuristicFallback")._searchModeKeywordResult = async () => null;
}

// Firefox builds the field with its first window, and all windows share the helpers behind it.
let isDone = false;
export function onlyWhatIsTyped({ gURLBar }) {
    try {
        gURLBar.searchModeSwitcher.handleKeyDown = () => false;
        if (!isDone)
            forAll();
        isDone = true;
    } catch (error) {
        complain("the field at the top does more than it should:", error);
    }
}

// Firefox turns to a page in two steps. First it is the one in front, and a moment later, once there is something
// to see, it comes on the screen. Then Firefox takes the keys away from whoever has them and gives them to the
// page. So whoever pressed Cmd L in that moment typed the address into the page.
export function staysThere({ gBrowser, gURLBar }) {
    const { _adjustFocusBeforeTabSwitch: take } = gBrowser;
    let coming = null, isQuick = false;
    gBrowser.tabContainer.addEventListener("TabSelect", ({ target: tab }) => {
        coming = tab.hasAttribute("visuallyselected") ? null : tab;
        isQuick = false;
    });
    // The last two are for whoever was here already, on the page before.
    for (const what of ["focus", "beforeselect", "mousedown"])
        gURLBar.inputField.addEventListener(what, () => { isQuick = !!coming; });
    gBrowser._adjustFocusBeforeTabSwitch = (from, to) => {
        const stays = isQuick && to === coming && gURLBar.focused;
        coming = null;
        if (!stays)
            take.call(gBrowser, from, to);
        else // Firefox would mark again what was marked here the last time, and the next letter would take its place.
            gURLBar.getBrowserState(to.linkedBrowser).urlbarFocused = false;
    };
}
