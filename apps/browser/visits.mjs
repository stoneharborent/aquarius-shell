// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// visits.mjs: the history, and where Firefox keeps it
// =============================================================================
// Firefox keeps every single visit. A record is a page on a day, so somebody who goes to
// the same page ten times on a Monday has one (§2.1). What is forgotten here is
// forgotten on the other devices too, and the other way round.
//
// Pages in a private window never get here, because Firefox itself doesn't keep them.
// =============================================================================
import { part } from "./parts.mjs";
import { changedAt, historyId, historyRecord, isWeb, merge, same, tombstone } from "./records.mjs";
import { LET_IN, search } from "./settings.mjs";

const { PlacesUtils } = part("resource://gre/modules/PlacesUtils.sys.mjs");

const { history } = PlacesUtils, { LINK, EMBED, FRAMED_LINK, DOWNLOAD } = history.TRANSITIONS;
const SEEN_BY_NOBODY = [EMBED, FRAMED_LINK, DOWNLOAD], DAY = 86400000, MOMENT = 10000;
const alive = record => record !== null && !record.deletedAt;
// Whoever shows the history hears this when it is different.
export const VISITS = "miracle-visits";
const tell = () => Services.obs.notifyObservers(null, VISITS);

export class Visits {
    // `queue` runs one thing after the other, and `changed` is told that the box can hear of it.
    constructor(store, queue, changed) {
        Object.assign(this, { store, queue, changed });
        this.own = 0;
        this.passed = new Map();        // addresses that a page had only for a moment, and until when
        PlacesObservers.addListener(["page-visited", "page-title-changed", "page-removed", "history-cleared"], events => {
            const news = events.filter(({ type }) => type !== "page-removed" || this.own === 0);
            queue(async () => {
                for (const event of news)
                    await this.hear(event);
            });
        });
        queue(() => this.before());
    }
    // Firefox tells of a visit only once, and the page that opens the browser is there before we are.
    async before() {
        const file = await PlacesUtils.promiseDBConnection(), start = Services.startup.getStartupInfo().process * 1000;
        const found = await file.execute("SELECT url, title, hidden, visit_date / 1000 AS time, visit_type AS type FROM moz_historyvisits JOIN moz_places ON moz_places.id = place_id WHERE visit_date >= :start ORDER BY visit_date", { start });
        for (const row of found) {
            const [url, lastKnownTitle, hidden, visitTime, transitionType] = ["url", "title", "hidden", "time", "type"].map(name => row.getResultByName(name));
            if (isWeb(url))
                await this.visited({ url, lastKnownTitle, hidden, visitTime, transitionType });
        }
        tell();
    }
    // As soon as it is there, a page can give itself another address: DuckDuckGo does it with every search,
    // and many sites with a link from a newsletter. The way back doesn't know the first one any more, and
    // both would stand in the history, with the same name.
    watch({ gBrowser }) {
        const places = new WeakMap();
        gBrowser.addTabsProgressListener({
            onLocationChange: (browser, { isTopLevel }, _request, { spec: url }) => {
                if (!isTopLevel)
                    return;
                const at = new Date(), index = browser.browsingContext.sessionHistory?.index, before = places.get(browser);
                places.set(browser, { url, index, at });
                if (index >= 0 && before?.index === index && at - before.at < MOMENT && isWeb(before.url) && isWeb(url) && historyId(before.url, at) !== historyId(url, at))
                    this.pass(before.url, at);
            },
        });
    }
    pass(url, at) {
        this.passed.forEach((until, old) => at - until > MOMENT && this.passed.delete(old));
        this.passed.set(url, at);
        this.queue(async () => {
            const record = await this.store.get(historyId(url, at));
            if (alive(record) && at - changedAt(record) < MOMENT)
                await this.leaveOut(record, at);
        });
    }
    // Whoever was there earlier on this day was really there.
    async leaveOut({ id, type, fields }, at) {
        if (Number(fields.visitCount) > 1)
            return;
        await this.store.put([tombstone(id, type, at.toISOString())], true);
        this.changed();
        tell();
        // The address field suggests what Firefox knows. A site that somebody typed stays there, but not a
        // search: the other address has the same words.
        if (search().parseSubmissionURL(fields.url).engine)
            await this.forget(fields);
    }
    // Firefox also tells of what we throw away ourselves. But it only names the page, and by then the
    // records already say which days are gone.
    async quietly(work) {
        this.own++;
        try {
            await work();
        } finally {
            this.own--;
        }
    }
    async hear(event) {
        if (event.type === "history-cleared")
            await this.store.forgetHistory(new Date().toISOString());
        else if (!isWeb(event.url))
            return;
        else if (event.type === "page-visited")
            await this.visited(event);
        else if (event.type === "page-title-changed")
            await this.named(event);
        else if (event.reason === PlacesVisitRemoved.REASON_DELETED)
            await this.forgotten(event.url);
        this.changed();
        tell();
    }
    async visited({ url, visitTime, hidden, transitionType, lastKnownTitle }) {
        if (hidden || SEEN_BY_NOBODY.includes(transitionType))
            return;
        const visitedAt = new Date(visitTime), old = await this.store.get(historyId(url, visitedAt)), known = alive(old) ? old.fields : null;
        // It can also be one that another device has just told us about.
        if (known && Date.parse(known.visitedAt) >= visitTime)
            return;
        const record = historyRecord({ url, title: lastKnownTitle || known?.title || "", visitedAt, visitCount: (Number(known?.visitCount) || 0) + 1 });
        await this.store.put([record], true);
        // Sometimes the page already has another address when Firefox tells of this one.
        const until = this.passed.get(url);
        if (visitTime <= until)
            await this.leaveOut(record, until);
    }
    // The title of a page comes a moment after the visit.
    async named({ url, title }) {
        const record = await this.store.get(historyId(url, new Date()));
        if (alive(record) && title && record.fields.title !== title)
            await this.store.put([{ ...record, fields: { ...record.fields, title } }], true);
    }
    // Somebody deleted this page in one of Firefox's own lists, or only the last hours of everything.
    // Firefox forgets old days by itself. So if there are any left, only a young one can be deleted.
    async forgotten(url) {
        const page = await history.fetch(url, { includeVisits: true }), left = new Set((page?.visits ?? []).map(({ date }) => historyId(url, date)));
        const from = left.size > 0 ? Date.now() - 2 * DAY : 0;
        const gone = (await this.store.visitsTo(url)).filter(record => !left.has(record.id) && changedAt(record) >= from);
        await this.store.put(gone.map(({ id, type }) => tombstone(id, type, new Date().toISOString())), true);
    }

