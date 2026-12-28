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
import { PlacesUtils } from "resource://gre/modules/PlacesUtils.sys.mjs";
import { historyId, historyRecord, isWeb, merge, same, tombstone } from "./records.mjs";

const { history } = PlacesUtils, { LINK, EMBED, FRAMED_LINK, DOWNLOAD } = history.TRANSITIONS;
const SEEN_BY_NOBODY = [EMBED, FRAMED_LINK, DOWNLOAD];
const alive = record => record !== null && !record.deletedAt;

export class Visits {
    // `queue` runs one thing after the other, and `changed` is told that the box can hear of it.
    constructor(store, queue, changed) {
        Object.assign(this, { store, changed });
        PlacesObservers.addListener(["page-visited", "page-title-changed", "page-removed", "history-cleared"], events => queue(async () => {
            for (const event of events)
                await this.hear(event);
        }));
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
    }
    async visited({ url, visitTime, hidden, transitionType, lastKnownTitle }) {
        if (hidden || SEEN_BY_NOBODY.includes(transitionType))
            return;
        const visitedAt = new Date(visitTime), old = await this.store.get(historyId(url, visitedAt)), known = alive(old) ? old.fields : null;
        // It can also be one that another device has just told us about.
        if (known && Date.parse(known.visitedAt) >= visitTime)
            return;
        await this.store.put([historyRecord({ url, title: lastKnownTitle || known?.title || "", visitedAt, visitCount: (Number(known?.visitCount) || 0) + 1 })], true);
    }
    // The title of a page comes a moment after the visit.
    async named({ url, title }) {
        const record = await this.store.get(historyId(url, new Date()));
        if (alive(record) && title && record.fields.title !== title)
            await this.store.put([{ ...record, fields: { ...record.fields, title } }], true);
    }
    // Somebody deleted this page from the history, or only the last hour of everything.
    async forgotten(url) {
        const page = await history.fetch(url, { includeVisits: true }), left = new Set((page?.visits ?? []).map(({ date }) => historyId(url, date)));
        const gone = (await this.store.visitsTo(url)).filter(({ id }) => !left.has(id));
        await this.store.put(gone.map(({ id, type }) => tombstone(id, type, new Date().toISOString())), true);
    }

    // What came from another device.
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
    }
    async forget({ url, visitedAt }) {
        const from = new Date(visitedAt), page = isWeb(url) ? await history.fetch(url, { includeVisits: true }) : null;
        if (!page)
            return;
        from.setHours(0, 0, 0, 0);
        const until = new Date(from);
        until.setDate(until.getDate() + 1);
        await history.removeVisitsByFilter({ url: page.url, beginDate: from, endDate: new Date(until - 1) });
    }
}
