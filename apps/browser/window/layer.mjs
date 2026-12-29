// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// layer.mjs: what lies over the page for a while
// =============================================================================
// The history, the downloads and the settings aren't pages. They belong to the window, so
// they lie over whatever is open there, and it is still there when they go. They go with
// Escape, with the arrow back, with their cross, or when somebody turns to a page.
// =============================================================================
import { complain } from "../complain.mjs";

export class Layer {
    constructor(frame, title, ...tools) {
        const { pieces } = frame, cross = pieces.button("our-tool", "Close", () => frame.hide(), pieces.glyph("cross", 17));
        cross.tabIndex = 0;
        Object.assign(this, { frame, title });
        this.body = pieces.make("div.our-body");
        this.element = pieces.make("main.our-layer", { "aria-label": title, tabindex: -1 }, pieces.make("header.our-top", {}, pieces.make("h1.our-big", {}, title), ...tools, cross), this.body);
    }
    // For those that have something to do then.
    open() {}
    shut() {}
    draw() {}
    // Where the keys go when it opens.
    get first() {
        return this.element;
    }
}

export class Layers {
    constructor(frame, kinds) {
        const { window: { gBrowser, isBlankPageURL } } = frame, { LOCATION_CHANGE_SAME_DOCUMENT, LOCATION_CHANGE_RELOAD } = Ci.nsIWebProgressListener;
        Object.assign(this, { frame, kinds, made: {}, front: null, skipped: null });
        frame.window.addEventListener("keydown", event => {
            if (event.key !== "Escape" || !this.front || event.defaultPrevented || event.target.closest("#urlbar"))
                return;
            event.preventDefault();
            this.hide();
        });
        gBrowser.tabContainer.addEventListener("TabSelect", () => this.hide(false));
        // Nobody can see the page below, so it doesn't get the keys either. Firefox gives them to it a moment
        // after somebody turned to it.
        gBrowser.tabpanels.addEventListener("focus", () => this.front?.first.focus(), true);
        gBrowser.addProgressListener({
            // Another page is there. An empty one only gets ready. Whoever is typing an address goes on with that.
            onLocationChange: (progress, request, { spec }, flags) => progress.isTopLevel && request && !isBlankPageURL(spec) && !(flags & (LOCATION_CHANGE_SAME_DOCUMENT | LOCATION_CHANGE_RELOAD)) && this.hide(this.front?.element.contains(frame.document.activeElement)),
            QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
        });
        this.leadOut();
    }
    // Back leads out of here first, whoever asks for it: the arrow at the top, the keys, the button on the
    // side of a mouse, or two fingers on a trackpad. For the fingers Firefox draws an arrow over the page, and
    // that has to be over us, too.
    leadOut() {
        const { window: { BrowserCommands: ways, gHistorySwipeAnimation: fingers = {} }, document } = this.frame, { back } = ways, { canGoBack, startAnimation } = fingers;
        ways.back = event => this.front ? this.hide() : back.call(ways, event);
        fingers.canGoBack = () => this.front !== null || canGoBack.call(fingers);
        fingers.startAnimation = () => {
            startAnimation.call(fingers);
            const arrow = document.getElementById("historySwipeAnimationContainer");
            if (arrow)
                document.getElementById("tabbrowser-tabbox").append(arrow);
        };
    }
    show(name) {
        try {
            const layer = this.made[name] ??= new this.kinds[name](this.frame);
            if (this.front !== layer) {
                this.hide(false);
                this.front = layer;
                this.frame.document.getElementById("tabbrowser-tabbox").append(layer.element);
                layer.open();
                this.frame.draw();
            }
            layer.first.focus({ preventScroll: true });
            return this.front;
        } catch (error) {
            this.fail(error);
            return null;
        }
    }
    // The window goes on without it.
    fail(error) {
        complain(error);
        this.hide();
        this.frame.say("That didn't open");
    }
    // `isBack` says that somebody wants to go on with the page below.
    hide(isBack = true) {
        const { front, frame: { window, window: { gBrowser, gURLBar }, shown } } = this;
        if (!front)
            return;
        this.front = null;
        window.UpdateBackForwardCommands?.(gBrowser.webNavigation);
        front.element.remove();
        front.shut();
        this.frame.draw();
        if (isBack)
            (shown.isStart ? gURLBar : gBrowser.selectedBrowser).focus();
    }
    // The window is Firefox's own again.
    end() {
        this.skip(null);
        this.front = null;
    }
    // The Tab key passes this one by.
    skip(browser) {
        if (this.skipped === browser)
            return;
        this.skipped?.removeAttribute("tabindex");
        browser?.setAttribute("tabindex", -1);
        this.skipped = browser;
    }
    draw() {
        const { front, frame: { window: { gBrowser }, document, shown } } = this;
        document.documentElement.toggleAttribute("our-layered", front !== null);
        // The start page lies over an empty one, too.
        this.skip(front || shown.isStart ? gBrowser.selectedBrowser : null);
        try {
            front?.draw();
        } catch (error) {
            this.fail(error);
        }
    }
}
