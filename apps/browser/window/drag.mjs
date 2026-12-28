// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// drag.mjs: a page in the hand
// =============================================================================
// Somebody takes a page in the column and pulls it up or down. The others make room, and
// it goes where they let go: to another place among them, onto another project, or up to
// the favorites. Escape puts it back.
// =============================================================================
const FAR = 6, EDGE = 34, STEP = 7;

export class Drag {
    constructor(frame, side) {
        Object.assign(this, { frame, side });
    }
    begin(event, row, tab) {
        if (event.button !== 0 || event.target.closest("button"))
            return;
        const { pointerId, clientY: from } = event, { window } = this.frame, hear = new window.AbortController();
        const on = (what, does) => window.addEventListener(what, does, { signal: hear.signal, capture: true });
        this.end = () => hear.abort();
        on("pointermove", ({ clientY }) => {
            if (!this.held && Math.abs(clientY - from) > FAR) {
                row.setPointerCapture(pointerId);
                this.take(row, tab, from);
            }
            if (this.held)
                this.pull(clientY);
        });
        on("pointerup", () => this.held ? this.drop() : this.end());
        on("pointercancel", () => this.held ? this.back() : this.end());
        on("keydown", event => {
            if (!this.held || event.key !== "Escape")
                return;
            event.preventDefault();
            event.stopPropagation();
            this.back();
        });
        // The click that comes at the end isn't meant for the page.
        on("click", event => this.held && event.stopPropagation());
    }
    // Where everything is, before anything moves. The list can be longer than its place.
    take(row, tab, from) {
        const { side: { element, scroll, pages, others }, frame: { shown } } = this, by = scroll.scrollTop;
        const box = one => {
            const { top, bottom } = one.getBoundingClientRect();
            return { one, top: top + by, middle: (top + bottom) / 2 + by, bottom: bottom + by };
        };
        const rows = [...pages.children].map(box), at = rows.findIndex(({ one }) => one === row);
        this.held = { row, tab, at, rows, to: at, from: from + by, tabs: shown.pages.map(page => page.tab), others: [...others.children].map(box), pitch: rows.length > 1 ? rows[1].top - rows[0].top : 0 };
        element.classList.add("our-dragging");
        row.classList.add("our-held");
    }
    pull(y) {
        const { held, side: { scroll, tiles } } = this, { rows, at } = held, room = scroll.getBoundingClientRect(), now = y + scroll.scrollTop, middle = rows[at].middle + now - held.from;
        this.y = y;
        held.row.style.transform = `translateY(${now - held.from}px)`;
        this.aim(y < room.top && !tiles.hidden ? tiles : held.others.find(({ top, bottom }) => now >= top && now < bottom)?.one);
        held.to = held.target ? at : rows.filter((row, place) => place !== at && row.middle < middle).length;
        rows.forEach(({ one }, place) => {
            if (place !== at)
                one.style.transform = place > at && place <= held.to ? `translateY(${-held.pitch}px)` : place < at && place >= held.to ? `translateY(${held.pitch}px)` : "";
        });
        this.drift(room);
    }
    aim(target) {
        this.held.target?.classList.remove("our-target");
        target?.classList.add("our-target");
        this.held.target = target;
    }
    // At its edge a long list moves along.
    drift({ top, bottom }) {
        const { frame: { window }, side: { scroll } } = this, step = this.y < top + EDGE ? -STEP : this.y > bottom - EDGE ? STEP : 0;
        window.cancelAnimationFrame(this.next);
        if (step === 0)
            return;
        this.next = window.requestAnimationFrame(() => {
            const before = scroll.scrollTop;
            scroll.scrollTop += step;
            if (scroll.scrollTop !== before)
                this.pull(this.y);
        });
    }
    // Everything as it was. The click comes a moment later, so until then it is still in the hand.
    back() {
        const { held, frame: { window }, side: { element } } = this;
        window.cancelAnimationFrame(this.next);
        this.aim(null);
        element.classList.remove("our-dragging");
        held.row.classList.remove("our-held");
        held.rows.forEach(({ one }) => { one.style.transform = ""; });
        window.setTimeout(() => {
            this.held = null;
            this.end();
        });
    }
    drop() {
        const { held: { tab, tabs, at, to, target }, frame: { shown }, side } = this;
        this.back();
        if (target === side.tiles)
            shown.keep(tab);
        else if (target)
            shown.give(tab, target.dataset.group);
        else if (to !== at)
            shown.move(tab, tabs.toSpliced(at, 1)[to]);
        side.draw();
    }
}
