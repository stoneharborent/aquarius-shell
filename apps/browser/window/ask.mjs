// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// ask.mjs: a question in the middle of the window
// =============================================================================
// Only for what can't be taken back. It looks like the questions of the desktop
// (miracle/Question.qml). Return is the answer on the right, Escape the one on the left.
// =============================================================================
export function ask({ window, document, pieces }, { glyph, title, about, no, yes }) {
    return new Promise(done => {
        const before = document.activeElement, answer = is => {
            dim.remove();
            before?.focus?.();
            done(is);
        };
        const left = pieces.push(no, () => answer(false)), right = pieces.push(yes, () => answer(true), true);
        const dim = pieces.make("div.our-dim", {
            keydown: event => {
                event.stopPropagation();
                if (event.key === "Escape")
                    answer(false);
                else if (event.key === "Tab" || event.key === "ArrowLeft" || event.key === "ArrowRight")
                    (document.activeElement === right ? left : right).focus();
                else
                    return;
                event.preventDefault();
            },
        }, pieces.make("div.our-question", { role: "alertdialog", "aria-modal": "true", "aria-label": title }, pieces.make("span.our-sign", {}, pieces.glyph(glyph, 30)),
            pieces.make("h2.our-big", {}, title), pieces.make("p.our-about", {}, about), pieces.make("div.our-answers", {}, left, right)));
        document.body.append(dim);
        window.requestAnimationFrame(() => right.focus());
    });
}
