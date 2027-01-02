// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// head.mjs: the line at the top of the window
// =============================================================================
// The buttons of the window and the name of the project, back and forward, the address, what
// can be done with the page, and a new one.
//
// The field for the address is Firefox's. While nobody types in it, ours lies over it and
// says in plain words where somebody is.
// =============================================================================
import { stop } from "../coming.mjs";
import { onlyWhatIsTyped, staysThere } from "../typed.mjs";
import { closedRows, nameRows, shareRows } from "./menus.mjs";
import { openSite } from "./site.mjs";

const SAID = 1800;

export class Head {
    constructor(frame) {
        const { window, document, pieces, shown } = frame, { BrowserCommands } = window;
        const tool = (what, label, glyph, does, size) => pieces.button(`our-tool.${what}`, label, does, pieces.glyph(glyph, size));
        this.frame = frame;
        this.bar = document.getElementById("nav-bar");
        this.root = document.documentElement;

        const control = (label, glyph, does) => pieces.button("our-control", label, does, pieces.glyph(glyph, 16));
        // From the whole screen it goes back to how the window was before.
        const fill = () => window.fullScreen ? BrowserCommands.fullScreen() : window.windowState === window.STATE_MAXIMIZED ? window.restore() : window.maximize();
        this.words = pieces.make("span.our-words");
        this.name = pieces.make("button.our-name", { "aria-haspopup": "menu", tabindex: -1, click: () => frame.pop(nameRows(frame), this.name) }, shown.isPrivate ? pieces.glyph("hand", 16) : null, this.words, pieces.glyph("down", 13));
        this.corner = pieces.make("div.our-corner", {},
            control("Close", "cross", event => BrowserCommands.tryToCloseWindow(event)),
            control("Put away", "minus", () => window.minimize()),
            control("Fill the screen", "square", fill),
            frame.isSmall ? null : this.name);

        // Firefox knows whether there is a way back, and shows the whole way on a click with the right button.
        const way = (what, label, glyph) => {
            const one = tool(`our-${what}`, label, glyph, event => BrowserCommands[what](event));
            one.addEventListener("contextmenu", event => {
                event.preventDefault();
                document.getElementById("backForwardMenu").openPopup(one, { position: "after_start", y: 6 });
            });
            return one;
        };
        this.ways = { "Browser:Back": way("back", "Back", "back"), "Browser:Forward": way("forward", "Forward", "right") };
        this.watcher = new window.MutationObserver(() => this.drawWays());
        for (const id of Object.keys(this.ways))
            this.watcher.observe(document.getElementById(id), { attributes: true, attributeFilter: ["disabled"] });

        this.lock = pieces.button("our-lock", "About this site", () => openSite(frame, this.lock));
        this.lock.draggable = true;
        this.lock.addEventListener("dragstart", event => window.gIdentityHandler.onDragStart(event));
        this.before = pieces.make("span.our-before");
        this.host = pieces.make("span.our-host");
        this.again = pieces.button("our-again", "", event => this.loads ? stop(window) : BrowserCommands.reload(event));
        this.said = pieces.make("span.our-said", { role: "status" });
        this.address = pieces.make("div.our-address", {}, pieces.make("div.our-where", {}, this.lock, pieces.make("span.our-line", {}, pieces.make("bdi.our-whole", { dir: "ltr" }, this.before, this.host))), this.said, this.again);
        document.getElementById("urlbar-container").append(this.address);
        const seek = pieces.glyph("search", 16);
        seek.classList.add("our-seek");
        window.gURLBar.querySelector(".urlbar-input-container").prepend(seek);
        // Firefox writes something else in its field now and then, for example when another search engine is
        // chosen. In a small window nobody can type there.
        const { inputField: field } = window.gURLBar, asks = frame.isSmall ? "Address" : "Search, or type an address";
        const ask = () => field.placeholder !== asks && (field.placeholder = asks);
        new window.MutationObserver(ask).observe(field, { attributes: true, attributeFilter: ["placeholder"] });
        ask();
        onlyWhatIsTyped(window);
        staysThere(window);

        this.share = tool("our-share", "Share", "share", () => frame.pop(shareRows(frame), this.share));
        this.plus = tool("our-plus", "New page", "plus", () => frame.fresh(), 17);
        this.plus.addEventListener("contextmenu", event => {
            event.preventDefault();
            frame.pop(closedRows(frame), this.plus);
        });
        this.bar.prepend(this.corner, ...frame.isSmall ? [] : Object.values(this.ways));
        if (!frame.isSmall)
            this.bar.append(this.share, this.plus);
        // There is nothing to put together here, so an empty place of the line has no menu.
        this.bar.addEventListener("contextmenu", event => {
            if (!event.target.closest("#urlbar, .unified-extensions-item"))
                event.preventDefault();
        });
    }
    draw() {
        const { shown, pieces, layers } = this.frame, { address } = shown, front = layers?.front;
        pieces.write(this.words, shown.name);
        pieces.name(this.name, shown.name);
        this.drawWays();
        this.loads = shown.loads;
        if (this.again.dataset.loads !== String(this.loads)) {
            this.again.dataset.loads = this.loads;
            this.again.replaceChildren(pieces.glyph(this.loads ? "cross" : "again", 15));
            pieces.name(this.again, this.loads ? "Stop" : "Load it again");
        }
        // Whether others can read along comes out once the site has answered. Until then its sign is missing, and
        // the name already stands where it will be.
        this.root.toggleAttribute("our-coming", !front && address.kind === "comes");
        const sign = address.kind === "web" ? address.isBroken ? "info" : address.isSafe ? "lock" : "open" : address.kind === "file" ? "page" : "info";
        if (this.lock.dataset.sign !== sign) {
            this.lock.dataset.sign = sign;
            this.lock.replaceChildren(pieces.glyph(sign, 14));
        }
        // What lies over the page has a name, and that is all there is to say of it.
        this.lock.hidden = Boolean(front) || address.kind === "own";
        this.address.classList.toggle("our-unsafe", !front && !address.isSafe);
        pieces.write(this.before, front || address.isSafe ? front ? "" : address.before : `Not secure  ${address.before}`);
        pieces.write(this.host, front ? front.title : address.name);
    }
    // Firefox turns the way back off when the page has none, and the keys for it go along. But it also leads
    // out of what lies over a page.
    drawWays() {
        const { document, layers } = this.frame;
        if (layers?.front)
            document.getElementById("Browser:Back").removeAttribute("disabled");
        for (const [id, button] of Object.entries(this.ways))
            button.disabled = document.getElementById(id).hasAttribute("disabled");
    }
    // For a moment, where the address is.
    say(text) {
        const { window, pieces } = this.frame;
        window.clearTimeout(this.saying);
        pieces.write(this.said, text);
        this.address.classList.add("our-saying");
        this.saying = window.setTimeout(() => this.address.classList.remove("our-saying"), SAID);
    }
}
