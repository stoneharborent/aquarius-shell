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
    projects: { film: { name: "Film", apps: ["editor", "writer", "org.gnome.Loupe"], wall: "silk" }, novel: { name: "Novel", apps: [] } }
};
const before = JSON.stringify(saved);
const apps = (...how) => desk.keepApp(saved, ...how).projects.film.apps;

check("at the end", apps("clock", ""), ["editor", "writer", "org.gnome.Loupe", "clock"]);
check("in front of another", apps("clock", "writer"), ["editor", "clock", "writer", "org.gnome.Loupe"]);
check("in front of one written differently", apps("clock", "org.gnome.loupe"), ["editor", "writer", "clock", "org.gnome.Loupe"]);
check("in front of one that isn't there", apps("clock", "gone"), ["editor", "writer", "org.gnome.Loupe", "clock"]);
check("an app that is there moves", apps("org.gnome.Loupe.desktop", "editor"), ["org.gnome.Loupe.desktop", "editor", "writer"]);
check("in front of itself: nothing changes", apps("writer", "writer"), ["editor", "writer", "org.gnome.Loupe"]);
const changed = desk.keepApp(saved, "clock", "");
changed.projects.film.apps.pop();
check("all the rest survives", JSON.stringify(changed), before);
check("and the original is untouched", JSON.stringify(saved), before);

const start = { project: "my-project", projects: { "my-project": { apps: ["miracleos-files", "miracleos-browser", "clock"] } } };
for (const nothing of [{}, null, undefined, [], "text"])
    check(`from ${JSON.stringify(nothing)}`, desk.keepApp(nothing, "clock", "").projects, start.projects);
check("a project that is gone: the next one", desk.keepApp({ project: "gone", projects: { film: {} } }, "clock", "").project, "film");
check("a name that is taken", desk.keepApp({ projects: { "my-project": { away: true } } }, "clock", "").project, "my-project-2");
check("a project called like a part of JavaScript", desk.openProject({ project: "constructor", projects: {} }), null);
check("apps that aren't names are left out", desk.appsOf({ apps: ["a", 1, null, "b"] }), ["a", "b"]);
check("ours in the place of GNOME's", desk.appsOf({ apps: ["a", "org.gnome.Nautilus.desktop", "b"] }), ["a", "miracleos-files", "b"]);
check("and never twice", desk.appsOf({ apps: ["miracleos-files", "a", "org.gnome.Nautilus"] }), ["miracleos-files", "a"]);
check("every other app stays what it is", ["org.gnome.Loupe", "constructor", ""].map(desk.ours), ["", "", ""]);
check("a project without apps on purpose", desk.appsOf({ apps: [] }), []);

// --- our browser takes Firefox's place, once
const older = { accent: "#B48CFF", project: "film", projects: { film: { apps: ["editor", "org.mozilla.firefox", "miracleos-files"] }, novel: { apps: ["Firefox.desktop"] }, taxes: {} } };
const newer = desk.withBrowser(older);
check("in every project that has it", desk.projectList(newer).map(p => p.apps), [["editor", "miracleos-browser", "miracleos-files"], ["miracleos-browser"], ["miracleos-files", "miracleos-browser"]]);
check("nothing else changes", [newer.accent, newer.project, older.projects.film.apps[1]], ["#B48CFF", "film", "org.mozilla.firefox"]);
const beside = desk.keepApp(newer, "org.mozilla.firefox", "", "film");
check("a Firefox that comes later stays, beside ours", desk.withBrowser(JSON.parse(JSON.stringify(beside))).projects.film.apps, ["editor", "miracleos-browser", "miracleos-files", "org.mozilla.firefox"]);
check("also in a project from the first start on", desk.withBrowser(desk.firstProject(desk.withBrowser({}), "Film", ["firefox"], "edge", 5)).projects.film.apps, ["firefox"]);
check("Firefox is no app that we hide", desk.ours("org.mozilla.firefox"), "");
for (const odd of [null, [], "text", { projects: [] }, { projects: { a: null, b: { apps: "x" }, c: { apps: [1, null] } } }])
    check(`from ${JSON.stringify(odd)}`, desk.withBrowser(odd).browser, "miracleos-browser");

check("used now comes first", desk.usedNow(["a", "b", "c"], "c"), ["c", "a", "b"]);
check("used for the first time", desk.usedNow(undefined, "a"), ["a"]);
check("not endlessly many", desk.usedNow(Array.from({ length: 40 }, (_, i) => "app" + i), "a").length, 24);

// --- the first start
check("nobody was here yet", [{}, { accent: "#B48CFF" }, { projects: {} }].map(desk.isFresh), [true, true, true]);
check("somebody was", [saved, { projects: { film: { away: true } } }].map(desk.isFresh), [false, false]);
check("the first project, and the color that was chosen before it", desk.firstProject({ accent: "#B48CFF" }, "Short film", ["editor"], "edge", 5),
    { accent: "#B48CFF", projects: { "short-film": { name: "Short film", apps: ["editor"], wall: "edge", last: 5 } }, project: "short-film" });

