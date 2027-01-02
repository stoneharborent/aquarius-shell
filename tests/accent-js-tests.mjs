// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/accent.js, actually run: can every accent colour be seen?
// =============================================================================
// People can pick any colour at all, black and white included. Whatever they
// pick has to stand out on the bar, day and night, and keep looking like the
// colour they picked. Run it with:  node tests/accent-js-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "miracle/accent.js"), "utf8").replace(/^\.pragma library$/m, "");
const accent = vm.createContext({});
vm.runInContext(source, accent, { filename: "miracle/accent.js" });

let failed = 0;
function check(what, good, found) {
    if (!good) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}`);
    }
}

check("a colour is kept", accent.chosen("#ff8650") === "#ff8650");
for (const wrong of [undefined, null, 7, "", "teal", "#fff", "#12345g", "#19B5A5FF", ["#19B5A5"]])
    check(`${JSON.stringify(wrong)} becomes teal`, accent.chosen(wrong) === "#19B5A5", accent.chosen(wrong));

check("black on white", Math.abs(accent.contrast("#000000", "#FFFFFF") - 21) < .01);

// The grounds are read from Look.qml, so this fails if they are changed there.
const look = readFileSync(join(root, "miracle/Look.qml"), "utf8");
const [, light, dark] = look.match(/ground: root\.day \? "(#\w{6})" : "(#\w{6})"/) || [];
check("Look.qml names both grounds", light && dark, [light, dark]);

let tried = 0;
for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) {
    const hex = "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase();
    const lch = accent.toOklch(hex);
    check(`${hex} there and back`, accent.fromOklch(...lch) === hex, accent.fromOklch(...lch));
    for (const ground of [light, dark]) {
        const shade = accent.readable(hex, ground);
        tried++;
        check(`${hex} on ${ground} can be read`, accent.contrast(shade, ground) >= 4.5, shade);
        const now = accent.toOklch(shade);
        const turn = Math.abs(now[2] - lch[2]);
        check(`${hex} on ${ground} is still that colour`,
            now[1] < .03 || lch[1] < .03 || Math.min(turn, 2 * Math.PI - turn) < .12, shade);
    }
}
check("teal needs no help at night", accent.readable("#19B5A5", dark) === "#19B5A5", accent.readable("#19B5A5", dark));

for (const [hex, name] of [["#19B5A5", "teal"], ["#FF8650", "orange"], ["#0060FF", "blue"], ["#FF0000", "red"],
    ["#FFD400", "yellow"], ["#00C000", "green"], ["#A020F0", "purple"], ["#FF69B4", "pink"], ["#808080", "slate"], ["#000000", "slate"]])
    check(`${hex} for GNOME's apps`, accent.gnomeName(hex) === name, accent.gnomeName(hex));

// The colors to choose from. Each one has to be told apart from the others.
const offered = accent.swatches();
check("teal comes first", offered[0][1] === "#19B5A5", offered[0]);
check("all are colors", offered.every(([name, hex]) => name && accent.chosen(hex) === hex), offered);
for (const [i, [name, hex]] of offered.entries()) for (const [other, hex2] of offered.slice(i + 1)) {
    const turn = Math.abs(accent.hueOf(hex) - accent.hueOf(hex2));
    check(`${name} and ${other} are different`, Math.min(turn, 360 - turn) > 25, turn);
}
for (let hue = 0; hue < 360; hue += 15) {
    const turn = Math.abs(accent.hueOf(accent.ofHue(hue)) - hue);
    check(`the band at ${hue}`, Math.min(turn, 360 - turn) < 4, accent.hueOf(accent.ofHue(hue)));
}

console.log(failed ? `  ${failed} accent check(s) failed` : `  the accent stands out in all ${tried} cases tried`);
process.exit(failed ? 1 : 0);
