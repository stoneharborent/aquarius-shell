// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/desk.js, actually run: is anything lost when desktop.json changes?
// =============================================================================
// The desktop writes to a file that people may also edit by hand. Everything in
// it that the desktop doesn't know has to survive. Run it with:
//   node tests/desk-js-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "miracle/desk.js"), "utf8").replace(/^\.pragma library$/m, "");
const desk = vm.createContext({});
vm.runInContext(source, desk, { filename: "miracle/desk.js" });

let failed = 0;
function check(what, found, expected) {
    if (JSON.stringify(found) !== JSON.stringify(expected)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(expected)}`);
    }
}

const saved = {
    accent: "#B48CFF", later: { a: [1] }, project: "film",
    projects: { film: { name: "Film", apps: ["editor", "writer", "org.gnome.Nautilus"], wall: "silk" }, novel: { name: "Novel", apps: [] } }
};
const before = JSON.stringify(saved);
const apps = (...how) => desk.keepApp(saved, ...how).projects.film.apps;

check("at the end", apps("clock", ""), ["editor", "writer", "org.gnome.Nautilus", "clock"]);
check("in front of another", apps("clock", "writer"), ["editor", "clock", "writer", "org.gnome.Nautilus"]);
check("in front of one written differently", apps("clock", "org.gnome.nautilus"), ["editor", "writer", "clock", "org.gnome.Nautilus"]);
check("in front of one that isn't there", apps("clock", "gone"), ["editor", "writer", "org.gnome.Nautilus", "clock"]);
check("an app that is there moves", apps("org.gnome.Nautilus.desktop", "editor"), ["org.gnome.Nautilus.desktop", "editor", "writer"]);
check("in front of itself: nothing changes", apps("writer", "writer"), ["editor", "writer", "org.gnome.Nautilus"]);
const changed = desk.keepApp(saved, "clock", "");
changed.projects.film.apps.pop();
check("all the rest survives", JSON.stringify(changed), before);
check("and the original is untouched", JSON.stringify(saved), before);

const start = { project: "my-project", projects: { "my-project": { apps: ["org.gnome.Nautilus", "org.mozilla.firefox", "clock"] } } };
for (const nothing of [{}, null, undefined, [], "text"])
    check(`from ${JSON.stringify(nothing)}`, desk.keepApp(nothing, "clock", "").projects, start.projects);
check("a project that is gone", desk.keepApp({ project: "gone", projects: { film: {} } }, "clock", "").project, "my-project");
check("a name that is taken", desk.keepApp({ projects: { "my-project": {} } }, "clock", "").project, "my-project-2");
check("a project called like a part of JavaScript", desk.openProject({ project: "constructor", projects: {} }), null);
check("apps that aren't names are left out", desk.appsOf({ apps: ["a", 1, null, "b"] }), ["a", "b"]);
check("a project without apps on purpose", desk.appsOf({ apps: [] }), []);

check("used now comes first", desk.usedNow(["a", "b", "c"], "c"), ["c", "a", "b"]);
check("used for the first time", desk.usedNow(undefined, "a"), ["a"]);
check("not endlessly many", desk.usedNow(Array.from({ length: 40 }, (_, i) => "app" + i), "a").length, 24);

console.log(failed ? `  ${failed} desk check(s) failed` : "  nothing in desktop.json gets lost");
process.exit(failed ? 1 : 0);
