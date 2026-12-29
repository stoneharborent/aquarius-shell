// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/door-plan.js, actually run: does it say which password is easy to guess, and is an
// address as short as it can be?
// =============================================================================
// Run it with:  node tests/door-plan-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = name => readFileSync(fileURLToPath(new URL(`../miracle/${name}`, import.meta.url)), "utf8");
const plan = new Function(`${read("door-plan.js").replace(/^\.pragma library$/m, "")};
    return { isEmail, shortAddress, strength };`)();

let failed = 0, done = 0;
function same(what, got, wanted) {
    done++;
    if (JSON.stringify(got) === JSON.stringify(wanted))
        return;
    failed++;
    console.log(`       ${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
}

for (const [text, is] of [["jonah@example.com", true], ["  jonah@example.com ", true], ["jonah.b+drive@mail.example.co.uk", true], ["jonah", false], ["jonah@", false], ["@example.com", false], ["jonah@example", false], ["jonah@example.", false], ["jo nah@example.com", false], ["", false]])
    same(`“${text}” is an email`, plan.isEmail(text), is);

for (const [server, is] of [["http://192.168.1.20:8787", "192.168.1.20"], ["http://192.168.1.20:9000", "192.168.1.20:9000"], ["http://aquarius.local:8787/", "aquarius.local"], ["https://drive.example.com", "drive.example.com"], ["http://[fe80::1]:8787", "[fe80::1]"]])
    same(`“${server}” in short`, plan.shortAddress(server), is);

for (const [password, is] of [["", "short"], ["Xk9#mQ2", "short"],
    ["password", "easy"], ["Password1", "easy"], ["P@ssw0rd2026", "easy"], ["12345678", "easy"], ["qwertyuiop", "easy"], ["aaaaaaaaaaaaaaaa", "easy"], ["87654321abcdef", "easy"], ["iloveyou2", "easy"],
    ["jonahexample", "easy"], ["Jonah2014!", "easy"], ["elephant", "easy"],
    ["elephanttree", "good"], ["Kite-River7", "strong"], ["xk9mq2wv", "easy"], ["xk9mq2wvt", "good"], ["correct horse battery staple", "strong"], ["Xk9#mQ2$vL", "strong"], ["dünenhaus am meer", "strong"]])
    same(`“${password}” as a password`, plan.strength(password, "jonah@example.com"), is);

console.log(`  ${done - failed} of ${done} checks on miracle/door-plan.js passed`);
process.exit(failed ? 1 : 0);
