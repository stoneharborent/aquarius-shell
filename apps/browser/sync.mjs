// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// sync.mjs: keeps this computer and the box together
// =============================================================================
// Whatever happens in the browser is written down at once, also without a box. Two
// seconds later the box hears of it. It is asked for news at the start, when somebody
// comes back to the browser, and once a minute while they are in it (§3).
//
// Writing down and taking in never happen at the same time. The way to the box can take
// long, and nothing waits for that.
// =============================================================================
import { Favorites } from "./favorites.mjs";
import { Pages, areReady, windows } from "./pages.mjs";
import { part } from "./parts.mjs";
import { Projects } from "./projects.mjs";
import { Book, Box, BoxError, noteSession, round } from "./records.mjs";
import { Settings } from "./settings.mjs";
import { Store } from "./store.mjs";
import { Visits } from "./visits.mjs";

const { PlacesUtils } = part("resource://gre/modules/PlacesUtils.sys.mjs");
const { clearTimeout, setInterval, setTimeout } = part("resource://gre/modules/Timer.sys.mjs");

// Every window hears of this when there is something new in the records.
export const NEWS = "miracle-news";
const AT_ONCE = 200, SOON = 2000, OFTEN = 60000;
const now = () => new Date().toISOString();

// The way to the box. The browser insists on a secure page everywhere, but a box in the house
// may not have one, and its address is the one somebody signed in to. What it is asked with
// goes nowhere else, so nobody can send it on.
function fetch(address, { method, headers, body }) {
    return new Promise((done, failed) => {
        const request = new XMLHttpRequest({ mozAnon: true });
        request.open(method, address);
        const channel = request.channel.QueryInterface(Ci.nsIHttpChannel);
        channel.loadInfo.httpsOnlyStatus |= Ci.nsILoadInfo.HTTPS_ONLY_EXEMPT;
        channel.loadFlags |= Ci.nsIRequest.LOAD_BYPASS_CACHE | Ci.nsIRequest.INHIBIT_CACHING;
        channel.redirectionLimit = 0;
        Object.entries(headers).forEach(([name, value]) => request.setRequestHeader(name, value));
        request.timeout = 20000;
        request.onload = () => done({ ok: request.status >= 200 && request.status < 300, status: request.status, json: async () => JSON.parse(request.responseText) });
        request.onerror = request.ontimeout = ({ type }) => failed(new Error(`The box doesn't answer (${type})`));
        request.send(body);
    });
}

export class Sync {
    static here = null;                 // once it has started
    line = Promise.resolve();
    timers = {};
    state = "alone";                    // or "busy", "fine", "away", "signed out", "refused"

    // `path` is where the records are kept, and `who` says { server, token }, or null as long as
    // nobody signed in. `back` is over when the windows of the last time are back. Until then a private
    // window can already ask for the favorites.
    static async start(path, who, back) {
        const sync = new Sync(), changed = () => sync.changed();
        sync.who = who;
        sync.store = await Store.open(path);
        // The favorites have to be there still when it writes for the last time.
        PlacesUtils.history.shutdownClient.jsclient.addBlocker("MiracleOS: write down the open pages", () => sync.end());
        await sync.store.prune(now());
        sync.book = new Book(await sync.store.session());
        const projects = await Projects.start(sync.book, sync.store, records => sync.queue(() => sync.keep(records, true)).then(changed));
        sync.pages = new Pages(sync.book, projects, changed);
        sync.favorites = new Favorites(sync.book, changed);
        sync.visits = new Visits(sync.store, work => sync.queue(work), changed);
        sync.settings = await Settings.start(sync.book, sync.store, changed);
        if (back) {
            sync.open();
            await back;
        }
        await sync.begin();
        if (!back)
            sync.open();
        return sync;
    }
    // From now on others can ask it, and it asks the box.
    open() {
        Sync.here = this;
        Services.obs.notifyObservers(null, NEWS);
        setInterval(() => Services.focus.activeWindow && this.now(), OFTEN);
        this.now();
    }
    async begin() {
        // Firefox says that the windows are back before the last of them is ready.
        while (!areReady())
            await new Promise(over => setTimeout(over, 50));
        windows().forEach(window => this.watch(window));
        const begun = this.pages.begin();
        Services.obs.addObserver(async window => {
            if (!windows().includes(window))
                return;
            this.watch(window);
            await begun;
            await this.pages.enter(window);
            Services.obs.notifyObservers(null, NEWS);
        }, "browser-delayed-startup-finished");
        await begun;
        // First what somebody did in the very last moment before, and then what the records know.
        await this.queue(() => this.write());
        await this.queue(() => this.show([...this.book.records.values()]));
    }
    watch(window) {
        this.pages.watch(window);
        window.addEventListener("activate", () => this.now());
    }
    async end() {
        Object.values(this.timers).forEach(clearTimeout);
        this.ended = true;
        await this.queue(() => this.write()).catch(() => {});
        await this.store.close();
    }