// --- projects
const list = from => desk.projectList(from).map(p => p.key + (p.open ? "*" : "") + (p.away ? "-" : ""));
check("the list keeps its order", list(saved), ["film*", "novel"]);
check("without any project there is still one", list({}), ["my-project*"]);
const made = desk.addProject(saved, "Música del verano!", ["editor"], "clouds", 5);
check("a new one is open", list(made), ["film", "novel", "musica-del-verano*"]);
check("and holds what was chosen", made.projects["musica-del-verano"], { name: "Música del verano!", apps: ["editor"], wall: "clouds", last: 5 });
check("the same name twice", list(desk.addProject(made, "Musica del verano", [], "edge", 6)).at(-1), "musica-del-verano-2*");
check("a name without letters", list(desk.addProject(saved, "🎬", [], "edge", 6)).at(-1), "project*");
check("a name that is part of JavaScript", list(desk.addProject({}, "constructor", [], "edge", 6)).length, 2);
const away = desk.putAway(made, "novel");
check("put away", list(away), ["film", "novel-", "musica-del-verano*"]);
check("going there brings it back", list(desk.goTo(away, "novel", 7)), ["film", "novel*", "musica-del-verano"]);
check("both remember when", [desk.goTo(away, "novel", 7).projects.novel.last, desk.goTo(away, "novel", 7).projects["musica-del-verano"].last], [7, 7]);
check("going nowhere", list(desk.goTo(made, "gone", 7)), list(made));
check("putting the open one away opens another", list(desk.putAway(saved, "film")), ["film-", "novel*"]);
check("deleting", list(desk.removeProject(made, "film")), ["novel", "musica-del-verano*"]);
check("deleting the open one opens another", list(desk.removeProject(saved, "film")), ["novel*"]);
check("deleting the last one", list(desk.removeProject({ project: "a", projects: { a: {} } }, "a")), ["my-project*"]);
check("not into one that is put away", list(desk.putAway(desk.putAway(saved, "novel"), "film")), ["film-", "novel-", "my-project*"]);
const twin = desk.copyProject(saved, "film", "Film 2", 9);
check("a copy", [list(twin), twin.projects["film-2"].apps], [["film*", "novel", "film-2"], saved.projects.film.apps]);
check("the copy keeps the wallpaper", desk.projectList(twin)[2].wall, "silk");
check("a wallpaper nobody has", desk.projectList({ project: "a", projects: { a: { wall: "beach" } } })[0].wall, "edge");

// --- a project on each screen
const both = ["eDP-1", "HDMI-A-1"];
const three = { project: "film", projects: { film: { last: 9 }, novel: { last: 3 }, channel: { last: 5 }, old: { last: 8, away: true } } };
const on = (from, screens = both) => screens.map(screen => desk.placed(from, screens)[screen]);
check("one screen shows the open project", on(three, ["eDP-1"]), ["film"]);
check("a second one gets the one that was used last", on(three), ["film", "channel"]);
check("with a single project both show it", on({ project: "film", projects: { film: {} } }), ["film", "film"]);
check("without any project too", on({}), ["my-project", "my-project"]);
check("on one screen nothing is written about screens", "screens" in desk.goTo(three, "novel", 10, "eDP-1", ["eDP-1"]), false);
const there = desk.goTo(three, "novel", 10, "HDMI-A-1", both);
check("another project on the second screen", [on(there), there.project], [["film", "novel"], "novel"]);
check("the first one stays as it is", there.projects.film.last, 9);
check("the one that left remembers when", there.projects.channel.last, 10);
const traded = desk.goTo(there, "film", 11, "HDMI-A-1", both);
check("one that is open on the other screen: they trade places", on(traded), ["novel", "film"]);
check("going to the one that is there already", on(desk.goTo(traded, "film", 12, "HDMI-A-1", both)), ["novel", "film"]);
check("unplugged, the first screen keeps its own", on(traded, ["eDP-1"]), ["novel"]);
check("plugged in again, both are back", on(desk.goTo(traded, "channel", 13, "eDP-1", ["eDP-1"])), ["channel", "film"]);
check("what was fetched from the unplugged one stays here", on(desk.goTo(traded, "film", 13, "eDP-1", ["eDP-1"])), ["film", "novel"]);
check("a new project appears where it was made", on(desk.addProject(there, "Reel", [], "edge", 14, "eDP-1", both)), ["reel", "novel"]);
check("putting one away gives its screen another", on(desk.putAway(there, "novel")), ["film", "channel"]);
check("deleting does too", on(desk.removeProject(there, "film")), ["channel", "novel"]);
check("three screens and three projects", on(there, [...both, "DP-2"]), ["film", "novel", "channel"]);
check("an app goes into the project of its screen", desk.keepApp(there, "clock", "", "film").projects.film.apps.at(-1), "clock");
check("nonsense about screens", on({ ...three, screens: { "eDP-1": 7, "HDMI-A-1": "gone" } }), ["film", "channel"]);

check("everything else in the file survives", [away.accent, away.later], [saved.accent, saved.later]);
check("the original is still untouched", JSON.stringify(saved), before);

console.log(failed ? `  ${failed} desk check(s) failed` : "  nothing in desktop.json gets lost");
process.exit(failed ? 1 : 0);