    // --- what somebody does with it -----------------------------------------------------------------
    // Where somebody was, the last page first: { id, title, url, at }. Every word of `text` has to be in the
    // name or in the address. `last` is the one to go on after.
    async read(text = "", last = null, most = 100) {
        const found = await this.store.history(text.split(/\s+/).filter(word => word), last, most);
        return found.map(record => ({ id: record.id, title: record.fields.title, url: record.fields.url, at: new Date(changedAt(record)) }));
    }
    // One page of one day. Firefox itself may have forgotten it already.
    async drop(id) {
        await this.queue(async () => {
            const record = await this.store.get(id);
            if (!alive(record))
                return;
            await this.store.put([tombstone(id, record.type, new Date().toISOString())], true);
            tell();
            await this.forget(record.fields);
        });
        this.changed();
    }
    // Everything since this moment, or all of it. What sites have stored in that time goes along, as on
    // the phone, and with all of it also what they were allowed to do. Open pages and favorites stay.
    async clear(since) {
        const isLong = since && Date.now() - since >= DAY, visited = isLong ? await this.store.visitsSince(since) : [];
        await this.queue(() => this.store.forgetHistory(new Date().toISOString(), since));
        this.changed();
        tell();
        const { Sanitizer } = part("resource:///modules/Sanitizer.sys.mjs"), sweep = (what, from) => Sanitizer.sanitize(what, { range: from ? [from * 1000, Date.now() * 1000] : null });
        await this.quietly(() => sweep(["browsingHistoryAndDownloads", "cache", "formdata"], since));
        // Firefox only knows for one day which sites have stored something. For the time before, these are
        // the sites somebody was on.
        if (isLong) {
            await Services.cookies.removeAllSince(since * 1000);
            await part("resource:///modules/SiteDataManager.sys.mjs").SiteDataManager.remove([...new Set(visited.map(({ fields }) => new URL(fields.url).hostname))]);
        }
        await sweep(["cookiesAndStorage"], isLong ? Date.now() - DAY + 60000 : since);
        if (!since)
            Services.perms.removePermissionsExceptDefaults(Services.perms.all.filter(({ type }) => type !== LET_IN));
    }

    // --- what another device did ----------------------------------------------------------------------
    async take(records) {
        const pages = new Map(), changed = [];
        for (const there of records) {
            const here = await this.store.get(there.id), both = here ? merge(here, there) : there;
            if (here && same(here, both))
                continue;
            changed.push(both);
            if (both.deletedAt && alive(here))
                await this.forget(here.fields);
            else if (!both.deletedAt && isWeb(both.fields.url))
                pages.set(both.id, { url: both.fields.url, title: both.fields.title || null, visits: [{ date: new Date(Math.min(Date.parse(both.fields.visitedAt), Date.now())), transition: LINK }] });
        }
        // First the records: Firefox tells of these visits too, and then they are known already.
        await this.store.put(changed, false);
        if (pages.size > 0)
            await history.insertMany([...pages.values()]);
        if (changed.length > 0)
            tell();
    }
    async forget({ url, visitedAt }) {
        const from = new Date(visitedAt), page = isWeb(url) ? await history.fetch(url, { includeVisits: true }) : null;
        if (!page)
            return;
        from.setHours(0, 0, 0, 0);
        const until = new Date(from);
        until.setDate(until.getDate() + 1);
        await this.quietly(() => history.removeVisitsByFilter({ url: page.url, beginDate: from, endDate: new Date(until - 1) }));
    }
}
