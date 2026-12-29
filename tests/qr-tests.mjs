// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/qr.js, actually run: is it the code that every camera knows?
// =============================================================================
// Compared with what another program (qrcode 8.3.1 for Python) makes of the same words, square
// by square. The longest that fits into each size, because that uses all of its parts.
// Run it with:  node tests/qr-tests.mjs
// =============================================================================
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = name => readFileSync(fileURLToPath(new URL(`../miracle/${name}`, import.meta.url)), "utf8");
const qr = new Function(`${read("qr.js").replace(/^\.pragma library$/m, "")};
    return { code, picture };`)();

let failed = 0, done = 0;
function same(what, got, wanted) {
    done++;
    if (JSON.stringify(got) === JSON.stringify(wanted))
        return;
    failed++;
    console.log(`       ${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
}
const lines = rows => rows.map(row => row.join(""));
const sumOf = rows => [rows.length, createHash("sha256").update(lines(rows).join("\n")).digest("hex").slice(0, 16)];
const letters = many => Array.from({ length: many }, (_, n) => String.fromCharCode(33 + (n * 37 + many * 11) % 90)).join("");

same("a short word", lines(qr.code("MiracleOS")), [
    "111111100011001111111",
    "100000101100101000001",
    "101110101110001011101",
    "101110101110001011101",
    "101110100110101011101",
    "100000100111001000001",
    "111111101010101111111",
    "000000001000000000000",
    "100000101011011001110",
    "101010011111110010000",
    "010100100010111001110",
    "100010011011110101110",
    "001100100001101010000",
    "000000001010100010100",
    "111111100111011000010",
    "100000100100001011111",
    "101110100011000010001",
    "101110100101111010100",
    "101110100001110010111",
    "100000100001111111100",
    "111111101000100100010"
]);
for (const [many, wide, sum] of [[14, 21, "522579a921c59629"], [26, 25, "a06ed01e7023e21a"], [42, 29, "1619ab18203215b7"], [62, 33, "8738aeabadd76446"],
    [84, 37, "05d3cfe5efbb8db0"], [106, 41, "7b5ef7b1a7e5b333"], [122, 45, "b6ec70ed5a4de468"], [152, 49, "1c56f8510081ff20"], [180, 53, "30b4740468464b55"], [213, 57, "de3efcefac801917"]])
    same(`${many} letters`, sumOf(qr.code(letters(many))), [wide, sum]);
same("letters that take more than one byte", sumOf(qr.code("Zoë’s Drive 美")), [25, "a22d6d6ffd57144e"]);
same("too long", qr.code(letters(214)), []);

// As a picture: one dot for each square, and the two colors it was given.
const address = qr.picture("MiracleOS", "#10181e", "#f4fafc");
const bytes = Buffer.from(address.replace("data:image/bmp,", "").replaceAll("%", ""), "hex");
same("it is a picture, as long as it says", [bytes.toString("latin1", 0, 2), bytes.readUInt32LE(2), bytes.readInt32LE(18), bytes.readInt32LE(22)], ["BM", bytes.length, 21, 21]);
same("in its two colors, light and dark", [bytes.toString("hex", 54, 58), bytes.toString("hex", 58, 62)], ["fcfaf400", "1e181000"]);
same("and it shows the code", Array.from({ length: 21 }, (_, y) => bytes.readUInt32BE(62 + 4 * (20 - y)).toString(2).padStart(32, "0").slice(0, 21)), lines(qr.code("MiracleOS")));
same("nothing for nothing", qr.picture(letters(214), "#000000", "#ffffff"), "");

console.log(`  ${done - failed} of ${done} checks on miracle/qr.js passed`);
process.exit(failed ? 1 : 0);
