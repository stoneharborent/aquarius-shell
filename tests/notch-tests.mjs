// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/notch.js, actually run: where is the notch, and does everything stay clear of it?
// =============================================================================
// An icon under the notch can't be seen or clicked.
// Run it with:  node tests/notch-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "miracle/notch.js"), "utf8").replace(/^\.pragma library$/m, "");
const p = vm.createContext({});
vm.runInContext(source, p, { filename: "miracle/notch.js" });

let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}

const air = "panel_width 2560 panel_height 1664 pixel_ratio 2\nnotch_rows 64 cutout 1125 0 310 58 0 20 9 9\nscanout_offset_y 0\n";
const at = (text, width) => { const n = p.read(text, width); return n && [n.x, n.width, n.height]; };
check("a MacBook Air", at(air, 1280), [562.5, 155, 29]);
check("shown larger", at(air, 1024), [450, 124, 24]);
check("the strip beside it isn't used", at(air.replace("offset_y 0", "offset_y 64"), 1280), null);
check("a MacBook Neo has none", at("panel_width 2408 panel_height 1506 notch_rows 0 cutout 0 0 0 0 0 0 0 0 scanout_offset_y 0", 1204), null);
for (const text of ["", "nothing", "panel_width 2560", "cutout 1125 0 310 58", "panel_width 0 cutout 1125 0 310 58", null, undefined])
    check(`not a notch: ${JSON.stringify(text)}`, at(text, 1280), null);
check("no screen yet", at(air, 0), null);

const notch = p.read(air, 1280), wide = (...bar) => p.room(notch, ...bar, 14, 86);
check("the same on both sides", wide(300, 1000), 652);
check("the right side can be the full one", wide(300, 900), 492);
check("too little to be worth it", wide(480, 1000), 0);
check("something stands beyond it", wide(800, 1000), 0);

// However many icons there are and wherever they begin, none is under the notch,
// they stay in order, and a hand on an icon finds that icon.
let clear = true, order = true, found = true;
for (const width of [1024, 1204, 1280, 1440, 1710]) for (let first = 60; first < 420; first += 7) {
    const n = p.read(air, width), step = 43, skip = p.skip(n, first, step, 34, 10);
    let last = -100;
    for (let i = 0; i < 24; i++) {
        const x = p.placeOf(i, first, step, skip);
        clear = clear && (x + 34 <= n.x - 9.99 || x >= n.x + n.width + 9.99);
        order = order && x - last >= step;
        found = found && p.slotAt(x, 24, first, step, skip) === i;
        last = x;
    }
}
check("no icon is under the notch", clear, true);
check("they stay in order", order, true);
check("a hand on an icon finds it", found, true);
const none = p.skip(null, 200, 43, 34, 10);
check("without a notch nothing moves", [0, 1, 9].map(i => p.placeOf(i, 200, 43, none)), [200, 243, 587]);

console.log(failed ? `  ${failed} notch check(s) failed` : `  the notch is respected in all ${done} cases tried`);
process.exit(failed ? 1 : 0);
