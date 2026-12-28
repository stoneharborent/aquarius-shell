// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pieces.mjs: what everything in our window is made of
// =============================================================================
import { GLYPHS } from "./glyphs.mjs";

const HTML = "http://www.w3.org/1999/xhtml", SVG = "http://www.w3.org/2000/svg";
// For a site without a picture: the first letter of its name, always in the same color.
const TONES = ["#B4532A", "#2F6C85", "#A8323C", "#1C8C80", "#7A4B8C", "#4A7A4E", "#5C6B75", "#8A6A2A"];
const toneOf = text => TONES[[...text].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) >>> 0, 7) % TONES.length];

export function put(one, how) {
    for (const [name, value] of Object.entries(how)) {
        if (typeof value === "function")
            one.addEventListener(name, value);
        else if (value === null || value === undefined || value === false)
            one.removeAttribute(name);
        else
            one.setAttribute(name, value === true ? "" : value);
    }
    return one;
}

export class Pieces {
    constructor(document) {
        this.document = document;
        this.filled = new WeakMap();        // what fill() put into a place
    }
    // make("button.our-tool", { title: "Share", click: … }, …) is a button of this class.
    make(what, how = {}, ...inside) {
        const [name, ...classes] = what.split("."), one = this.document.createElementNS(HTML, name);
        one.className = classes.join(" ");
        one.append(...inside.filter(piece => piece));
        return put(one, how);
    }
    button(what, label, does, ...inside) {
        return this.name(this.make(`button.${what}`, { tabindex: -1, click: does }, ...inside), label);
    }
    // One with words on it. The main one is what most people want.
    push(label, does, isMain = false) {
        return this.make(`button.our-push${isMain ? ".our-main" : ""}`, { click: does }, label);
    }
    // On or off.
    toggle(label, does) {
        return this.make("button.our-switch", { role: "switch", "aria-label": label, click: does }, this.make("i.our-knob"));
    }
    // Where somebody types, and what belongs there.
    field(glyph, hint, does) {
        const input = this.make("input.our-input", { type: "text", placeholder: hint, "aria-label": hint, spellcheck: "false", input: () => does(input.value) });
        return this.make("label.our-field", {}, this.glyph(glyph, 17), input);
    }
    // What it is or does, also for somebody who can't see its picture.
    name(one, label, of) {
        return this.tell(put(one, { title: label || null }), label, of);
    }
    // For who hears one button at a time, and for a helper that presses them: what it is for, when there are
    // several of the same kind.
    tell(one, label, of) {
        return put(one, { "aria-label": label && of ? `${label}: ${of}` : label || null });
    }
    // Only when it is different: a text that is written again starts everything over that is built on it.
    write(one, text) {
        if (one.textContent !== text)
            one.textContent = text;
    }
    glyph(name, size = 18) {
        const drawing = this.document.createElementNS(SVG, "svg"), line = this.document.createElementNS(SVG, "path");
        put(drawing, { class: "our-glyph", viewBox: "0 0 24 24", width: size, height: size, "aria-hidden": "true" }).append(put(line, { d: GLYPHS[name] }));
        return drawing;
    }
    // One of Firefox's own menus, with rows of ours: { text, hint, more, on, off, does }, or null for a
    // line. A row that isn't there is undefined.
    menu(rows) {
        const { document } = this, popup = document.createXULElement("menupopup"), there = rows.filter(row => row !== undefined);
        popup.className = "our-menu";
        for (const [at, row] of there.entries()) {
            if (!row) {
                if (at > 0 && at < there.length - 1 && there[at - 1])
                    popup.append(document.createXULElement("menuseparator"));
                continue;
            }
            const one = document.createXULElement(row.more ? "menu" : "menuitem");
            put(one, { label: row.text, acceltext: row.hint, disabled: row.off ? "true" : null, type: row.on === undefined ? null : "checkbox", checked: row.on ? "true" : null });
            if (row.more)
                one.append(this.menu(row.more));
            else
                one.addEventListener("command", event => {
                    event.stopPropagation();
                    row.does(event);
                });
            popup.append(one);
        }
        return popup;
    }
    // The picture of a site in `place`, or its letter. What stands there stays until the new one can be
    // seen: a page gets another picture when it wakes up, and all of them do when it gets dark. Without
    // an address nobody knows yet whether there is a picture.
    show(place, address, host, name) {
        const text = host || name || "?", key = `${address} ${text}`;
        if (address === undefined || place.dataset.picture === key)
            return;
        place.dataset.picture = key;
        const set = one => place.dataset.picture === key && place.replaceChildren(one);
        const letter = () => set(this.make("b.our-letter", { "aria-hidden": "true", style: `--tone: ${toneOf(text)}` }, [...text][0].toUpperCase()));
        if (address) {
            const picture = this.make("img.our-picture", { src: address, alt: "", draggable: "false" });
            picture.decode().then(() => set(picture), letter);
        } else
            letter();
    }
    // Brings what is in `place` in line with `items`. Who stays is the same element as before, so that
    // the mouse, the keys and whatever is moving don't lose it.
    fill(place, items, { id, make, show }) {
        const before = this.filled.get(place) ?? new Map(), now = new Map(items.map(item => [id(item), before.get(id(item)) ?? make(item)]));
        before.forEach((one, key) => now.has(key) || one.remove());
        let next = place.firstChild;
        for (const [at, one] of [...now.values()].entries()) {
            if (one === next)
                next = next.nextSibling;
            else
                place.insertBefore(one, next);
            show(one, items[at]);
        }
        this.filled.set(place, now);
    }
}
