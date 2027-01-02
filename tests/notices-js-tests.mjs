// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/notices.js, actually run: which project is a notification about?
// =============================================================================
//   node tests/notices-js-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "miracle/notices.js"), "utf8").replace(/^\.pragma library$/m, "");
const notices = vm.createContext({});
vm.runInContext(source, notices, { filename: "miracle/notices.js" });

let failed = 0;
function check(what, found, expected) {
    if (JSON.stringify(found) !== JSON.stringify(expected)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(expected)}`);
    }
}

check("bold", notices.plain("<b>Export</b> finished"), "Export finished");
check("a picture from the internet", notices.plain('Hi<img src="https://x.y/z.png">there'), "Hithere");
check("signs", notices.plain("Tom &amp; Jerry &#39;s &lt;3 &unknown;"), "Tom & Jerry 's <3 &unknown;");
check("not every < is a tag", notices.plain("2 < 3 and <3"), "2 < 3 and <3");
check("lines", notices.plain("one<br/>two \n\n three"), "one\ntwo\nthree");
check("nothing", notices.plain(undefined), "");
check("a number that is no letter", notices.plain("a&#9999999;b"), "ab");

const p = (key, open, last, windows, has) => ({ key, open, last, windows, has });
check("where its window is", notices.projectFor([p("a", true, 9, false, true), p("b", false, 1, true, false)]), "b");
check("windows in both: the open one", notices.projectFor([p("a", false, 9, true, true), p("b", true, 1, true, false)]), "b");
check("no window: who has it in the bar", notices.projectFor([p("a", true, 9, false, false), p("b", false, 1, false, true)]), "b");
check("several have it: the open one", notices.projectFor([p("a", true, 1, false, true), p("b", false, 5, false, true)]), "a");
check("several have it: the last one", notices.projectFor([p("a", false, 1, false, true), p("b", false, 5, false, true)]), "b");
check("nobody has it", notices.projectFor([p("a", true, 1, false, false)]), "");

const projects = [{ key: "a", name: "A", open: false }, { key: "b", name: "B", open: true }, { key: "c", name: "C", open: false }];
const items = [["a", 1], ["", 9], ["c", 2], ["b", 3], ["a", 5], ["gone", 4]].map(([project, at]) => ({ project, at }));
check("the order", notices.byProject(items, projects).map(g => [g.key, g.items.map(i => i.at)]),
    [["b", [3]], ["a", [5, 1]], ["c", [2]], ["", [9, 4]]]);
check("in the same minute", notices.byProject([1, 2, 3].map(id => ({ project: "", at: 60, id })), projects)[0].items.map(i => i.id), [3, 2, 1]);
check("an empty list", notices.byProject([], projects), []);

if (failed > 0)
    process.exit(1);
console.log("  notifications find their project");
