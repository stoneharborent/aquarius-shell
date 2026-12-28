// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// side.mjs: the column on the left
// =============================================================================
// The favorites, the pages of the project somebody is in, and the other projects. In a
// small window, or when somebody pulls its line to the left, only the pictures are left.
//
// A page can be dragged: to another place among the others, onto another project, or up to
// the favorites. drag.mjs does that.
// =============================================================================
import { Drag } from "./drag.mjs";
import { favoriteRows, pageRows } from "./menus.mjs";
import { put } from "./pieces.mjs";

const WIDE = 220, SMALLEST = 170, LARGEST = 420, PICTURES = 56, ROOM = 760;
const COLUMN = "miracle.column";        // how wide somebody made it. 0 is only the pictures
const HAD = "miracle.favorites";        // whether there were any the last time
const PATIENCE = 1000;                  // how long a new favorite may take
// A project gets a drawing after its name, like the folders in Files.
const SIGNS = [["film", /film|movie|foot|clip|video|cinema|short/i], ["video", /channel|youtube|vlog|stream|reel/i], ["sound", /sound|audio|music|podcast|score/i], ["photo", /photo|picture|image|thumb|poster|art/i],
    ["page", /script|doc|note|story|stories|writing|draft|paper|novel|book|world|screenplay/i]];
const signOf = ({ name, isProject }) => isProject ? SIGNS.find(([, words]) => words.test(name))?.[0] ?? "folder" : "phone";
const USES = { camera: "video", microphone: "mic", screen: "screen" };

export class Side {
    constructor(frame) {
        const { window, document, pieces, shown } = frame;
        this.frame = frame;
        this.root = document.documentElement;
        this.tiles = pieces.make("div.our-tiles", { role: "group", "aria-label": "Favorites" });
        this.heading = pieces.make("h2.our-heading");
        this.pages = pieces.make("div.our-pages", { role: "tablist", "aria-orientation": "vertical", "aria-label": "Pages", keydown: event => this.keys(event) });
        this.empty = pieces.button("our-row.our-new", "New page", () => frame.fresh(), pieces.glyph("plus", 16), pieces.make("span.our-words", {}, "New page"));
        this.second = pieces.make("h2.our-heading.our-second", {}, "Other projects");
        this.others = pieces.make("div.our-others");
        this.scroll = pieces.make("div.our-scroll", {}, this.heading, this.pages, this.empty, this.second, this.others);
        const hidden = pieces.button("our-row.our-hidden", "New private window", () => window.OpenBrowserWindow({ private: true }), pieces.glyph("hand", 18), pieces.make("span.our-words", {}, "Private"));
        this.foot = pieces.make("div.our-foot", {}, frame.cards.element, shown.isPrivate ? null : hidden);
        this.element = pieces.make("nav.our-side", { "aria-label": "Pages" }, this.tiles, this.scroll, this.foot);
        this.line = pieces.make("div.our-pull", { role: "separator", "aria-orientation": "vertical", dblclick: () => this.widen(WIDE), pointerdown: event => this.pull(event) });
        document.getElementById("browser").prepend(this.element, this.line);

        this.drag = new Drag(frame, this);
        this.catchLinks();
        this.wide = Services.prefs.getIntPref(COLUMN, WIDE);
        this.fit = () => this.widen(this.wide, false);
        window.addEventListener("resize", this.fit);
        this.fit();
    }

    // --- how wide it is ----------------------------------------------------------------------------
    widen(wide, keep = true) {
        const { window } = this.frame, isNarrow = wide < SMALLEST || window.innerWidth < ROOM;
        this.wide = wide < SMALLEST ? 0 : Math.min(wide, LARGEST);
        this.root.toggleAttribute("our-narrow", isNarrow);
        this.root.style.setProperty("--our-column", `${isNarrow ? PICTURES : this.wide}px`);
        if (keep)
            Services.prefs.setIntPref(COLUMN, this.wide);
    }
    pull(event) {
        if (event.button !== 0)
            return;
        const { line } = this, from = event.clientX - this.element.offsetWidth, move = ({ clientX }) => this.widen(clientX - from, false);
        line.setPointerCapture(event.pointerId);
        line.addEventListener("pointermove", move);
        line.addEventListener("lostpointercapture", () => {
            line.removeEventListener("pointermove", move);
            this.widen(this.wide);
        }, { once: true });
    }

