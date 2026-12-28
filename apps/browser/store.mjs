// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// store.mjs: the records of this computer, in a file
// =============================================================================
// One SQLite file in the browser's own folder. A year of history can be fifty thousand
// pages, so that part is never read as a whole.
//
// A record that changed here waits until the box has it. The iPhone finds those by their
// time. Here a page can be written down while a round is on its way, and by its time it
// would be too old for the next one, so it is marked instead.
// =============================================================================
import { part } from "./parts.mjs";
import { changedAt, plainAddress } from "./records.mjs";

const { Sqlite } = part("resource://gre/modules/Sqlite.sys.mjs");

const TABLES = [
    "CREATE TABLE records (id TEXT PRIMARY KEY, type TEXT NOT NULL, changed INTEGER NOT NULL, url TEXT, record TEXT NOT NULL, waiting INTEGER) WITHOUT ROWID",
    "CREATE INDEX waiting ON records (waiting) WHERE waiting IS NOT NULL",
    "CREATE INDEX addresses ON records (url) WHERE url IS NOT NULL",
    "CREATE INDEX days ON records (changed) WHERE url IS NOT NULL",
    "CREATE TABLE kept (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID",
];
const recordOf = row => JSON.parse(row.getResultByName("record"));

export class Store {
    static async open(path) {
        const store = new Store();
        store.file = await Sqlite.openConnection({ path });
        if (await store.file.getSchemaVersion() === 0) {
            await store.file.executeTransaction(async () => {
                for (const table of TABLES)
                    await store.file.execute(table);
                await store.file.setSchemaVersion(1);
            });
        }
        const [last] = await store.file.execute("SELECT max(waiting) AS turn FROM records");
        store.turn = last.getResultByName("turn") ?? 0;
        return store;
    }
    close() {
        return this.file.close();
    }

    async find(sql, params) {
        return (await this.file.executeCached(`SELECT record FROM records WHERE ${sql}`, params)).map(recordOf);
    }
    // Groups, tabs, favorites and settings. There are never many.
    session() {
        return this.find("type != 'History'");
    }
    get(id) {
        return this.find("id = :id", { id }).then(found => found[0] ?? null);
    }
    // Every day somebody was on this page.
    visitsTo(url) {
        return this.find("url = :url", { url: plainAddress(url) });
    }

    visitsSince(since) {
        return this.find("url IS NOT NULL AND changed >= :since", { since: +since });
    }

    // The history from the last page back. `last` is where to go on, and every one of the words has to be
    // in the name or in the address.
    history(words, last, most) {
        const has = words.map((_, at) => ` AND ifnull(json_extract(record, '$.fields.title'), '') || ' ' || url LIKE :word${at} ESCAPE '/'`).join("");
        return this.find(`url IS NOT NULL AND (changed, id) < (:changed, :id)${has} ORDER BY changed DESC, id DESC LIMIT :most`,
            { changed: last ? +last.at : Number.MAX_SAFE_INTEGER, id: last?.id ?? "", most, ...Object.fromEntries(words.map((word, at) => [`word${at}`, `%${word.replace(/[%_/]/g, "/$&")}%`])) });
    }

    // `mine` says that it changed here, so the box has to hear of it.
    async put(records, mine) {
        if (records.length === 0)
            return;
        const waiting = mine ? ++this.turn : null;
        await this.file.executeTransaction(async () => {
            for (const record of records)
                await this.file.executeCached("INSERT OR REPLACE INTO records VALUES (:id, :type, :changed, :url, :record, :waiting)",
                    { id: record.id, type: record.type, changed: Math.max(0, changedAt(record)), url: record.type === "History" && record.fields.url ? plainAddress(record.fields.url) : null, record: JSON.stringify(record), waiting });
        });
    }
    async waiting() {
        const turn = this.turn;
        return {
            records: await this.find("waiting IS NOT NULL ORDER BY waiting"),
            sent: () => this.file.executeCached("UPDATE records SET waiting = NULL WHERE waiting <= :turn", { turn }),
        };
    }
    // The history from this moment on, or all of it.
    async forgetHistory(now, since = new Date(0)) {
        const waiting = ++this.turn;
        await this.file.execute(`UPDATE records SET url = NULL, waiting = :waiting, changed = :changed,
            record = json_object('id', id, 'type', type, 'fields', json('{}'), 'stamps', json('{}'), 'deletedAt', :now)
            WHERE url IS NOT NULL AND changed >= :since`, { waiting, changed: Date.parse(now), now, since: +since });
    }
    // The box does the same with its own (§3).
    async prune(now) {
        const day = 86400000, time = Date.parse(now);
        await this.file.execute("DELETE FROM records WHERE changed < :old AND json_extract(record, '$.deletedAt') IS NOT NULL OR changed < :year AND type = 'History'", { old: time - 90 * day, year: time - 366 * day });
    }

    async kept(name) {
        const [row] = await this.file.executeCached("SELECT value FROM kept WHERE name = :name", { name });
        return row ? JSON.parse(row.getResultByName("value")) : null;
    }
    keep(name, value) {
        return this.file.executeCached("INSERT OR REPLACE INTO kept VALUES (:name, :value)", { name, value: JSON.stringify(value) });
    }
    // For another box, which knows nothing of this computer yet.
    async startOver() {
        await this.file.execute("UPDATE records SET waiting = :turn", { turn: ++this.turn });
        await this.keep("cursor", 0);
    }
}
