// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/settings-plan.js, actually run: finding a setting, and the three sizes
// =============================================================================
// The sizes matter most. A wrong one can leave somebody with a screen that can't
// be read, or, on some Macs, with a computer that freezes.
// Run it with:  node tests/settings-plan-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = name => readFileSync(fileURLToPath(new URL(`../miracle/${name}`, import.meta.url)), "utf8");
const plan = new Function(`${read("settings-plan.js").replace(/^\.pragma library$/m, "")};
    return { PAGES, KEYS, find, sizes, sizeNow, arranged, big };`)();

let failed = 0;
function same(what, got, wanted) {
    if (JSON.stringify(got) === JSON.stringify(wanted))
        return;
    failed++;
    console.log(`       ${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
}

// --- finding ---------------------------------------------------------------------
const names = { color: "Color and look", screen: "Screen", sound: "Sound", networks: "Networks", bluetooth: "Bluetooth", notices: "Notifications",
    projects: "Projects and apps", keys: "Keyboard and trackpad", easier: "Easier to use", you: "You", drive: "Miracle Drive", battery: "Battery", computer: "This computer" };
const find = typed => plan.find(typed, names).map(page => page && page.id);
same("nothing typed shows everything", find("  "), plan.PAGES.map(page => page && page.id));
same("every page has a name", plan.PAGES.filter(page => page && !names[page.id]), []);
for (const [typed, first] of [["scr", "screen"], ["wifi", "networks"], ["Wi-Fi", "networks"], ["dark", "color"], ["bigger", "screen"], ["bigger text", "easier"], ["password", "networks"], ["volume", "sound"],
    ["update", "computer"], ["scroll", "keys"], ["NIGHT light", "color"], ["pointer", "keys"], ["key", "keys"], ["wallpaper", "color"], ["disturb", "notices"], ["keyboard", "keys"], ["accessibility", "easier"]])
    same(`"${typed}"`, find(typed)[0], first);
same("a password can be in two places", find("password"), ["networks", "you"]);
same("nonsense finds nothing", find("xyzzy"), []);
same("a name in another language", plan.find("ecran", { screen: "Écran" }).map(page => page.id), ["screen"]);

// --- sizes -----------------------------------------------------------------------
const mode = (width, height, scales, more) => ({ id: `${width}x${height}@60`, width, height, rate: 60, best: 2, scales, own: false, ...more });
const neo = [mode(2408, 1506, [1, 2], { own: true }), mode(3212, 2008, [1, 2]), mode(1928, 1204, [1, 2]), mode(2768, 1732, [1, 2]), mode(1920, 1080, [1, 1.25, 1.5, 2])];
// What a real one offers (December 27). It can't show the largest.
const real = [[4816, 3012, [1, 2, 4]], [4012, 2508, [1, 2, 4]], [3612, 2260, [1, 2, 4]], [3212, 2008, [1, 2]], [2768, 1732, [1, 2]], [2408, 1506, [1, 2], { own: true }], [1928, 1204, [1, 2]]].map(one => mode(...one));
const wide = three => Object.fromEntries(Object.entries(three).map(([name, one]) => [name, one && [one.mode, one.scale]]));
same("the MacBook Neo has all three", wide(plan.sizes(neo, true)), { smaller: ["3212x2008@60", 2], normal: ["2408x1506@60", 2], bigger: ["1928x1204@60", 2] });
same("and so does a real one", wide(plan.sizes(real, true)), wide(plan.sizes(neo, true)));
same("the usual size is always the screen's own dots", plan.sizes([mode(3000, 1876, [2.5]), ...neo], true).normal.mode, "2408x1506@60");
same("another Mac keeps its own dots", wide(plan.sizes(neo, false)), { smaller: null, normal: ["2408x1506@60", 2], bigger: null });
const monitor = [mode(3840, 2160, [1, 1.25, 1.5, 1.6666, 2, 2.5, 3], { own: true, best: 2 }), mode(3840, 2160, [1, 2], { id: "slow", rate: 30 }), mode(1920, 1080, [1])];
same("a monitor has what the engine offers", wide(plan.sizes(monitor, false)), { smaller: ["3840x2160@60", 1.5], normal: ["3840x2160@60", 2], bigger: ["3840x2160@60", 2.5] });
same("a screen we know nothing about", plan.sizes([mode(800, 600, [1])], true), {});
const three = plan.sizes(neo, true);
same("which one it is", [1204, 1606, 964, 2408].map(width => plan.sizeNow(three, width)), ["normal", "smaller", "bigger", ""]);
for (const list of [neo, real, monitor])
    for (const more of [true, false])
        for (const [name, one] of Object.entries(plan.sizes(list, more)))
            if (one && (one.wide < 900 || !list.find(each => each.id === one.mode).scales.includes(one.scale)))
                same(`${name} is one that exists and has room`, one, "something else");

// --- the other screens move along ----------------------------------------------------
const screens = [
    { x: 0, y: 0, scale: 2, turn: 0, first: true, parts: [["eDP-1", "a"]], width: 1204, height: 753 },
    { x: 1204, y: 0, scale: 1, turn: 0, first: false, parts: [["DP-1", "b"]], width: 1920, height: 1080 },
    { x: -1920, y: 0, scale: 1, turn: 0, first: false, parts: [["DP-2", "c"]], width: 1920, height: 1080 }
];
const next = plan.arranged(screens, "eDP-1", "z", 2, 1606, 1004);
same("the ones to the right move", next.map(one => one.x), [0, 1606, -1920]);
same("only this one changes", next.map(one => one.parts[0][1]), ["z", "b", "c"]);
same("it stays the first", next.map(one => one.first), [true, false, false]);
same("a screen that isn't there", plan.arranged(screens, "HDMI-1", "z", 1, 1, 1), null);

// --- the rest ------------------------------------------------------------------------
same("sizes in words", [plan.big(256e9, "disk"), plan.big(8 * 1024 ** 3, "memory"), plan.big(1.5e12, "disk"), plan.big(900, "disk")], ["256 GB", "8 GB", "1.5 TB", "900 bytes"]);
same("every key says what kind it is", Object.values(plan.KEYS).filter(([place, key, kind]) => !/^org\.gnome\./.test(place) || !key || !"dibu".includes(kind)), []);
// A switch that wants a key nobody reads would do nothing at all.
for (const page of ["SetScreen", "SetSound", "SetNotices", "SetKeys", "SetEasier"])
    for (const [, name] of read(`${page}.qml`).matchAll(/Settings\.set(?:Soon)?\("(\w+)"/g))
        if (!(name in plan.KEYS) && name !== "mono")
            same(`${page} sets "${name}"`, "no such key", name);

if (failed)
    process.exit(1);
console.log("settings-plan.js: every page is found, and every size is one that exists");
