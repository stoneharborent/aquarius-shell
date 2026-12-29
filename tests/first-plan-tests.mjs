// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/first-plan.js, actually run: does the first start understand what you type?
// =============================================================================
// Someone who gets stuck here never sees the desktop.
// Run it with:  node tests/first-plan-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "miracle/first-plan.js"), "utf8").replace(/^\.pragma library$/m, "");
const p = vm.createContext({});
vm.runInContext(source, p, { filename: "miracle/first-plan.js" });

let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}

check("without a Drive there are six questions", p.steps(false), ["language", "wifi", "you", "color", "project", "ready"]);
check("with one there is one more, before the first project", p.steps(true), ["language", "wifi", "you", "color", "drive", "project", "ready"]);

for (const [name, account] of [["Mara Quinn", "mara"], ["  Zoë ", "zoe"], ["Jean-Luc", "jean"], ["Søren", "soren"], ["Straße 5", "strasse"],
    ["2Pac", "pac"], ["美咲", "me"], ["", "me"], ["Root", "root2"], ["Admin", "admin2"], ["x".repeat(60), "x".repeat(24)]])
    check(`an account for "${name}"`, p.accountName(name, []), account);
check("one that is taken", p.accountName("Mara", ["mara", "mara2"]), "mara3");
for (const name of ["Mara Quinn", "Ægir", "O'Neil", "-x", "7 7", "ñandú"])
    check(`"${name}" makes a name Linux allows`, /^[a-z][a-z0-9]{0,30}$/.test(p.accountName(name)), true);

check("no name", p.missing("  ", "correct horse", "correct horse"), "name");
check("a short password", p.missing("Mara", "horse", "horse"), "short");
check("not the same twice", p.missing("Mara", "correct horse", "correct hors"), "different");
check("all there", p.missing("Mara", "correct horse", "correct horse"), "");

const all = [
    { id: "da", name: "Dansk", find: "Danish" }, { id: "de", name: "Deutsch", find: "German" },
    { id: "es", name: "Español (México)", find: "Mexican Spanish" }, { id: "ny", name: "New York", find: "United States America New York" },
    { id: "yo", name: "York", find: "United Kingdom" }, { id: "ja", name: "日本語", find: "Japanese" }];
const ids = (typed, chosen) => p.fitting(all, typed, chosen).map(one => one.id);
check("nothing typed: the chosen one first", ids("", "es"), ["es", "da", "de", "ny", "yo", "ja"]);
check("nothing typed, nothing chosen", ids(" ", ""), ["da", "de", "es", "ny", "yo", "ja"]);
check("in its own words", ids("deut", ""), ["de"]);
check("in English", ids("german", ""), ["de"]);
check("without the accents", ids("espanol mex", ""), ["es"]);
check("names that begin with it come first", ids("york", ""), ["yo", "ny"]);
check("in its own letters", ids("日本", ""), ["ja"]);
check("only the start of a word counts", ids("utsch", ""), []);
check("every word has to be there", ids("new kingdom", ""), []);
check("a city", p.cityOf("America/Argentina/Buenos_Aires"), "Buenos Aires");
check("no zone", p.cityOf(""), "");

console.log(failed ? `  ${failed} first start check(s) failed` : `  the first start understands all ${done} cases tried`);
process.exit(failed ? 1 : 0);
