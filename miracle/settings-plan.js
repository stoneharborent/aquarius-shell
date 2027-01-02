// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// settings-plan.js: what there is to set, how to find it, and the three sizes
// =============================================================================
// Plain JavaScript, so tests/settings-plan-tests.mjs can run it. Settings.qml
// shows this, and keeper.js reads the parts about the engine.
// =============================================================================
.pragma library

// The list on the left. `null` is a line. `words` are what else people type when
// they look for something in there.
var PAGES = [
    { id: "color", glyph: "drop", words: "accent look theme light dark day night wallpaper background picture sun time scale teal" },
    { id: "screen", glyph: "screen", words: "display monitor size bigger smaller scale resolution brightness warm evening night light blue sleep turn off refresh rate hertz" },
    { id: "sound", glyph: "sound", words: "volume speaker headphones microphone input output mute loud audio" },
    { id: "networks", glyph: "wifi", words: "wifi wi-fi internet wireless ethernet cable password online" },
    { id: "bluetooth", glyph: "bluetooth", words: "headphones keyboard mouse controller pair wireless" },
    null,
    { id: "notices", glyph: "bell", words: "notifications messages quiet do not disturb focus apps" },
    { id: "projects", glyph: "projects", words: "apps default open links browser video pictures documents music project" },
    { id: "keys", glyph: "keyboard", words: "keyboard trackpad mouse pointer layout typing repeat scroll scrolling tap click speed touchpad" },
    { id: "easier", glyph: "help", words: "accessibility text bigger contrast movement motion animation pointer cursor read aloud screen reader mono ears sticky keys click hearing seeing hands" },
    null,
    { id: "you", glyph: "you", words: "account name password user picture language time zone clock region" },
    { id: "drive", glyph: "stack", words: "cloud sync files folders devices phone room disk space storage offline sign in out" },
    { id: "battery", glyph: "battery", words: "power charge percent energy fast save" },
    { id: "computer", glyph: "info", words: "about version update memory disk space storage model system" }
];

