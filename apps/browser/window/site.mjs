// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// site.mjs: what opens at the lock
// =============================================================================
// Whose page it is, whether others can read along, and what this one site may do.
// =============================================================================
import { MAY, Site } from "../site.mjs";
import { isOn } from "../settings.mjs";

const WIDE = 372;                       // as in firefox.css
const ANSWERS = { ask: "Ask", allow: "Allow", block: "Never" };
const lineOf = ({ kind, isSafe, isBroken }) => kind === "file" ? "A file on this computer" : isBroken ? "It couldn't show that it really is this site" : isSafe ? "Only you and this site can read what you send" : "Not secure. Others can read and change what you send";

export function openSite(frame, under) {
    const { window, document, pieces, shown } = frame, { address } = shown, site = new Site(window), { host = "", picture = "" } = shown.pages.find(({ inFront }) => inFront) ?? {}, name = host || address.name;
    const popup = document.createXULElement("panel"), shows = [];
    const change = async work => {
        await work();
        shows.forEach(show => show());
    };
    const row = (text, ...inside) => pieces.make("div.our-rule", {}, pieces.make("span.our-words", {}, text), ...inside);

    const face = pieces.make("span.our-place");
    pieces.show(face, picture, host, address.name);
    const parts = [pieces.make("div.our-whose", {}, face, pieces.make("div.our-two", {}, pieces.make("b.our-what", {}, name), pieces.make(`span.our-about${address.isSafe ? "" : ".our-unsafe"}`, {}, lineOf(address))))];
    if (address.kind === "web" && !address.isBroken) {
        if (site.canBlock && isOn("blocksTrackers")) {
            const blocks = pieces.toggle("Keep trackers out here", () => change(() => site.block(!site.blocks)));
            shows.push(() => blocks.setAttribute("aria-checked", site.blocks));
            parts.push(row("Keep trackers out here", blocks));
        }
        const size = pieces.make("span.our-size"), smaller = pieces.button("our-tool", "Smaller", () => change(() => site.smaller()), pieces.glyph("minus", 16)), larger = pieces.button("our-tool", "Larger", () => change(() => site.larger()), pieces.glyph("plus", 16));
        shows.push(() => pieces.write(size, `${Math.round(site.zoom * 100)} %`));
        parts.push(row("Size", pieces.make("div.our-sizes", {}, smaller, size, larger)), pieces.make("hr.our-rest"));
        for (const [one, label] of Object.entries(MAY)) {
            const answers = Object.entries(ANSWERS).map(([how, text]) => pieces.tell(pieces.make("button.our-part", { role: "radio", "data-how": how, click: () => change(() => site.let(one, how)) }, text), text, label));
            shows.push(() => answers.forEach(answer => answer.setAttribute("aria-checked", answer.dataset.how === site.may(one))));
            parts.push(row(label, pieces.make("div.our-parts", { role: "radiogroup", "aria-label": label }, ...answers)));
        }
        if (site.may("popup") === "allow") {
            const opens = pieces.toggle("It may open other windows", () => change(() => site.let("popup", site.may("popup") === "allow" ? "ask" : "allow")));
            shows.push(() => opens.setAttribute("aria-checked", site.may("popup") === "allow"));
            parts.push(row("It may open other windows", opens));
        }
        const usual = pieces.push("Like every other site", () => change(() => site.reset()));
        shows.push(() => { usual.disabled = site.isUsual; });
        // In private nothing outlives the last window anyway.
        if (shown.isPrivate)
            parts.push(pieces.make("p.our-about", {}, "All of this is forgotten when you close your last private window."));
        parts.push(pieces.make("div.our-answers", {}, shown.isPrivate ? null : pieces.push("Clear what it stored…", async () => {
            popup.hidePopup();
            const yes = await frame.ask({ glyph: "web", title: `Clear what ${name} stored here?`, about: "If you are signed in there, you have to sign in again. The page loads once more.", no: "Keep it", yes: "Clear" });
            if (yes)
                await site.clear();
        }), usual));
    }
    shows.forEach(show => show());

    popup.className = "our-panel";
    popup.append(pieces.make("div.our-sheet", {}, ...parts));
    popup.addEventListener("popuphidden", ({ target }) => target === popup && popup.remove());
    document.getElementById("mainPopupSet").append(popup);
    // In the middle under the address.
    const line = under.closest(".our-address").getBoundingClientRect();
    frame.hang(popup, under, { position: "after_start", x: line.left + (line.width - WIDE) / 2 - under.getBoundingClientRect().left, y: 9 });
}
