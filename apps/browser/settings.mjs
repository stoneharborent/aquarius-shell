// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// settings.mjs: the settings that are the same on every device
// =============================================================================
// The search engine, whether trackers stay out, and what was set for one site alone (§2).
// Firefox keeps each of them in a place of its own, and everything that changes them there
// goes on working: the shield beside the address, the zoom, the page with the settings.
//
// Both sides are compared with how they were the last time. What is new in Firefox goes
// into the record, and what is new in the record goes into Firefox. So what only one of
// them knows, like a search engine the phone doesn't have, is left alone by the other.
//
// Which sites want their desktop version (`desktopHosts`) means nothing here. It stays in
// the record as the phone wrote it.
// =============================================================================
import { complain } from "./complain.mjs";
import { part } from "./parts.mjs";
import { SETTINGS, meaning, noteSettings } from "./records.mjs";

export const LET_IN = "trackingprotection";      // a site where trackers are let in
const BLOCKING = "browser.contentblocking.category", ZOOM = "browser.content.full-zoom";
// Pages are run without being turned into machine code first, which is where most break-ins
// begin. It makes them slower. A page notices once its process is a new one.
const FAST = ["ion", "baselinejit", "native_regexp", "wasm_optimizingjit"].map(name => `javascript.options.${name}`);
const ENGINES = { ddg: "duckDuckGo", google: "google", bing: "bing", ecosia: "ecosia" };

