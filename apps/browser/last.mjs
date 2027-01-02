// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// last.mjs: the windows of the last time, before anybody sees them
// =============================================================================
// Firefox opens every window that was there, and only then Pages.begin can send those of the
// other projects away. Somebody would see them come and go. So the pages are put together
// earlier, in what Firefox has written down and is about to read. One window comes, the right
// one, and it has its own size from the first picture on.
//
//   - No page gets lost, and each keeps all it had: the way back, and what was typed in it.
//   - If there is something in it that we don't know, nothing is changed. Pages.begin still looks
//     after everything when the windows are there, so then it is as it would be without this.
//
// Nothing in here knows Firefox; it also runs in tests/browser-tests.mjs.
// =============================================================================
import { DEFAULT_GROUP } from "./records.mjs";

// What Firefox notes for us: with a page, with a window, and once for all of them.
export const ID = "miracle-id", GROUP = "miracle-group", SEEN = "miracle-seen", SHOWN = "miracle-shown", TITLE = "miracle-title";
export const SIZE = "miracle-size";
export const PROJECTS = "miracle-projects";

const BLANK = ["", "about:blank", "about:home", "about:newtab"];
const NEW_PAGE = { entries: [{ url: "about:newtab", triggeringPrincipal_base64: '{"3":{}}' }] };

const noteOf = ({ extData }, name) => extData?.[name] ?? "";
const addressOf = ({ entries = [], index }) => entries[(index || entries.length) - 1]?.url ?? "";
const isEmpty = page => !noteOf(page, ID) && !page.userTypedValue && BLANK.includes(addressOf(page));
const lastSeen = pages => pages.toSorted((one, other) => noteOf(one, SEEN) < noteOf(other, SEEN) ? 1 : -1)[0];
// An add-on can pin a page, or make groups and pairs of its own. They belong to their window.
const isPlain = ({ tabs, groups = [], splitViews = [], _maybeDontRestoreTabs: isClosed }) => !isClosed && groups.length + splitViews.length === 0 && !tabs.some(({ pinned }) => pinned);

// Puts the pages of all projects into the windows of the one that is open now. Those of the others
// sleep there, as they also do when a window is closed (Pages.leave). Says whether it changed anything.
export function gather(state, project) {
    const all = state.windows.filter(({ isPopup }) => !isPopup), known = state.global?.[PROJECTS];
    if (!known || all.length === 0 || !all.every(isPlain))
        return false;
    // It has no group yet if nobody has opened the browser in it.
    const group = JSON.parse(known)[project] ?? "", right = all.filter(window => (noteOf(window, GROUP) || DEFAULT_GROUP) === group);
    if (right.length === all.length)
        return false;
    const pages = all.filter(window => !right.includes(window)).flatMap(({ tabs }) => tabs).filter(page => !isEmpty(page))
        .map(page => ({ ...page, hidden: ![group, ""].includes(noteOf(page, GROUP)) }));
    const last = state.windows[state.selectedWindow - 1];
    if (right.length > 0) {
        right[0].tabs.push(...pages);
    } else {
        // One of the others becomes the window of this project. It shows what slept there, or an empty page.
        const mine = pages.filter(page => !page.hidden), front = lastSeen(mine) ?? NEW_PAGE;
        if (front === NEW_PAGE)
            pages.push(NEW_PAGE);
        const window = all.includes(last) ? last : all[0];
        right.push(Object.assign(window, { tabs: pages, selected: pages.indexOf(front) + 1, extData: { ...window.extData, [GROUP]: group } }));
    }
    state.windows = [...right, ...state.windows.filter(({ isPopup }) => isPopup)];
    state.selectedWindow = state.windows.indexOf(last) + 1;
    return true;
}

// How large the first window is, for the place where Firefox looks before it draws it. In there is
// only one size, that of the window that was changed last. Next to each window it writes one down as
// well, but with the rim, unless that window fills the screen. So the others have a note of ours
// (window/size.mjs).
export function sizeOf({ sizemode, width, height, extData }) {
    const size = sizemode === "maximized" ? [width, height] : (extData?.[SIZE] ?? "").split(" ").map(Number);
    return ["maximized", "normal"].includes(sizemode) && size[0] > 0 && size[1] > 0 ? { width: size[0], height: size[1], sizemode } : {};
}
