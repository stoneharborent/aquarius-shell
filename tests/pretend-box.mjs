// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pretend-box.mjs: a box for the browser's tests
// =============================================================================
// It answers like the real one (aquarius-drive, backend/src/browser.ts), but forgets
// everything when the test is over.
// =============================================================================
import { createServer } from "node:http";
import * as r from "../apps/browser/records.mjs";

export class PretendBox {
    rows = new Map();
    seq = 0;
    floor = 0;
    asked = 0;
    // The first box of December 2026 told a new device to begin again and again, once it had
    // forgotten something. Some of them may still do that.
    old = false;
    fetch = async (address, { method, headers, body }) => {
        this.asked++;
        const { pathname, searchParams } = new URL(address), say = (status, answer) => new Response(JSON.stringify(answer), { status });
        if (headers.Authorization !== "Bearer good")
            return say(401, { error: "revoked" });
        if (pathname !== "/browser/records")
            return say(404, {});
        if (method === "GET") {
            // Below zero is the middle of a full download, and that one can't have missed anything.
            const since = Number(searchParams.get("since")), limit = Number(searchParams.get("limit")), from = Math.abs(since), isFull = since <= 0;
            if (!isFull && from < this.floor)
                return say(410, { error: "cursor_expired" });
            const rows = [...this.rows.values()].filter(row => row.seq > from).sort((a, b) => a.seq - b.seq), page = rows.slice(0, limit);
            const more = rows.length > page.length, last = page.at(-1)?.seq ?? from;
            return say(200, { records: page, cursor: isFull && more && !this.old ? -last : isFull ? Math.max(last, more ? 0 : this.floor) : last, more });
        }
        const { records } = JSON.parse(body), out = [], isTooLong = ({ fields }) => Object.values(fields).some(text => text.length > 16384);
        if (records.length > 500 || this.old && records.some(isTooLong))
            return say(400, { error: "too much" });
        for (const sent of records.filter(record => !isTooLong(record))) {
            const stored = this.rows.get(sent.id), merged = stored ? r.merge(stored, sent) : sent;
            if (!stored || !r.same(stored, merged))
                this.rows.set(sent.id, { ...merged, seq: ++this.seq });
            if (!r.same(merged, sent))
                out.push(merged);
        }
        return say(200, { records: out, ...!this.old && { skipped: records.filter(isTooLong).map(({ id }) => id) } });
    };
    // What the box does every night with what was deleted 90 days ago.
    forget(id) {
        this.floor = Math.max(this.floor, this.rows.get(id).seq);
        this.rows.delete(id);
    }
    // For a browser that can only be reached over the network.
    async serve() {
        const server = createServer(async (request, answer) => {
            let body = "";
            for await (const piece of request)
                body += piece;
            const said = await this.fetch(`http://box${request.url}`, { method: request.method, headers: { Authorization: request.headers.authorization }, body });
            answer.writeHead(said.status, { "Content-Type": "application/json" }).end(await said.text());
        });
        await new Promise(done => server.listen(0, "127.0.0.1", done));
        server.unref();
        return `http://127.0.0.1:${server.address().port}`;
    }
}
// Another device that follows the contract, like the iPhone: what it changed it finds by its time.
export class Device {
    book = new r.Book();
    pushed = null;
    cursor = 0;
    constructor(box, token = "good") {
        this.box = new r.Box({ server: "https://box.example:4000/", token }, box.fetch);
    }
    sync(now = new Date().toISOString()) {
        const mine = () => ({ records: this.book.since(this.pushed), sent: () => { this.pushed = now; } });
        return r.round({ box: this.box, cursor: this.cursor, mine, absorb: records => this.book.absorb(records), save: cursor => { this.cursor = cursor; } });
    }
    // Changes what is open on it, like somebody who taps on something. A test can do that in
    // the same thousandth of a second in which it has asked the box, and nobody else.
    now() {
        return new Date(Math.max(Date.now(), Date.parse(this.pushed ?? 0) + 1)).toISOString();
    }
    change(work) {
        const session = r.sessionOf(this.book);
        work(session);
        return r.noteSession(this.book, session, this.now());
    }
}