    // --- what is in it --------------------------------------------------------------------------------
    // Nothing moves away under somebody's hand.
    draw() {
        if (this.drag.held)
            return;
        const { shown, pieces, layers: { front } } = this.frame, { pages, isStart } = shown, others = shown.others.filter(({ count }) => count > 0);
        this.drawTiles();
        pieces.write(this.heading, shown.name);
        pieces.fill(this.pages, pages, { id: ({ tab }) => tab, make: page => this.row(page), show: (row, page) => this.showRow(row, page, page.inFront && !front) });
        // With no page in front, the first one is where the keys begin.
        if (!pages.some(({ inFront }) => inFront))
            this.pages.firstElementChild?.setAttribute("tabindex", 0);
        this.empty.classList.toggle("our-chosen", isStart && !front);
        this.second.hidden = others.length === 0;
        pieces.fill(this.others, others, { id: ({ id }) => id, make: one => this.other(one), show: (row, one) => this.showOther(row, one) });
    }

    // The favorites come a moment after the window. Their place is there at once, so the pages below don't jump.
    drawTiles() {
        const { shown, pieces } = this.frame, { favorites } = shown, ids = favorites.map(({ id }) => id).join();
        if (shown.knowsFavorites && Services.prefs.getBoolPref(HAD, false) !== favorites.length > 0)
            Services.prefs.setBoolPref(HAD, favorites.length > 0);
        this.tiles.hidden = !Services.prefs.getBoolPref(HAD, false);
        if (this.guest && this.before === ids)
            return;
        this.guest?.leave();
        this.guest = null;
        this.before = ids;
        pieces.fill(this.tiles, favorites, { id: ({ id }) => id, make: one => this.tile(one), show: (tile, one) => this.showTile(tile, one) });
    }
    // Somebody put a page among them, and the records know that a moment later. Until then it stays where
    // it was let go.
    welcome(guest) {
        this.guest = guest;
        this.frame.window.setTimeout(() => {
            if (this.guest === guest) {
                this.before = null;
                this.draw();
            }
        }, PATIENCE);
    }

    tile({ id }) {
        const { shown, pieces } = this.frame, here = () => shown.favorites.find(one => one.id === id);
        const go = event => event.button < 2 && here() && this.frame.go(here().url, event);
        const tile = pieces.button("our-tile", "", go);
        tile.dataset.favorite = id;
        tile.addEventListener("auxclick", go);
        tile.addEventListener("contextmenu", event => here() && this.frame.pop(favoriteRows(this.frame, here()), event));
        return tile;
    }
    showTile(tile, { title, host, picture }) {
        const { pieces } = this.frame;
        pieces.name(tile, title || host);
        pieces.show(tile, picture, host, title);
    }

