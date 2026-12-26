// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/places.js, actually run: does a file end up where you want it?
// =============================================================================
// A wrong ending or a wrong folder is only noticed when the file can't be found
// any more. Run it with:  node tests/places-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "miracle/places.js"), "utf8").replace(/^\.pragma library$/m, "");
const p = vm.createContext({});
vm.runInContext(source, p, { filename: "miracle/places.js" });

let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}
const isA = (type, wanted) => type === wanted || wanted.endsWith("/*") && type.startsWith(wanted.slice(0, -1));
const video = ["Video", [[1, "video/*"]]], pdf = ["PDF", [[0, "*.[pP][dD][fF]"]]], all = ["All", [[0, "*"]]];
const mixed = ["Media", [[0, "*.mp4"], [0, "*.wav"]]];

// --- what the app can use ----------------------------------------------------------
check("a clip fits", p.fits(video, "Hands.mp4", "video/mp4", isA), true);
check("notes don't", p.fits(video, "notes.txt", "text/plain", isA), false);
check("capitals don't matter", p.fits(pdf, "DRAFT.PDF", "", isA), true);
check("a dot is a dot", p.fits(pdf, "draftpdf", "", isA), false);
check("without a filter all fits", p.fits(null, "x", "", isA), true);
check("strange signs in a pattern", p.matches("a+b(*).txt", "a+b(1).txt"), true);
check("what is asked for", [video, pdf, all, mixed, null].map(p.kindOf), ["video", "other", "", "other", ""]);

// --- names --------------------------------------------------------------------------
check("a name and its ending", p.split("Draft 3.pdf", []), { name: "Draft 3", end: "pdf" });
check("a number is not an ending", p.split("Scene 4.2", []), { name: "Scene 4.2", end: "" });
check("nor is a hidden file", p.split(".profile", []), { name: ".profile", end: "" });
check("the ending is added", p.fileName("Draft 3", "pdf"), "Draft 3.pdf");
check("but not twice", p.fileName("Draft 3.PDF", "pdf"), "Draft 3.PDF");
check("a slash can't be in a name", p.fileName("Day 1/2", "pdf"), "Day 1-2.pdf");
check("nothing is not a name", [p.fileName("  ", "pdf"), p.fileName("..", "")], ["", ""]);
check("the ending of a kind", [p.endingOf(pdf, () => ""), p.endingOf(all, () => ""), p.endingOf(video, () => "mp4")], ["pdf", "", "mp4"]);

// --- places ---------------------------------------------------------------------------
const own = { videos: "/v", pictures: "/p", music: "/m", documents: "/d", downloads: "/l" };
const there = folder => folder !== "/gone";
check("a clip is in Videos", p.likely("", [], "video", own, there), ["/v", "/d", "/l"]);
check("where the app says comes first", p.likely("/x", [], "video", own, there), ["/x", "/v", "/d"]);
check("then where you went for this", p.likely("", [{ folder: "/s", kind: "other" }, { folder: "/f", kind: "video" }], "video", own, there), ["/f", "/v", "/s"]);
check("a folder that is gone is left out", p.likely("/gone", [{ folder: "/gone", kind: "video" }], "video", own, there), ["/v", "/d", "/l"]);
let used = p.remember(null, "film", "/f", "video");
used = p.remember(used, "film", "/s", "other");
used = p.remember(used, "film", "/f", "video");
check("remembered once, the last one first", used, { film: [{ folder: "/f", kind: "video" }, { folder: "/s", kind: "other" }] });
check("a broken file is not a problem", p.remember({ film: "no", other: [null, { folder: "/a", kind: "" }] }, "film", "/b", "x"),
    { other: [{ folder: "/a", kind: "" }], film: [{ folder: "/b", kind: "x" }] });
for (let n = 0; n < 40; n++)
    used = p.remember(used, "film", `/${n}`, "video");
check("and not for ever", used.film.length, 12);

check("folders first, then the newest", p.order([
    { name: "old", folder: false, changed: 1 }, { name: "Day 10", folder: true, changed: 9 }, { name: "new", folder: false, changed: 5 }, { name: "Day 2", folder: true, changed: 1 }
]).map(one => one.name), ["Day 2", "Day 10", "new", "old"]);

console.log(`  ${done - failed} of ${done} checks on places.js passed`);
process.exit(failed ? 1 : 0);