    // One after the other, and one that fails doesn't stop the next.
    queue(work) {
        const done = this.line.then(work);
        this.line = done.catch(error => console.error("MiracleOS:", error));
        return done;
    }
    later(name, time, work) {
        clearTimeout(this.timers[name]);
        this.timers[name] = setTimeout(work, time);
    }
    changed() {
        if (this.ended)
            return;
        this.later("write", AT_ONCE, () => this.queue(() => this.write()));
        this.later("sync", SOON, () => this.now());
    }

    // --- what is in the browser, and what is in the records --------------------------------------
    async write() {
        const favorites = await this.favorites.look();
        await this.keep(noteSession(this.book, { ...this.pages.look(), favorites }, now()), true);
        // Firefox gives no more answers about these when it ends. They are found at the next start.
        if (!this.ended)
            await this.settings.write(now());
    }
    async keep(records, mine) {
        await this.store.put(records, mine);
        if (records.length > 0)
            Services.obs.notifyObservers(null, NEWS);
    }
    async take(records) {
        const changed = this.book.absorb(records.filter(record => record.type !== "History"));
        await this.keep(changed, false);
        await this.visits.take(records.filter(record => record.type === "History"));
        await this.show(changed);
    }
    async show(changed) {
        if (changed.some(record => record.type === "Favorite"))
            await this.favorites.show();
        if (changed.some(record => record.type === "Tab" || record.type === "TabGroup"))
            await this.pages.show(changed);
        if (changed.some(record => record.type === "Setting"))
            await this.settings.show();
    }

    // --- the box ------------------------------------------------------------------------------------
    // Somebody can sign in or out at any moment.
    async meet() {
        const account = await this.who();
        if (JSON.stringify(account) === JSON.stringify(this.account))
            return;
        if (account && await this.store.kept("server") !== account.server) {
            await this.queue(() => this.store.startOver());
            await this.store.keep("server", account.server);
        }
        this.account = account;
        this.box = account ? new Box(account, fetch) : null;
        this.tell(account ? "fine" : "alone");
    }
    // Only one round at a time. Who asks during one gets another one after it.
    async now() {
        this.again = true;
        if (this.running)
            return;
        this.running = true;
        while (this.again && !this.ended) {
            this.again = false;
            await this.meet().catch(error => console.error("MiracleOS:", error));
            if (this.box && this.state !== "signed out")
                await this.once();
        }
        this.running = false;
    }
    async once() {
        this.tell("busy");
        try {
            await this.queue(() => this.write());
            await round({ box: this.box, cursor: await this.store.kept("cursor") ?? 0, mine: () => this.queue(() => this.store.waiting()),
                absorb: records => this.queue(() => this.take(records)), save: cursor => this.store.keep("cursor", cursor) });
            this.tell("fine");
        } catch (error) {
            if (!(error instanceof BoxError))
                console.error("MiracleOS:", error);
            this.tell(error instanceof BoxError ? error.kind : "refused");
        }
    }
    tell(state) {
        this.state = state;
        Services.obs.notifyObservers(null, "miracle-sync", state);
    }
}