    row({ tab }) {
        const { window: { gBrowser }, shown, pieces } = this.frame, page = () => shown.pages.find(one => one.tab === tab);
        const close = () => gBrowser.removeTab(tab), quiet = event => event.stopPropagation(), sound = () => page().uses ? this.frame.about(tab) : tab.toggleMuteAudio();
        const row = pieces.make("div.our-row.our-page", { role: "tab" }, pieces.make("span.our-place"), pieces.make("span.our-words"),
            pieces.button("our-small.our-sound", "", event => { quiet(event); sound(); }), pieces.button("our-small.our-shut", "", event => { quiet(event); close(); }, pieces.glyph("cross", 13)));
        // Also the page in front, when something lies over it.
        row.addEventListener("click", () => {
            gBrowser.selectedTab = tab;
            this.frame.hide();
        });
        row.addEventListener("auxclick", event => event.button === 1 && close());
        row.addEventListener("contextmenu", event => page() && this.frame.pop(pageRows(this.frame, page()), event));
        row.addEventListener("pointerdown", event => this.drag.begin(event, row, tab));
        return row;
    }
    showRow(row, { title, host, picture, inFront, loads, sound, uses }, isChosen) {
        const { pieces } = this.frame, [place, words, voice, shut] = row.children, sign = USES[uses] ?? { on: "sound", off: "sound-off" }[sound] ?? "";
        row.title = host && host !== title ? `${title}\n${host}` : title;
        pieces.show(place, picture, host, title);
        pieces.write(words, title);
        row.classList.toggle("our-chosen", isChosen);
        row.classList.toggle("our-loads", loads);
        put(pieces.tell(row, title), { "aria-selected": String(isChosen), tabindex: inFront ? 0 : -1 });
        pieces.name(shut, "Close", title);
        if (voice.dataset.sign === sign)
            return;
        voice.dataset.sign = sign;
        voice.hidden = sign === "";
        voice.classList.toggle("our-warning", uses !== "");
        voice.replaceChildren(...sign ? [pieces.glyph(sign, 15)] : []);
        pieces.name(voice, { sound: "Turn its sound off", "sound-off": "Turn its sound on", video: "It uses your camera", mic: "It uses your microphone", screen: "It sees your screen" }[sign] ?? "");
    }

    other({ id }) {
        const { shown, pieces } = this.frame, row = pieces.button("our-row.our-other", "", () => shown.visit(id), pieces.make("span.our-place"), pieces.make("span.our-words"), pieces.make("span.our-number"));
        row.dataset.group = id;
        return row;
    }
    showOther(row, one) {
        const { pieces } = this.frame, [place, words, number] = row.children, sign = signOf(one);
        if (place.dataset.sign !== sign) {
            place.dataset.sign = sign;
            place.replaceChildren(pieces.glyph(sign, 18));
        }
        pieces.name(row, one.isProject ? one.name : `${one.name} (from your phone)`, one.count === 1 ? "1 page" : `${one.count} pages`);
        pieces.write(words, one.name);
        pieces.write(number, String(one.count));
    }

    // --- with the keys -----------------------------------------------------------------------------
    keys(event) {
        const { gBrowser } = this.frame.window, rows = [...this.pages.children], at = rows.indexOf(event.target);
        const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key];
        if (at < 0 || event.ctrlKey || event.altKey)
            return;
        if (to !== undefined)
            rows[Math.max(0, Math.min(to, rows.length - 1))].focus();
        else if (event.key === "Enter" || event.key === " ")
            event.target.click();
        else if (event.key === "Delete" || event.key === "Backspace") {
            (rows[at + 1] ?? rows[at - 1])?.focus();
            gBrowser.removeTab(this.frame.shown.pages[at].tab);
        } else
            return;
        event.preventDefault();
    }

    // --- links from somewhere else --------------------------------------------------------------------
    // Whoever lets go of a link here gets a page for it, behind the one in front.
    catchLinks() {
        const { gBrowser } = this.frame.window, links = Services.droppedLinkHandler, lit = isOver => this.empty.classList.toggle("our-target", isOver);
        this.element.addEventListener("dragover", event => {
            if (!links.canDropLink(event, true))
                return;
            event.preventDefault();
            lit(true);
        });
        this.element.addEventListener("dragleave", event => this.element.contains(event.relatedTarget) || lit(false));
        this.element.addEventListener("drop", event => {
            event.preventDefault();
            lit(false);
            const urls = links.dropLinks(event, true).map(({ url }) => url);
            if (urls.length > 0)
                gBrowser.loadTabs(urls, { inBackground: true, replace: false, allowThirdPartyFixup: true, triggeringPrincipal: links.getTriggeringPrincipal(event), policyContainer: links.getPolicyContainer(event) });
        });
    }
}
