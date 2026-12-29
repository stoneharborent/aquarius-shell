// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/files.js, actually run: does an app get the file that you chose?
// =============================================================================
// `gdbus` is the app here: it asks for files the way xdg-desktop-portal does it for
// every app. This test is the panel, and says what a person would have clicked.
//
//   node tests/panel-worker-tests.mjs
//
// It needs gjs, dbus and gvfs. LOUD=1 shows what they all say. With
// MIRACLE_DRIVES="ciopfs -o use_ino" (as root) there is also a drive that falls asleep.
// =============================================================================
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// First everything gets a home and a D-Bus of its own.
if (!process.env.MIRACLE_TRY) {
    const base = fs.mkdtempSync(join(process.env.TMPDIR || "/var/tmp", "miracle-panel-")), home = join(base, "home");
    fs.mkdirSync(home);
    const run = spawnSync("dbus-run-session", ["--", process.execPath, fileURLToPath(import.meta.url)], { stdio: ["ignore", "inherit", process.env.LOUD ? "inherit" : "ignore"],
        env: { ...process.env, MIRACLE_TRY: base, HOME: home, XDG_DATA_HOME: join(home, ".local/share"), XDG_STATE_HOME: join(home, ".local/state"), XDG_CACHE_HOME: join(home, ".cache"), XDG_CONFIG_HOME: join(home, ".config") } });
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 20 });
    if (run.error)
        console.log(`  FAIL it can't start: ${run.error.message}`);
    process.exit(run.status ?? 1);
}
process.on("uncaughtException", error => {
    console.log(`  FAIL ${error.stack}`);
    process.exit(1);
});

let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}

// --- somebody's folders ------------------------------------------------------------------
const home = process.env.HOME, [videos, pictures, documents] = ["Videos", "Pictures", "Documents"].map(name => join(home, name));
const put = (path, day) => {
    fs.mkdirSync(dirname(path), { recursive: true });
    fs.writeFileSync(path, "x");
    fs.utimesSync(path, new Date(day), new Date(day));
    return path;
};
const hands = put(join(videos, "Hands.mp4"), "2026-12-26T06:12:40Z"), tower = put(join(videos, "Tower, close.mp4"), "2026-12-25T06:12:40Z");
put(join(videos, "notes.txt"), "2026-12-24T06:12:40Z");
put(join(videos, "B-roll/Rain.mp4"), "2026-12-20T06:12:40Z");
put(join(documents, "Plan.txt"), "2026-12-24T06:12:40Z");
fs.mkdirSync(pictures);
fs.mkdirSync(join(home, ".config"));
fs.writeFileSync(join(home, ".config/user-dirs.dirs"), 'XDG_VIDEOS_DIR="$HOME/Videos"\nXDG_PICTURES_DIR="$HOME/Pictures"\nXDG_DOCUMENTS_DIR="$HOME/Documents"\n');

// --- the helper, and what it says ------------------------------------------------------
const heard = [];
let waiting = null, errors = "";
// It says each time it reads the description of a door on D-Bus. That is for the check at the end.
const counting = join(process.env.MIRACLE_TRY, "counting.js");
fs.writeFileSync(counting, `import Gio from "gi://Gio";
const read = Gio.DBusNodeInfo.new_for_xml;
Gio.DBusNodeInfo.new_for_xml = text => {
    printerr("a description");
    return read(text);
};
await import("${pathToFileURL(join(root, "miracle/files.js"))}");
`);
// It opens /dev/stdin and /dev/stdout, and that only works with real pipes.
const helper = spawn("bash", ["-c", 'set -o pipefail; cat | gjs -m "$0" | cat', counting], { stdio: ["pipe", "pipe", "pipe"] });
helper.stderr.on("data", text => errors += text);
createInterface({ input: helper.stdout }).on("line", line => {
    heard.push(JSON.parse(line));
    waiting?.();
});
const tell = order => helper.stdin.write(JSON.stringify(order) + "\n");
const still = time => new Promise(next => setTimeout(next, time));
// The first thing it says that fits, and that nobody waited for yet.
async function hear(fits, what, time = 15000) {
    const end = Date.now() + time;
    for (;;) {
        const at = heard.findIndex(fits);
        if (at >= 0)
            return heard.splice(at, 1)[0];
        if (Date.now() > end) {
            console.log(`  FAIL nothing came: ${what}. It said last: ${heard.slice(-4).map(one => JSON.stringify(one).slice(0, 300)).join("\n    ")}\n${errors}`);
            process.exit(1);
        }
        await new Promise(next => {
            waiting = next;
            setTimeout(next, 200);
        });
    }
}
const names = list => list.files.map(file => file.name);

