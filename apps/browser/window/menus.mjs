// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// menus.mjs: what stands in the menus of the window, and in the one on a page
// =============================================================================
// On the keyboard of a Mac, Cmd does what Ctrl does elsewhere. The system sees to that.
// =============================================================================
const LINE = null, FEW = 8;
// Firefox's menu on a page has these too. They are somewhere else here, or nowhere. What the others
// are called is in ../name/browser/browserContext.ftl.
const GONE = new Set([
    "context-bookmarklink", "context-stripOnShareLink", "context-copy-clean-link-to-highlight", "context-openlinkinusercontext-menu", "context-openlinkinsplitview", "context-openlinksmartwindow",
    "context-previewlink", "context-visual-search", "context-create-aitab", "context-ask-chat", "context-turn-on-highlight-menu", "context-add-engine", "context-sendimage", "context-sendvideo", "context-sendaudio",
    "context-setDesktopBackground", "context-viewimageinfo", "context-viewimagedesc", "context-take-screenshot", "context-sendlinktodevice", "context-sendpagetodevice", "context-media-eme-learnmore", "frame",
    "context-viewpartialsource-selection", "context-inspect-a11y",
]);

// What Firefox does itself, by the name of its command.
const run = ({ document }, id) => () => document.getElementById(id).doCommand();

// Firefox has put its menu together, and now some of it goes.
export function tidy({ target: menu }) {
    if (menu.id !== "contentAreaContextMenu")
        return;
    [...menu.children].filter(({ id }) => GONE.has(id)).forEach(one => one.hidden = true);
    menu.showHideSeparators?.();
}

// Under the name of the project.
export function nameRows(frame) {
    const { window, shown, layers: { front } } = frame, page = shown.isStart || Boolean(front);
    return [
        { text: "New page", hint: "Cmd T", does: () => frame.fresh() },
        { text: "New window", hint: "Cmd N", does: run(frame, "cmd_newNavigator") },
        { text: "New private window", hint: "Shift Cmd N", does: run(frame, "Tools:PrivateBrowsing") },
        LINE,
        { text: "Open the last closed page again", hint: "Shift Cmd T", off: shown.closed.length === 0, does: () => shown.reopen() },
        LINE,
        { text: "Find on this page", hint: "Cmd F", off: page, does: run(frame, "cmd_find") },
        {
            text: "Size", off: page, more: [
                { text: "Larger", hint: "Cmd +", does: run(frame, "cmd_fullZoomEnlarge") },
                { text: "Smaller", hint: "Cmd -", does: run(frame, "cmd_fullZoomReduce") },
                { text: "Actual size", hint: "Cmd 0", off: window.ZoomManager.zoom === 1, does: run(frame, "cmd_fullZoomReset") },
            ],
        },
        { text: "Print…", hint: "Cmd P", off: page, does: run(frame, "cmd_print") },
        { text: "Save this page…", hint: "Cmd S", off: page, does: run(frame, "Browser:SavePage") },
        LINE,
        { text: "History", hint: "Cmd H", does: () => frame.open("history") },
        { text: "Downloads", hint: "Shift Cmd Y", does: () => frame.open("downloads") },
        { text: "Settings", hint: "Cmd ,", does: () => frame.open("settings") },
    ];
}

// What can be done with the page in front.
export function shareRows(frame) {
    const { shown } = frame, isWeb = shown.address.kind === "web" && !shown.isStart;
    return [
        { text: shown.favorite ? "Take it off your favorites" : "Add to favorites", hint: "Cmd D", off: !isWeb, does: () => frame.star() },
        { text: "Copy the address", off: !isWeb, does: () => frame.copy() },
        { text: "Send it by e-mail", off: !isWeb, does: run(frame, "Browser:SendLink") },
        LINE,
        { text: "Print…", hint: "Cmd P", off: shown.isStart, does: run(frame, "cmd_print") },
    ];
}

// On the plus, with the other button of the mouse.
export function closedRows(frame) {
    const { shown } = frame, { closed } = shown;
    return [
        { text: "New page", hint: "Cmd T", does: () => frame.fresh() },
        LINE,
        ...closed.slice(0, FEW).map(one => ({ text: one.title || one.host, does: () => shown.reopen(one) })),
        closed.length === 0 ? { text: shown.isPrivate ? "Private pages aren't remembered" : "Nothing was closed here", off: true, does: () => {} } : undefined,
    ];
}

// On a page in the column.
export function pageRows(frame, { tab, sound, sleeps }) {
    const { window: { gBrowser }, shown } = frame, all = shown.pages.map(page => page.tab), others = all.filter(one => one !== tab), after = all.slice(all.indexOf(tab) + 1);
    return [
        { text: "Load it again", off: sleeps, does: () => gBrowser.reloadTab(tab) },
        { text: "Open it a second time", does: () => gBrowser.duplicateTab(tab) },
        sound || tab.hasAttribute("muted") ? { text: sound === "off" ? "Turn its sound on" : "Turn its sound off", does: () => tab.toggleMuteAudio() } : undefined,
        shown.others.length > 0 ? { text: "Move to", more: shown.others.map(({ id, name }) => ({ text: name, does: () => shown.give(tab, id) })) } : undefined,
        LINE,
        { text: "Close", hint: "Cmd W", does: () => gBrowser.removeTab(tab) },
        { text: "Close the others", off: others.length === 0, does: () => gBrowser.removeTabs(others) },
        { text: "Close all under it", off: after.length === 0, does: () => gBrowser.removeTabs(after) },
    ];
}

// On a favorite.
export function favoriteRows({ shown }, favorite) {
    return [
        { text: "Open it in a new page", does: () => shown.go(favorite.url, "tab") },
        LINE,
        { text: "Take it off your favorites", does: () => shown.unstar(favorite) },
    ];
}
