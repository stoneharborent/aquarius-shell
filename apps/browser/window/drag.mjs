// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// drag.mjs: a page in the hand
// =============================================================================
// Somebody takes a page in the column and pulls it up or down. The others make room, and
// it goes where they let go: to another place among them, onto another project, or up to
// the favorites. Escape puts it back.
//
// Up there it stays what it was, an open page. It is only shown among the favorites as well,
// in the place it would have.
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
        let wasHeld = false;
        on("pointermove", ({ clientX, clientY }) => {
            if (!wasHeld && Math.abs(clientY - from) > FAR) {
                wasHeld = true;
                row.setPointerCapture(pointerId);
                this.take(row, tab, from);
            }
            if (this.held)
                this.pull(clientX, clientY);
        });
        // The click comes a moment after that.
        on("pointerup", () => {
            window.setTimeout(() => hear.abort());
            if (this.held)
                this.drop();
        });
        on("pointercancel", () => {
            hear.abort();
            if (this.held)
                this.back();
        });
        on("keydown", event => {
            if (!this.held || event.key !== "Escape")
                return;
            event.preventDefault();
            event.stopPropagation();
            this.back();
        });
        // It isn't meant for the page, also when it was put back before.
        on("click", event => wasHeld && event.stopPropagation());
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
        // Whoever pulls it knows what it is.
        row.removeAttribute("title");
    }
    pull(x, y) {
        const { held, side: { scroll, tiles } } = this, { row, rows, at } = held, room = scroll.getBoundingClientRect(), now = y + scroll.scrollTop, middle = rows[at].middle + now - held.from;
        const isUp = y < room.top && tiles.offsetHeight > 0;
        Object.assign(this, { x, y });
        row.classList.toggle("our-held", !isUp);
        row.style.transform = isUp ? "" : `translateY(${now - held.from}px)`;
        this.aim(isUp ? tiles : held.others.find(({ top, bottom }) => now >= top && now < bottom)?.one);
        if (isUp)
            (held.guest ??= new Guest(this.frame, tiles, held.tab)).sit(x);
        else {
            held.guest?.leave();
            held.guest = null;
        }
        held.to = held.target ? at : rows.filter((row, place) => place !== at && row.middle < middle).length;
        rows.forEach(({ one }, place) => {
            if (place !== at)
                one.style.transform = place > at && place <= held.to ? `translateY(${-held.pitch}px)` : place < at && place >= held.to ? `translateY(${held.pitch}px)` : "";
        });
        this.drift(isUp ? null : room);
    }
    aim(target) {
        this.held.target?.classList.remove("our-target");
        target?.classList.add("our-target");
        this.held.target = target;
    }
    // At its edge a long list moves along.
    drift(room) {
        const { frame: { window }, side: { scroll } } = this, step = !room ? 0 : this.y < room.top + EDGE ? -STEP : this.y > room.bottom - EDGE ? STEP : 0;
        window.cancelAnimationFrame(this.next);
        if (step === 0)
            return;
        this.next = window.requestAnimationFrame(() => {
            const before = scroll.scrollTop;
            scroll.scrollTop += step;
            if (scroll.scrollTop !== before)
                this.pull(this.x, this.y);
        });
    }
    // Everything as it was.
    back() {
        const { held, frame: { window }, side } = this;
        window.cancelAnimationFrame(this.next);
        this.aim(null);
        side.element.classList.remove("our-dragging");
        held.row.classList.remove("our-held");
        held.rows.forEach(({ one }) => { one.style.transform = ""; });
        held.guest?.leave();
        this.held = null;
        side.draw();
    }
    drop() {
        const { held, frame: { shown }, side } = this, { tab, tabs, at, to, target, guest } = held;
        if (guest) {
            held.guest = null;
            side.welcome(guest);
            shown.keep(tab, guest.next);
        } else if (target)
            shown.give(tab, target.dataset.group);
        else if (to !== at)
            shown.move(tab, tabs.toSpliced(at, 1)[to]);
        this.back();
    }
}

// A page among the favorites. If it is one of them already, it leaves its old place.
class Guest {
    constructor({ window, pieces, shown }, tiles, tab) {
        const { picture, host, title } = shown.pages.find(page => page.tab === tab), old = shown.favoriteOf(tab)?.id;
        this.tiles = tiles;
        this.gap = Number.parseFloat(window.getComputedStyle(tiles).columnGap);
        this.tile = pieces.make("div.our-tile.our-guest");
        pieces.show(this.tile, picture, host, title);
        this.old = [...tiles.children].find(({ dataset }) => dataset.favorite === old);
        if (this.old)
            this.old.hidden = true;
        this.others = [...tiles.children].filter(one => one !== this.old);
    }
    // At the mouse, and always where it can be seen: only the first line of them is.
    sit(x) {
        const { tiles, tile, others, gap } = this;
        if (!tile.isConnected)
            tiles.append(tile);
        const { left, width } = tiles.getBoundingClientRect(), step = tile.offsetWidth + gap, last = Math.min(others.length, Math.floor((width + gap) / step) - 1);
        const at = Math.max(0, Math.min(Math.floor((x - left) / step), last));
        if (at === this.at)
            return;
        this.at = at;
        this.next = others[at]?.dataset.favorite ?? null;
        tiles.insertBefore(tile, others[at] ?? null);
    }
    leave() {
        this.tile.remove();
        if (this.old)
            this.old.hidden = false;
    }
}