// --- the app ------------------------------------------------------------------------------
const NAME = "org.freedesktop.impl.portal.desktop.miracleos", DOOR = "org.freedesktop.impl.portal";
const call = (path, method, ...values) => new Promise(end => {
    const app = spawn("gdbus", ["call", "--session", "--timeout", "60", "--dest", NAME, "--object-path", path, "--method", `${DOOR}.${method}`, ...values], { stdio: ["ignore", "pipe", "ignore"] });
    let text = "";
    app.stdout.on("data", some => text += some);
    // 0 and the files, 1 when somebody closed the panel, 2 when the app did.
    app.on("close", () => end([Number(/uint32 (\d)/.exec(text)?.[1] ?? -1), ...[...text.matchAll(/'(file:[^']*)'/g)].map(one => fileURLToPath(one[1]))]));
});
let count = 0;
const wants = (method, title, options) => call("/org/freedesktop/portal/desktop", `FileChooser.${method}`, `/try/${++count}`, "some.app", "", title, `{${options}}`);
const CLIPS = "'filters': <[('Video', [(uint32 1, 'video/*')]), ('Everything', [(uint32 0, '*')])]>";
check("it is there for the apps", spawnSync("gdbus", ["wait", "--session", "--timeout", "15", NAME]).status, 0);
tell({ project: "trailer" });

// --- opening --------------------------------------------------------------------------------
let app = wants("OpenFile", "Add clips to scene 4", `${CLIPS}, 'multiple': <true>, 'accept_label': <'_Add'>`);
let { ask } = await hear(one => one.ask, "the panel");
check("the panel says what the app wants", [ask.kind, ask.title, ask.accept, ask.many, ask.filters], ["open", "Add clips to scene 4", "Add", true, ["Video", "Everything"]]);
check("a clip is probably in Videos", ask.places.map(place => place.name), ["Videos", "Documents", "Pictures"]);
check("and everything else is there, too", ask.all.map(place => place.folder), [videos, pictures, documents, home]);
let list = await hear(one => one.list, "what is in there");
check("folders, then the newest clip, and only what fits", [list.name, names(list), list.slow, list.wrong], ["Videos", ["B-roll", "Hands.mp4", "Tower, close.mp4"], undefined, undefined]);
for (const time of ["the first time", "and again"]) {
    tell({ about: [hands] });
    check(`when a clip was changed, ${time}`, (await hear(one => one.about === hands, "about a clip")).changed, Date.parse("2026-12-26T06:12:40Z") / 1000);
}
tell({ filter: 1, in: videos });
check("another kind of file", names(await hear(one => one.list, "all files")), ["B-roll", "Hands.mp4", "Tower, close.mp4", "notes.txt"]);
tell({ look: join(videos, "B-roll") });
list = await hear(one => one.list, "a folder in it");
check("a folder in there knows the way back", [list.name, list.up, names(list)], ["B-roll", videos, ["Rain.mp4"]]);
tell({ look: join(videos, "gone") });
check("one that is gone can't be opened", (await hear(one => one.list, "a folder that is gone")).wrong?.length > 0, true);
tell({ answer: ask.id, files: [hands, tower] });
check("the app gets both clips", await app, [0, hands, tower]);
await hear(one => one.gone === ask.id, "the end of the panel");

// --- saving ---------------------------------------------------------------------------------
const save = async () => {
    app = wants("SaveFile", "Save a copy", "'filters': <[('PDF', [(uint32 0, '*.pdf')])]>, 'current_name': <'Draft 3.pdf'>");
    ({ ask } = await hear(one => one.ask, "the panel for saving"));
};
await save();
check("the name and the ending are there", [ask.kind, ask.name, ask.end, ask.places[0].folder], ["save", "Draft 3", "pdf", documents]);
const stills = join(pictures, "Stills"), draft = join(stills, "Draft 3.pdf");
for (const time of ["a new folder", "one that is there already"]) {
    tell({ make: "Stills", in: pictures });
    check(time, [(await hear(one => one.there || one.wrong, time)).there, fs.existsSync(stills)], [stills, true]);
}
tell({ save: ask.id, folder: pictures, name: "Stills", end: "" });
check("a file can't be called like a folder", await hear(one => one.taken, "a word about the folder"), { taken: stills, folder: true });
tell({ save: ask.id, folder: stills, name: "Draft 3", end: "pdf" });
check("the app may write it there", await app, [0, draft]);
fs.writeFileSync(draft, "words");
await save();
check("next time in this project that folder comes first", ask.places[0].folder, stills);
tell({ save: ask.id, folder: stills, name: "Draft 3", end: "pdf" });
check("nothing is replaced without asking", await hear(one => one.taken, "a question"), { taken: draft, folder: false });
tell({ save: ask.id, folder: stills, name: "Draft 3", end: "pdf", sure: true });
check("but it is after a yes", await app, [0, draft]);

put(join(stills, "Take 1.wav"), "2026-12-24T06:12:40Z");
app = wants("SaveFiles", "Save all", "'files': <[b'Take 1.wav', b'Take 2.wav']>");
({ ask } = await hear(one => one.ask, "the panel for more than one"));
tell({ answer: ask.id, files: [stills] });
check("many files keep their names, and replace none", await app, [0, join(stills, "Take 1 2.wav"), join(stills, "Take 2.wav")]);

// --- two apps, and one that gives up -------------------------------------------------------------
heard.length = 0;
app = wants("OpenFile", "The first", CLIPS);
const one = (await hear(what => what.ask, "the first app")).ask;
const other = wants("OpenFile", "The second", CLIPS);
await still(700);
check("the second app waits for its turn", heard.filter(what => what.ask).length, 0);
tell({ cancel: one.id });
check("Close leaves without a file", await app, [1]);
({ ask } = await hear(what => what.ask, "the second app"));
check("then it is its turn", ask.title, "The second");
await call(`/try/${count}`, "Request.Close");
check("an app that gives up takes the panel with it", [await other, (await hear(what => what.gone === ask.id, "its end")).gone], [[2], ask.id]);

// --- a drive that is asleep ------------------------------------------------------------------------
// A big drive falls asleep, and takes ten seconds to answer again. Here its program is stopped.
if (process.env.MIRACLE_DRIVES) {
    const [program, ...how] = process.env.MIRACLE_DRIVES.split(" "), drive = join(home, "drives/t7"), store = join(home, "store"), footage = join(drive, "film/footage");
    const hold = how => spawnSync("pkill", [`-${how}`, "-f", `${program}.*${drive}`]);
    fs.mkdirSync(drive, { recursive: true });
    put(join(store, "film/footage/tower.mov"), "2026-12-26T06:12:40Z");
    spawnSync(program, [...how, store, drive]);
    process.on("exit", () => {
        hold("CONT");
        spawnSync("umount", ["-l", drive]);
    });
    app = wants("OpenFile", "From the drive", CLIPS);
    ({ ask } = await hear(what => what.ask, "the panel"));
    tell({ answer: ask.id, files: [join(footage, "tower.mov")] });
    await app;

    // This one forgets after a second what it was told.
    await still(1200);
    hold("STOP");
    heard.length = 0;
    let since = Date.now();
    app = wants("OpenFile", "While it sleeps", CLIPS);
    ({ ask } = await hear(what => what.ask, "the panel, while the drive is asleep"));
    check("the panel opens while a drive is asleep, and the folder there is still the first", [ask.places[0].folder, Date.now() - since < 1400], [footage, true]);
    list = await hear(what => what.list === footage, "a word about it");
    check("it says that the drive hasn't answered", [list.slow, list.files, list.name], [true, [], "footage"]);
    since = Date.now();
    tell({ look: videos });
    check("the other folders are there meanwhile", [names(await hear(what => what.list === videos, "Videos")).length, Date.now() - since < 1000], [3, true]);
    tell({ look: footage });
    await hear(what => what.list === footage && what.slow, "a word about it again");
    hold("CONT");
    check("once it is awake, the clips are there", names(await hear(what => what.list === footage && !what.slow, "its clips")), ["tower.mov"]);

    await still(1200);
    hold("STOP");
    heard.length = 0;
    since = Date.now();
    tell({ save: ask.id, folder: footage, name: "tower", end: "mov" });
    tell({ look: footage });
    tell({ cancel: ask.id });
    check("Close works while it is asleep", [await app, Date.now() - since < 1000], [[1], true]);
    hold("CONT");
    await still(500);
    check("and nothing is asked about it later", heard.filter(what => what.taken || what.list), []);
}

// --- the end ------------------------------------------------------------------------------------------
helper.stdin.end();
check("it ends by itself", await new Promise(end => helper.on("exit", end)), 0);
// GLib never forgets a description that it was told about. If one is read for every question,
// a new one lands sooner or later where an old one was, and nobody finds its "Close" any more.
// Then a question stays on the screen although its app is gone: 13 times in 5,000.
check("however many apps ask, it reads its two descriptions once", errors.split("a description\n").length - 1, 2);
if (failed)
    console.log(errors);
console.log(`  ${done - failed} of ${done} checks on miracle/files.js passed`);
process.exit(failed ? 1 : 0);
