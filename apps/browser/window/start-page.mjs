// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// start-page.mjs: where somebody begins
// =============================================================================
// It lies over an empty page: the favorites, and above them the field for an address or a
// search. That field is the same as the one at the top. It only moves in here, and window.css
// does that alone.
// =============================================================================
import { favoriteRows } from "./menus.mjs";

const HOLDS = ".our-side, .our-dim, .our-start";                // what may keep the keys

export class StartPage {
    constructor(frame) {
        const { window, window: { gBrowser }, document, pieces, shown } = frame;
        this.frame = frame;
        this.root = document.documentElement;
        this.grid = pieces.make("div.our-grid");
        this.heading = pieces.make("h2.our-title", {}, "Favorites");
        this.hint = pieces.make("p.our-hint", {}, "Open a page you like and press Cmd D. Then it waits for you here.");
        this.secret = shown.isPrivate ? pieces.make("p.our-hint", {}, pieces.glyph("hand", 18), pieces.make("span", {}, "What you do in this window isn't kept: no history, no cookies, nothing on your other devices. The sites you visit, and whoever runs your network, can still see you.")) : null;
        this.element = pieces.make("main.our-start", { "aria-label": "New page" }, pieces.make("div.our-sheet", {}, this.secret, this.heading, this.grid, this.hint));
        document.getElementById("tabbrowser-tabbox").append(this.element);
        // The page below is empty, so the keys are never for it. Firefox gives them to it when somebody lets go
        // of Return, and by then the address can have turned out to be a file. A link from another app begins
        // as an empty page, too, and a moment later it is known what it is for.
        gBrowser.tabpanels.addEventListener("focus", () => window.requestAnimationFrame(() => frame.show([this])), true);
    }
    // Without our layers the window is Firefox's own again.
    get isHere() {
        const { shown, layers } = this.frame;
        return shown.isStart && layers?.front === null;
    }
    draw() {
        const { window: { gBrowser }, document, shown, pieces } = this.frame, { isHere } = this, wasHere = this.root.hasAttribute("our-start");
        this.root.toggleAttribute("our-start", isHere);
        if (!isHere)
            return;
        if (!wasHere || document.activeElement === gBrowser.selectedBrowser)
            this.takeKeys();
        const { favorites } = shown;
        this.heading.hidden = favorites.length === 0;
        this.hint.hidden = favorites.length > 0 || shown.isPrivate;
        pieces.fill(this.grid, favorites, { id: ({ id }) => id, make: one => this.favorite(one), show: (card, one) => this.showFavorite(card, one) });
    }
    // Whoever gets here can type at once. Firefox turns to a page in two steps, and in the second one it
    // gives the keys to whatever had them there the last time. So until then it only has to be told.
    takeKeys() {
        const { window: { gBrowser, gURLBar }, document } = this.frame, state = gURLBar.getBrowserState?.(gBrowser.selectedBrowser);
        if (state && !gBrowser.selectedTab.hasAttribute("visuallyselected"))
            state.urlbarFocused = true;
        else if (!document.activeElement?.closest(HOLDS))
            gURLBar.focus();
    }
    favorite({ id }) {
        const { shown, pieces } = this.frame, here = () => shown.favorites.find(one => one.id === id);
        const go = event => event.button < 2 && here() && this.frame.go(here().url, event);
        const card = pieces.make("button.our-favorite", { click: go, auxclick: go }, pieces.make("span.our-card"), pieces.make("span.our-words"));
        card.addEventListener("contextmenu", event => here() && this.frame.pop(favoriteRows(this.frame, here()), event));
        return card;
    }
    showFavorite(card, { title, host, picture }) {
        const { pieces } = this.frame, [place, words] = card.children;
        card.title = host;
        pieces.show(place, picture, host, title);
        pieces.write(words, title || host);
    }
}