const { prefs, perms } = Services;
const sites = Cc["@mozilla.org/content-pref/service;1"].getService(Ci.nsIContentPrefService2);
// Firefox moves this one now and then. If it is gone, only what is about searching stops to work.
export const search = () => part("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService;
// The zoom of a file on this computer, or of Firefox's own pages, is nobody else's business.
export const isHost = text => URL.canParse(`https://${text}`) && new URL(`https://${text}`).hostname === text;
export const letIn = () => perms.getAllByTypes([LET_IN]).filter(({ capability, principal }) => capability === perms.ALLOW_ACTION && isHost(principal.host));
export const zooms = () => new Promise((done, failed) => {
    const found = {};
    sites.getByName(ZOOM, null, {
        handleResult: ({ domain, value }) => { if (domain && isHost(domain)) found[domain] = value; },
        handleError: failed, handleCompletion: () => done(found),
    });
});

// Where Firefox keeps each of them. `read` gives the words of the contract, or nothing when
// it has no words for what somebody chose here.
const PLACES = {
    searchEngine: {
        async read() {
            const { id, name } = await search().getDefault();
            return ENGINES[id] ?? (name === "Ecosia" ? "ecosia" : undefined);
        },
        async write(text) {
            const id = Object.keys(ENGINES).find(id => ENGINES[id] === text);
            if (!id)
                return;
            await search().init();
            let engine = search().getEngineById(id);
            // Firefox only brings this one along in a few countries.
            if (text === "ecosia")
                engine ??= search().getEngineByName("Ecosia") ?? await search().addUserEngine({ name: "Ecosia", url: "https://www.ecosia.org/search?q={searchTerms}", alias: "" });
            engine.hidden = false;
            await search().setDefault(engine, search().CHANGE_REASON.UNKNOWN);
        },
    },
    blocksTrackers: {
        read: () => ({ strict: "true", standard: "false" })[prefs.getStringPref(BLOCKING, "standard")],
        write: text => prefs.setStringPref(BLOCKING, text === "true" ? "strict" : "standard"),
    },
    enhancedSecurity: {
        read: () => String(FAST.every(name => !prefs.getBoolPref(name, true))),
        write: text => FAST.forEach(name => text === "true" ? prefs.setBoolPref(name, false) : prefs.clearUserPref(name)),
    },
    trackerAllowedHosts: {
        read: () => meaning("trackerAllowedHosts", JSON.stringify(letIn().map(({ principal }) => principal.host))),
        write(text) {
            const wanted = JSON.parse(text).filter(isHost), before = letIn();
            before.filter(({ principal }) => !wanted.includes(principal.host)).forEach(one => perms.removePermission(one));
            for (const host of wanted.filter(host => !before.some(({ principal }) => principal.host === host)))
                perms.addFromPrincipal(Services.scriptSecurityManager.createContentPrincipal(Services.io.newURI(`https://${host}`), {}), LET_IN, perms.ALLOW_ACTION);
        },
    },
    pageZoom: {
        read: async () => meaning("pageZoom", JSON.stringify(await zooms())),
        async write(text) {
            const wanted = JSON.parse(text), before = JSON.parse(await this.read()), over = work => new Promise(done => work({ handleCompletion: done }));
            for (const host of Object.keys(before).filter(host => !(host in wanted)))
                await over(done => sites.removeByDomainAndName(host, ZOOM, null, done));
            for (const [host, zoom] of Object.entries(wanted).filter(([host, zoom]) => isHost(host) && before[host] !== zoom))
                await over(done => sites.set(host, ZOOM, zoom, null, done));
        },
    },
};

// For the page with the settings, which changes them where Firefox has them.
export const isOn = name => PLACES[name].read() === "true";
export const turn = (name, is) => PLACES[name].write(String(is));
export const forgetZoom = host => sites.removeByDomainAndName(host, ZOOM, null);
// The one that is asked comes with it: { chosen, names }. The phone also has Ecosia.
export async function engines() {
    const { name: chosen } = await search().getDefault(), all = await search().getVisibleEngines();
    return { chosen, names: [...new Set([...all.filter(engine => engine.isGeneralPurposeEngine).map(({ name }) => name), "Ecosia", chosen])] };
}
export async function searchWith(name) {
    if (name === "Ecosia")
        await PLACES.searchEngine.write("ecosia");
    else
        await search().setDefault(search().getEngineByName(name), search().CHANGE_REASON.USER);
}

export class Settings {
    // Browse asks DuckDuckGo and keeps trackers out, as long as nobody says anything else.
    static async start(book, store, changed) {
        const settings = new Settings();
        Object.assign(settings, { book, store, ...await store.kept("settings") });
        if (!settings.here) {
            Object.assign(settings, { here: {}, there: {} });
            await settings.set({ searchEngine: "duckDuckGo", blocksTrackers: "true" });
            await settings.each(async name => settings.here[name] = await PLACES[name].read());
            await settings.keep();
        }
        [BLOCKING, ...FAST].forEach(name => prefs.addObserver(name, changed));
        Services.obs.addObserver((permission, topic) => (!permission || permission.QueryInterface(Ci.nsIPermission).type === LET_IN) && changed(), "perm-changed");
        Services.obs.addObserver((engine, topic, what) => what === "engine-default" && changed(), "browser-search-engine-modified");
        sites.addObserverForName(ZOOM, { onContentPrefSet: changed, onContentPrefRemoved: changed });
        return settings;
    }
    // One that can't be read or set holds up neither the others nor the open pages.
    async each(work) {
        for (const name of Object.keys(PLACES)) {
            try {
                await work(name);
            } catch (error) {
                complain(name, error);
            }
        }
    }
    set(fields) {
        return this.each(async name => name in fields && PLACES[name].write(fields[name]));
    }
    keep() {
        const { here, there } = this;
        return this.store.keep("settings", { here, there });
    }

    // What somebody changed in Firefox.
    async write(now) {
        const changed = {}, before = JSON.stringify(this.here);
        await this.each(async name => {
            const text = await PLACES[name].read();
            if (text !== undefined && text !== this.here[name])
                this.there[name] = changed[name] = text;
            this.here[name] = text;
        });
        await this.store.put(noteSettings(this.book, changed, now), true);
        if (JSON.stringify(this.here) !== before)
            await this.keep();
    }
    // What another device changed.
    async show() {
        const fields = this.book.records.get(SETTINGS)?.fields ?? {};
        const changed = Object.entries(fields).map(([name, text]) => [name, meaning(name, text)]).filter(([name, text]) => name in PLACES && text !== this.there[name]);
        if (changed.length === 0)
            return;
        Object.assign(this.there, Object.fromEntries(changed));
        await this.set(Object.fromEntries(changed));
        await this.each(async name => this.here[name] = await PLACES[name].read());
        await this.keep();
    }
}