var APART = /[^a-z0-9\u0080-\uffff]+/;
function plain(text) {
    return String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// The pages that fit what was typed, the best first. `names` are the names on the
// screen, in whatever language: { id: name }.
function find(typed, names) {
    var words = plain(typed).split(APART).filter(function (word) { return word !== ""; });
    var pages = PAGES.filter(function (page) { return page !== null; });
    if (words.length === 0)
        return PAGES.slice();
    var worth = function (page) {
        var name = plain(names[page.id] || ""), all = (name + " " + page.words).split(APART);
        if (!words.every(function (word) { return all.some(function (one) { return one.indexOf(word) === 0; }); }))
            return 0;
        return name.indexOf(words[0]) === 0 ? 2 : 1;
    };
    return [2, 1].reduce(function (out, step) {
        return out.concat(pages.filter(function (page) { return worth(page) === step; }));
    }, []);
}

// What is kept by the engine and the apps: [where, name, kind]. Our own things
// are in desktop.json instead.
var PLACE = "org.gnome.desktop.";
var KEYS = {
    text: [PLACE + "interface", "text-scaling-factor", "d"],
    pointer: [PLACE + "interface", "cursor-size", "i"],
    moves: [PLACE + "interface", "enable-animations", "b"],
    strong: [PLACE + "a11y.interface", "high-contrast", "b"],
    aloud: [PLACE + "a11y.applications", "screen-reader-enabled", "b"],
    flash: [PLACE + "wm.preferences", "visual-bell", "b"],
    sticky: [PLACE + "a11y.keyboard", "stickykeys-enable", "b"],
    dwell: [PLACE + "a11y.mouse", "dwell-click-enabled", "b"],
    wait: [PLACE + "peripherals.keyboard", "delay", "u"],
    every: [PLACE + "peripherals.keyboard", "repeat-interval", "u"],
    paper: [PLACE + "peripherals.touchpad", "natural-scroll", "b"],
    tap: [PLACE + "peripherals.touchpad", "tap-to-click", "b"],
    fast: [PLACE + "peripherals.touchpad", "speed", "d"],
    mouse: [PLACE + "peripherals.mouse", "speed", "d"],
    off: [PLACE + "session", "idle-delay", "u"],
    lock: [PLACE + "screensaver", "lock-enabled", "b"],
    chimes: [PLACE + "sound", "event-sounds", "b"],
    night: ["org.gnome.settings-daemon.plugins.color", "night-light-enabled", "b"]
};

// --- the size of everything ------------------------------------------------------
// What the engine offers for a screen: [{ id, width, height, rate, best, scale,
// scales, own }], where `best` is the scale it would take itself and `own` says that
// it is the screen's real number of dots. Smaller, normal and bigger are the three
// that come closest to a third more room, the usual and a fifth less.
//
// `more`: this screen may also use other numbers of dots, which the hardware then
// fits to the screen. On some Macs that freezes, so only where it is known to work.
// The kernel offers up to twice the screen's own dots, but the MacBook Neo's screen
// chip refuses every picture of 4816 by 3012, and the desktop stands still until the
// engine goes back. A third more is what has been seen to work.
function sizes(modes, more) {
    var own = modes.filter(function (mode) { return mode.own; })[0];
    if (!own)
        return {};
    var all = modes.filter(function (mode) {
        // The same shape, or everything would be stretched.
        var same = Math.abs(mode.width / mode.height - own.width / own.height) < 0.01;
        return same && Math.abs(mode.rate - own.rate) < 1 && (mode.own || more && mode.width > own.width * 0.6 && mode.width < own.width * 1.4);
    }).reduce(function (out, mode) {
        return out.concat(mode.scales.map(function (scale) { return { mode: mode.id, scale: scale, wide: mode.width / scale, own: mode.own }; }));
    }, []).filter(function (one) { return one.wide >= 900; });
    var usual = own.width / own.best;
    var pick = function (wish, least, most) {
        return all.filter(function (one) { return one.wide >= usual * least && one.wide <= usual * most; })
            // Two that are as good: the screen's own dots, which nothing has to fit.
            // Then the one with more dots, which is sharper.
            .sort(function (a, b) { return Math.abs(a.wide - usual * wish) - Math.abs(b.wide - usual * wish) || b.own - a.own || b.scale - a.scale; })[0] || null;
    };
    return { smaller: pick(1.33, 1.12, 1.7), normal: pick(1, 0.98, 1.02), bigger: pick(0.8, 0.6, 0.92) };
}
// Which of the three it is now: "" if it is something else.
function sizeNow(three, wide) {
    return ["normal", "smaller", "bigger"].filter(function (name) {
        return three[name] && Math.abs(three[name].wide - wide) < wide * 0.02;
    })[0] || "";
}

// The whole arrangement of screens again, with one of them changed. Screens that
// stand to the right of it or below move along. Each is { x, y, scale, turn, first,
// parts: [[name, mode]], width, height }, width and height being what it covers.
function arranged(screens, name, mode, scale, width, height) {
    var changed = screens.filter(function (one) { return one.parts.some(function (part) { return part[0] === name; }); })[0];
    if (!changed)
        return null;
    return screens.map(function (one) {
        if (one === changed)
            return { x: one.x, y: one.y, scale: scale, turn: one.turn, first: one.first, parts: one.parts.map(function (part) { return [part[0], mode]; }) };
        return {
            x: one.x >= changed.x + changed.width ? one.x + width - changed.width : one.x,
            y: one.y >= changed.y + changed.height ? one.y + height - changed.height : one.y,
            scale: one.scale, turn: one.turn, first: one.first, parts: one.parts
        };
    });
}

// 512110190592 becomes "512 GB".
function big(bytes, unit) {
    var step = unit === "memory" ? 1024 : 1000, names = ["bytes", "KB", "MB", "GB", "TB"], n = 0;
    for (; bytes >= step && n < names.length - 1; n++)
        bytes /= step;
    return (bytes < 10 && n > 0 ? Math.round(bytes * 10) / 10 : Math.round(bytes)) + " " + names[n];
}
