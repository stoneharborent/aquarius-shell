// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// site.mjs: what is different on one site
// =============================================================================
// Whether trackers are let in there, how large its pages are, and what it may do. Firefox
// keeps all of that, and what it asks somebody ("May it use your camera?") ends up in the
// same place. Trackers and sizes are the same on every device (settings.mjs).
// =============================================================================
import { part } from "./parts.mjs";
import { forgetZoom, isHost, letIn, zooms } from "./settings.mjs";

const { ContentBlockingAllowList } = part("moz-src:///toolkit/components/antitracking/ContentBlockingAllowList.sys.mjs");
const { SitePermissions } = part("resource:///modules/SitePermissions.sys.mjs");

const { perms } = Services, { ALLOW, BLOCK, SCOPE_PERSISTENT } = SitePermissions;
// What a site may do, by the name Firefox has for it. A camera can also be allowed alone, with its own
// name behind this one.
export const MAY = { camera: "Camera", microphone: "Microphone", geo: "Location", "desktop-notification": "Notifications" };
// Other windows are a matter of their own. A page that opens one without a click is held back, and a bar
// over the page asks. Only what somebody allowed there counts here.
const ALL = { ...MAY, popup: "Other windows" };
const kindOf = type => type.split("^")[0];

export class Site {
    // The page in front.
    constructor(window) {
        const { selectedBrowser: browser } = window.gBrowser;
        Object.assign(this, { window, browser, principal: browser.contentPrincipal, address: browser.currentURI });
    }
    get canBlock() {
        return ContentBlockingAllowList.canHandle(this.browser);
    }
    get blocks() {
        return !ContentBlockingAllowList.includes(this.browser);
    }
    // It only counts from the next time the page is loaded.
    block(is) {
        ContentBlockingAllowList[is ? "remove" : "add"](this.browser);
        this.browser.reload();
    }

    get zoom() {
        return this.window.ZoomManager.getZoomForBrowser(this.browser);
    }
    larger() {
        return this.window.FullZoom.enlarge(this.browser);
    }
    smaller() {
        return this.window.FullZoom.reduce(this.browser);
    }

    // "allow", "block", or "ask", which is also what it is when nobody was asked yet.
    may(name) {
        const states = SitePermissions.getAllForBrowser(this.browser).filter(({ id }) => kindOf(id) === name).map(({ state }) => state);
        return states.includes(BLOCK) ? "block" : states.includes(ALLOW) ? "allow" : "ask";
    }
    let(name, how) {
        const { browser, principal } = this, uses = browser.browsingContext.currentWindowGlobal?.hasActivePeerConnections || this.window.gBrowser.selectedTab.hasAttribute("sharing");
        for (const { id } of SitePermissions.getAllForBrowser(browser).filter(({ id }) => kindOf(id) === name))
            SitePermissions.removeFromPrincipal(principal, id, browser);
        if (how !== "ask")
            SitePermissions.setForPrincipal(principal, name, how === "allow" ? ALLOW : BLOCK, SCOPE_PERSISTENT, browser);
        // What it uses right now, it would go on using.
        if (uses && how !== "allow")
            browser.reload();
    }

    // What it has stored here: whoever was signed in there isn't any more.
    async clear() {
        await part("resource:///modules/SiteDataManager.sys.mjs").SiteDataManager.remove(this.address.host);
        this.browser.reload();
    }
    get isUsual() {
        return this.zoom === 1 && (!this.canBlock || this.blocks) && Object.keys(ALL).every(name => this.may(name) === "ask");
    }
    async reset() {
        Object.keys(ALL).forEach(name => this.let(name, "ask"));
        await this.window.FullZoom.reset(this.browser);
        if (this.canBlock && !this.blocks)
            this.block(true);
    }
}

// Every site that has something of its own: { host, words }. What was said in a private window stays there.
export async function sites() {
    const found = new Map(), add = (host, word) => found.set(host, (found.get(host) ?? new Set()).add(word));
    letIn().forEach(({ principal }) => add(principal.host, "Trackers let in"));
    Object.entries(await zooms()).forEach(([host, zoom]) => add(host, `${Math.round(zoom * 100)} %`));
    for (const { principal, type, capability } of perms.all.filter(({ type, principal }) => kindOf(type) in ALL && !principal.privateBrowsingId && isHost(principal.host)))
        add(principal.host, `${ALL[kindOf(type)]} ${capability === ALLOW ? "allowed" : "not allowed"}`);
    return [...found].map(([host, words]) => ({ host, words: [...words].join(", ") })).sort((a, b) => a.host.localeCompare(b.host));
}
// It is like every other site again.
export function forget(host) {
    [...letIn(), ...perms.all.filter(({ type }) => kindOf(type) in ALL)].filter(({ principal }) => principal.host === host).forEach(one => perms.removePermission(one));
    forgetZoom(host);
}
