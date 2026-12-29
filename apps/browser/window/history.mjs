// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// history.mjs: where somebody was
// =============================================================================
// Day by day, on every device. What is taken away here goes from the others too.
// =============================================================================
import { Sync } from "../sync.mjs";
import { VISITS } from "../visits.mjs";
import { Layer } from "./layer.mjs";
import { clockText, dayText } from "./words.mjs";

const MANY = 60, SOON = 120, NEAR = 600;

// What there is to clear, as on the phone: since when, and how it is called.
const midnight = back => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - back);
    return day;
};
const RANGES = [["The last hour", () => new Date(Date.now() - 3600000)], ["Today", () => midnight(0)], ["Today and yesterday", () => midnight(1)], ["Everything", () => null]];
export function clearRows(frame) {
    return RANGES.map(([text, since]) => ({
        text, does: async () => {
            const isAll = since() === null, yes = await frame.ask({
                glyph: "clock", title: isAll ? "Clear all of your history?" : `Clear ${text[0].toLowerCase()}${text.slice(1)}?`, no: "Keep it", yes: "Clear",
                about: `${isAll ? "It goes from all your devices" : "This part of your history goes from all your devices"}, and what sites have stored here${isAll ? "" : " in that time"} goes with it. So some of them ask you to sign in again. Your favorites and open pages stay.`,
            });
            if (yes)
                await Sync.here.visits.clear(since());
        },
    }));
}

export class Past extends Layer {
    constructor(frame) {
        const { window, pieces } = frame, clear = pieces.push("Clear…", () => this.clear());
        super(frame, "History", clear);
        this.clear = () => frame.pop(clearRows(frame), clear);
        this.field = pieces.field("search", "Search by name or address", () => {
            window.clearTimeout(this.soon);
            this.soon = window.setTimeout(() => this.read(), SOON);
        });
        this.list = pieces.make("div.our-list");
        this.nothing = pieces.make("p.our-nothing", {});
        this.body.addEventListener("keydown", event => this.keys(event));
        this.body.append(this.field, this.list, this.nothing);
        this.body.addEventListener("scroll", () => this.body.scrollHeight - this.body.scrollTop - this.body.clientHeight < NEAR && this.more());
        // Something was written down or taken away.
        this.hears = () => this.read(Math.max(MANY, this.found.length));
        window.addEventListener("unload", () => this.frame.layers?.front === this && this.shut(), { once: true });
        this.found = [];
    }
    get first() {
        return this.field.querySelector("input");
    }
    open() {
        this.first.value = "";
        this.isNew = true;
        Services.obs.addObserver(this.hears, VISITS);
    }
    // Right after the start the window is there before the records are. And the pictures of sites are
    // found one after the other.
    draw() {
        if (this.isNew && Sync.here) {
            this.isNew = false;
            this.read();
        } else if (this.waits)
            this.fill();
    }
    shut() {
        this.frame.window.clearTimeout(this.soon);
        Services.obs.removeObserver(this.hears, VISITS);
    }
    // One that is asked later can be answered first.
    async read(most = MANY) {
        const turn = this.turn = {}, text = this.first.value, found = await Sync.here.visits.read(text, null, most);
        if (turn !== this.turn)
            return;
        Object.assign(this, { found, text, isAll: found.length < most });
        this.fill();
    }
    async more() {
        const { turn, found, text } = this;
        if (this.isAll || this.reads)
            return;
        this.reads = true;
        const next = await Sync.here.visits.read(text, found.at(-1), MANY);
        this.reads = false;
        if (turn !== this.turn)
            return;
        Object.assign(this, { found: [...found, ...next], isAll: next.length < MANY });
        this.fill();
    }
    fill() {
        this.waits = false;
        const { frame: { pieces }, found, text } = this, days = Object.entries(Object.groupBy(found, ({ at }) => dayText(at)));
        pieces.fill(this.list, days.flatMap(([day, pages]) => [{ id: day, day }, ...pages]), {
            id: ({ id }) => id,
            make: one => one.day ? pieces.make("h2.our-day", {}, one.day) : this.row(one),
            show: (row, one) => one.day || this.show(row, one),
        });
        // The Tab key stops once in a list that can go on for years. The arrow keys go through it.
        this.list.querySelectorAll(".our-entry").forEach((row, at) => { row.tabIndex = at === 0 ? 0 : -1; });
        pieces.write(this.nothing, found.length > 0 ? "" : text ? "Nothing in your history is called that." : "You haven't been anywhere yet. The pages you visit stand here, day by day.");
    }
    row({ id }) {
        const { frame, frame: { pieces } } = this, here = () => this.found.find(one => one.id === id), drop = pieces.button("our-small.our-shut", "", event => {
            event.stopPropagation();
            this.drop(id);
        }, pieces.glyph("cross", 13));
        const go = event => event.button < 2 && frame.go(here().url, event);
        return pieces.make("div.our-entry", { role: "link", "data-id": id, click: go, auxclick: go },
            pieces.make("span.our-place"), pieces.make("span.our-words"), pieces.make("span.our-words.our-about"), pieces.make("span.our-number"), drop);
    }
    show(row, { title, url, at }) {
        const { pieces, shown } = this.frame, [place, words, about, clock, drop] = row.children, { host, picture } = shown.site(url), name = title || host;
        this.waits ||= picture === undefined;
        row.title = url;
        pieces.tell(row, name, [title && host, clockText(at)].filter(word => word).join(", "));
        pieces.name(drop, "Take it out of your history", name);
        pieces.show(place, picture, host, title);
        pieces.write(words, name);
        pieces.write(about, title ? host : "");
        pieces.write(clock, clockText(at));
    }
    drop(id) {
        return Sync.here.visits.drop(id);
    }
    // From the field into the list and back.
    keys(event) {
        const rows = [...this.list.querySelectorAll(".our-entry")], at = rows.indexOf(event.target), isField = event.target === this.first;
        const to = { ArrowDown: at + 1, ArrowUp: at - 1 }[event.key];
        if (at < 0 && !(isField && event.key === "ArrowDown"))
            return;
        if (to !== undefined)
            (to < 0 ? this.first : rows[to] ?? event.target).focus();
        else if (event.key === "Enter")
            event.target.click();
        else if (event.key === "Delete" || event.key === "Backspace") {
            (rows[at + 1] ?? rows[at - 1] ?? this.first).focus();
            this.drop(event.target.dataset.id);
        } else
            return;
        event.preventDefault();
    }
}
