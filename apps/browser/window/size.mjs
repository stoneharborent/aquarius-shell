// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// size.mjs: a window comes back as large as somebody left it
// =============================================================================
// Firefox sees to that, with one mistake. It counts the rim around a window to its size: the
// shadow, and where the mouse takes hold of it, 10 points on every side. A window that fills
// the screen has no rim. The first window of a start often begins like that, because it takes
// after the one that was changed last. If it then gets its own size, the rim comes on top. So
// a smaller window would grow by 20 points with every start, for as long as the browser fills
// the screen in another project.
//
// So we note how large each window is without its rim, and in that moment it gets this size.
// A note also makes Firefox save. A new size alone doesn't, so it could be forgotten when the
// computer is switched off.
// =============================================================================
import { SIZE } from "../last.mjs";

const QUIET = 1000;

export function keepSize(window) {
    const { SessionStore, resizeTo } = window, read = () => SessionStore.getCustomWindowValue(window, SIZE);
    let clock = 0;
    const note = () => {
        const isFree = window.windowState === window.STATE_NORMAL;
        SessionStore.setCustomWindowValue(window, SIZE, isFree ? `${window.innerWidth} ${window.innerHeight}` : read());
    };
    const wait = () => {
        window.clearTimeout(clock);
        clock = window.setTimeout(note, QUIET);
    };
    // Between these two Firefox gives a window its size back. On a smaller screen than the last time
    // it asks for less than the note says.
    window.addEventListener("SSWindowRestoring", () => {
        window.clearTimeout(clock);
        window.resizeTo = (...size) => {
            const noted = read().split(" ").map(Number), hasRim = window.outerWidth > window.innerWidth;
            resizeTo.apply(window, hasRim || noted.length < size.length ? size : size.map((one, at) => Math.min(one, noted[at])));
        };
    });
    window.addEventListener("SSWindowRestored", () => {
        window.resizeTo = resizeTo;
        wait();
    });
    window.delayedStartupPromise.then(() => {
        window.addEventListener("resize", wait);
        window.addEventListener("sizemodechange", wait);
        wait();
    });
}
