// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// files.js: apps ask it to open or save a file, and it looks through folders
// =============================================================================
// Every app on Linux can ask "the desktop" for a file, by way of a program called
// xdg-desktop-portal. That one passes the question on to whoever is named in
// session/gnome/xdg-desktop-portal: here, that is us. FilePanel.qml is what a
// person sees of it, FileAsk.qml keeps this running.
//
//   says  {"ask": {id, kind: "open" "folder" "save", title, accept, app, many,
//          filters: [name], filter, places: [place], all: [place], name, end, folder, choices}}
//         {"gone": id}                              the app no longer wants it
//         {"list": folder, "name", "up": folder or "", "files": [{path, name, folder, kind, changed}]}
//          and "wrong": why, or "slow": true while its drive wakes up. Then the files come later.
//         {"about": path, "picture": file, "changed": time, "seconds": number}
//         {"there": folder}                         a new folder is made
//         {"taken": path}                           there is a file with that name
//   hears {"project": key}
//         {"look": folder}                          show me what is in it
//         {"filter": number}
//         {"about": [path]}                         a picture and a length, please
//         {"make": name, "in": folder}
//         {"answer": id, "files": [path], "choices": [[id, value]]}
//         {"drop": id, "app": name, "files", "choices"}   let go there with the mouse
//         {"save": id, "folder", "name", "sure": true once asked, "choices"}
//         {"cancel": id}
//
// A place is {name, folder, glyph}. Closing stdin ends it.
//
// A drive that is asleep takes ten seconds to answer, and nothing else may wait for
// that. So whatever is asked of a folder ends in "_async".
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

import { inTurn } from "../apps/talk.js";

const NAME = "org.freedesktop.impl.portal.desktop.miracleos";
const PATH = "/org/freedesktop/portal/desktop";
const ASKS = ["OpenFile", "SaveFile", "SaveFiles"].map(name => `<method name="${name}">
    <arg type="o" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/>
    <arg type="a{sv}" direction="in"/><arg type="u" direction="out"/><arg type="a{sv}" direction="out"/></method>`).join("");
const DOOR = `<node><interface name="org.freedesktop.impl.portal.FileChooser">${ASKS}</interface></node>`;
// Read once and kept. GLib remembers a description by its place in memory and never forgets
// it, so a new one in the place of an old one that is gone can lose its "Close".
const REQUEST = Gio.DBusInterfaceInfo.new_for_xml('<node><interface name="org.freedesktop.impl.portal.Request"><method name="Close"/></interface></node>');
const MOST = 600;                       // files shown of one folder

const here = Gio.File.new_for_uri(import.meta.url).get_parent();
const places = (() => {
    const text = new TextDecoder().decode(here.get_child("places.js").load_contents(null)[1]).replace(/^\.pragma library$/m, "");
    return new Function(`${text}; return { ending, kindOfType, fits, kindOf, endingOf, split, fileName, likely, wishes, remember, order };`)();
})();

const loop = new GLib.MainLoop(null, false);
const out = Gio.File.new_for_path("/dev/stdout").append_to(Gio.FileCreateFlags.NONE, null);
function say(what) {
    try {
        out.write_all(`${JSON.stringify(what)}\n`, null);
    } catch {
        loop.quit();                    // nobody listens any more
    }
}
const later = (object, method, ...args) => new Promise((done, failed) =>
    object[method](...args, (_source, result) => {
        try {
            done(object[`${method.replace(/_async$/, "")}_finish`](result));
        } catch (error) {
            failed(error);
        }
    }));
const wait = time => new Promise(done => GLib.timeout_add(GLib.PRIORITY_DEFAULT, time, () => {
    done();
    return GLib.SOURCE_REMOVE;
}));
// What is there: a Gio.FileInfo, or null if nothing is.
const knock = (path, what = "standard::type") =>
    later(Gio.File.new_for_path(path), "query_info_async", what, Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, null).catch(() => null);

// --- where things are ----------------------------------------------------------
const HOME = GLib.get_home_dir();
const own = {};
for (const [key, which] of Object.entries({ videos: "VIDEOS", pictures: "PICTURES", music: "MUSIC", documents: "DOCUMENTS", downloads: "DOWNLOAD", desktop: "DESKTOP" })) {
    const folder = GLib.get_user_special_dir(GLib.UserDirectory[`DIRECTORY_${which}`]);
    // One that was thrown away points at the home folder.
    if (folder && folder !== HOME)
        own[key] = folder;
}
const isFolder = async path => (await knock(path))?.get_file_type() === Gio.FileType.DIRECTORY;
const GLYPHS = { videos: "video", pictures: "photo", music: "headphones", documents: "page", downloads: "tray", desktop: "screen" };
const drives = Gio.VolumeMonitor.get();

function place(folder) {
    const key = Object.keys(own).find(one => own[one] === folder);
    const drive = mounts().find(one => one.folder === folder);
    return drive ?? { name: folder === HOME ? "" : GLib.path_get_basename(folder), folder, glyph: key ? GLYPHS[key] : "folder", home: folder === HOME };
}
// Camera cards, drives and folders on other computers.
function mounts() {
    return drives.get_mounts().filter(mount => !mount.is_shadowed()).map(mount => ({ name: mount.get_name(), folder: mount.get_root().get_path(), glyph: "drive" }))
        // Not the folder through which apps in a sandbox get their files.
        .filter((one, at, all) => one.folder && one.folder !== `${GLib.get_user_runtime_dir()}/doc` && all.findIndex(other => other.folder === one.folder) === at);
}
// Which of these folders are there. A drive is asked one thing after another, and if it
// is asleep, its folders count: it says so when somebody looks into one.
async function standing(folders) {
    const there = new Set(folders), roots = mounts().map(one => one.folder), last = new Map();
    const all = folders.map(folder => {
        const drive = roots.find(root => `${folder}/`.startsWith(`${root}/`)) ?? folder, before = last.get(drive);
        last.set(drive, (async () => {
            await before;
            if (!await isFolder(folder))
                there.delete(folder);
        })());
        return last.get(drive);
    });
    await Promise.race([wait(400), Promise.all(all)]);
    return new Set(there);
}

// Which folders were used, for each project.
const state = Gio.File.new_for_path(`${GLib.get_user_state_dir()}/miracleos/folders.json`);
let project = "";
let used = {};
try {
    used = JSON.parse(new TextDecoder().decode(state.load_contents(null)[1]));
} catch {
    // The first time there is nothing yet.
}
function remember(folder, kind) {
    used = places.remember(used, project, folder, kind);
    try {
        GLib.mkdir_with_parents(state.get_parent().get_path(), 0o700);
        state.replace_contents(JSON.stringify(used), null, false, Gio.FileCreateFlags.PRIVATE, null);
    } catch (error) {
        printerr(`which folders you use can't be written down: ${error.message}`);
    }
}

// --- what the apps ask -----------------------------------------------------------
// One at a time is shown. The others wait for their turn.
const asks = [];
let count = 0;

async function begin(kind, [handle, app, _parent, title, options], invocation) {
    const has = name => options[name]?.deepUnpack();
    const path = name => {
        const bytes = has(name);        // ends in a zero
        return bytes ? new TextDecoder().decode(Uint8Array.from(bytes)).replace(/\0+$/, "") : "";
    };
    const ask = { id: ++count, kind, invocation, handle };
    ask.filters = has("filters") ?? [];
    const now = has("current_filter");
    if (now && ask.filters.length === 0)
        ask.filters = [now];
    ask.filter = Math.max(0, ask.filters.findIndex(one => JSON.stringify(one) === JSON.stringify(now)));
    ask.choices = has("choices") ?? [];
    ask.names = kind === "folder" && options.files ? has("files").map(bytes => GLib.path_get_basename(new TextDecoder().decode(Uint8Array.from(bytes)).replace(/\0+$/, ""))) : null;

    const before = path("current_file");
    const whole = has("current_name") || (before && GLib.path_get_basename(before)) || "";
    const ends = ask.filters.map(filter => places.endingOf(filter, endsOf));
    const name = places.split(whole, ends);
    ask.end = name.end || (kind === "save" ? ends[ask.filter] ?? "" : "");
    ask.of = kind === "folder" ? "folder" : kind === "save" ? places.kindOfType(Gio.content_type_guess(`a.${ask.end}`, null)[0]) : places.kindOf(ask.filters[ask.filter]);
    const asked = path("current_folder") || (before && GLib.path_get_dirname(before)) || "";
    const about = {
        id: ask.id, kind, title, app, accept: (has("accept_label") ?? "").replace(/_/g, ""),
        many: has("multiple") ?? false, filters: ask.filters.map(filter => filter[0]), filter: ask.filter,
        name: name.name, end: ask.end, ends, of: ask.of,
        choices: ask.choices.map(([id, label, values, value]) => ({ id, label, values, value })),
    };
    ask.close = Gio.DBusExportedObject.wrapJSObject(REQUEST, { Close: () => finish(ask, 2, {}) });
    ask.close.export(Gio.DBus.session, handle);
    asks.push(ask);

    const wish = [asked, used[project] ?? [], ask.of || "other", own], mine = Object.values(own);
    const there = await standing([...places.wishes(...wish), ...mine]);
    const three = places.likely(...wish, folder => there.has(folder)).map(place);
    ask.show = {
        ...about, places: three.length > 0 ? three : [place(HOME)],
        all: [...mine.filter(folder => there.has(folder)).map(place), place(HOME), ...mounts()],
    };
    if (asks[0] === ask)
        show(ask);
}
function show(ask) {
    say({ ask: ask.show });
    look(ask.show.places[0].folder);
}
function finish(ask, code, results) {
    if (!asks.includes(ask))
        return;
    asks.splice(asks.indexOf(ask), 1);
    ask.close.unexport();
    ask.invocation.return_value(new GLib.Variant("(ua{sv})", [code, results]));
    say({ gone: ask.id });
    if (asks.length === 0)
        rest();
    else if (asks[0].show)              // or it is still asking around
        show(asks[0]);
}
function answer(ask, files, choices) {
    if (!asks.includes(ask))
        return;
    const results = {
        uris: new GLib.Variant("as", files.map(file => GLib.filename_to_uri(file, null))),
        choices: new GLib.Variant("a(ss)", choices ?? ask.choices.map(one => [one[0], one[3]])),
        writable: new GLib.Variant("b", true),
    };
    if (ask.filters.length > 0)
        results.current_filter = new GLib.Variant("(sa(us))", ask.filters[ask.filter]);
    remember(ask.kind === "folder" ? files[0] : GLib.path_get_dirname(files[0]), ask.of || places.kindOfType(typeOf(files[0])));
    finish(ask, 0, results);
}
const typeOf = path => Gio.content_type_guess(path, null)[0];
// "video/mp4" to "mp4". There are types with more than one, and "*" in them.
function endsOf(type) {
    const known = { "application/pdf": "pdf", "text/plain": "txt", "text/markdown": "md", "image/jpeg": "jpg", "image/png": "png", "image/tiff": "tif",
        "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "video/x-matroska": "mkv", "audio/mpeg": "mp3", "audio/x-wav": "wav", "text/html": "html" };
    return known[type] ?? "";
}

// --- what is in a folder ------------------------------------------------------------
let looking = null;
async function look(folder) {
    looking?.cancel();
    const stop = looking = new Gio.Cancellable();
    const ask = asks[0];
    if (!ask)
        return;
    const about = { list: folder, name: place(folder).name, up: up(folder) }, reading = read(folder, ask, stop);
    if (await Promise.race([reading, wait(1500)]) === undefined && !stop.is_cancelled())
        say({ ...about, files: [], slow: true });
    const found = await reading;
    if (!stop.is_cancelled())
        say({ ...about, ...found });
}
async function read(folder, ask, stop) {
    const filter = ask.kind === "open" ? ask.filters[ask.filter] : null;
    const found = [];
    try {
        const all = await later(Gio.File.new_for_path(folder), "enumerate_children_async",
            "standard::name,standard::display-name,standard::type,standard::is-hidden,standard::is-backup,standard::fast-content-type,time::modified",
            Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, stop);
        for (;;) {
            const some = await later(all, "next_files_async", 200, GLib.PRIORITY_DEFAULT, stop);
            if (some.length === 0)
                break;
            for (const one of some) {
                const inside = one.get_file_type() === Gio.FileType.DIRECTORY;
                const type = one.get_attribute_string("standard::fast-content-type") ?? "";
                if (one.get_is_hidden() || one.get_is_backup() || !inside && (ask.kind !== "open" || !places.fits(filter, one.get_name(), type, Gio.content_type_is_mime_type)))
                    continue;
                found.push({ path: GLib.build_filenamev([folder, one.get_name()]), name: one.get_display_name(), folder: inside,
                    kind: inside ? "folder" : places.kindOfType(type), changed: one.get_modification_date_time()?.to_unix() ?? 0 });
            }
        }
        all.close(null);
    } catch (error) {
        return { files: [], wrong: error.message };
    }
    return { files: places.order(found).slice(0, MOST), more: Math.max(0, found.length - MOST) };
}
// Not out of a drive or your own folder, where there is nothing of yours.
function up(folder) {
    return folder === HOME || folder === "/" || mounts().some(one => one.folder === folder) ? "" : GLib.path_get_dirname(folder);
}

// --- what a file looks like -------------------------------------------------------------
// The small pictures are the ones Files uses too, and GNOME's own program makes
// them, locked away from everything else.
let maker = null;
try {
    const { default: GnomeDesktop } = await import("gi://GnomeDesktop?version=4.0");
    maker = GnomeDesktop.DesktopThumbnailFactory.new(GnomeDesktop.DesktopThumbnailSize.LARGE);
} catch {
    printerr("small pictures of videos can't be made here");
}
let waiting = [];
let busy = 0;
let seen = 0;
const known = new Map();                // path, when it was changed: what we found
async function about(paths) {
    const now = ++seen, left = await Promise.all(paths.map(async path => await told(path) ? "" : path));
    if (now !== seen)
        return;                         // somebody has moved on
    waiting = left.filter(path => path !== "");
    while (busy < 2 && waiting.length > 0)
        next();
}
async function told(path) {
    const found = known.get(path);
    if (!found || found.changed !== await changed(path))
        return false;
    say({ about: path, picture: found.picture, changed: found.changed, seconds: found.seconds });
    return true;
}
const changed = async path => (await knock(path, "time::modified"))?.get_modification_date_time()?.to_unix() ?? 0;
async function next() {
    const path = waiting.shift();
    if (!path)
        return;
    busy++;
    const type = typeOf(path), found = { picture: "", seconds: 0, changed: await changed(path) };
    try {
        // It can change while that goes on. Two at once would write over each other.
        found.picture = await inTurn(path, () => picture(path, type, found.changed));
    } catch {
        // Then it keeps the sign of its kind.
    }
    say({ about: path, picture: found.picture, changed: found.changed, seconds: 0 });
    if (["video", "audio"].includes(places.kindOfType(type)))
        found.seconds = await length(path);
    if (found.seconds > 0)
        say({ about: path, picture: found.picture, changed: found.changed, seconds: found.seconds });
    known.set(path, found);
    busy--;
    next();
}
async function picture(path, type, when) {
    if (!maker)
        return places.kindOfType(type) === "image" ? path : "";
    const uri = GLib.filename_to_uri(path, null);
    const ready = maker.lookup(uri, when);
    if (ready)
        return ready;
    if (!maker.can_thumbnail(uri, type, when))
        return "";
    const made = await later(maker, "generate_thumbnail_async", uri, type, null);
    await later(maker, "save_thumbnail_async", made, uri, when, null);
    return maker.lookup(uri, when) ?? "";
}

// Asked of lengths.js, which only runs while a panel is open.
let measure = null;
const measuring = new Map();
function length(path) {
    if (!measure) {
        const run = Gio.Subprocess.new(["gjs", "-m", here.get_child("lengths.js").get_path()],
            Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        const lines = new Gio.DataInputStream({ base_stream: run.get_stdout_pipe() });
        measure = { run, to: run.get_stdin_pipe() };
        (async () => {
            for (;;) {
                const [line] = await later(lines, "read_line_async", GLib.PRIORITY_DEFAULT, null);
                if (line === null)
                    break;
                const { path: of, seconds } = JSON.parse(new TextDecoder().decode(line));
                measuring.get(of)?.(seconds);
            }
        })().catch(() => {}).finally(() => {
            // It stopped, or a file was too much for it. Nobody waits for ever.
            if (measure?.run === run)
                measure = null;
            for (const done of [...measuring.values()])
                done(0);
        });
    }
    return new Promise(done => {
        measuring.set(path, seconds => {
            measuring.delete(path);
            done(seconds);
        });
        try {
            measure.to.write_all(`${path}\n`, null);
        } catch {
            measuring.get(path)(0);
        }
    });
}
function rest() {
    seen++;
    waiting = [];
    looking?.cancel();
    measure?.run.force_exit();
    measure = null;
}

// --- what the panel says ------------------------------------------------------------------
const find = id => asks.find(one => one.id === id);
const orders = {
    project: key => project = key,
    look: folder => look(folder),
    about: paths => about(paths),
    cancel: id => find(id) && finish(find(id), 1, {}),
    filter: (number, all) => {
        asks[0].filter = number;
        look(all.in);
    },
    make: async (name, all) => {
        const called = places.fileName(name, ""), folder = GLib.build_filenamev([all.in, called]);
        // If there is one already, that is the one.
        if (called !== "")
            await later(Gio.File.new_for_path(folder), "make_directory_async", GLib.PRIORITY_DEFAULT, null).catch(() => null);
        if (called !== "" && await isFolder(folder))
            say({ there: folder });
        else
            say({ wrong: "folder" });
    },
    answer: async (id, all) => {
        const ask = find(id);
        if (!ask || all.files.length === 0)
            return;
        // Files an app wants to put somewhere keep their names. None is replaced.
        answer(ask, ask.names ? await Promise.all(ask.names.map(name => free(all.files[0], name))) : all.files, all.choices);
    },
    // One file for an app that wants one. Only the engine knows where the mouse is.
    drop: async (id, all) => {
        const [found] = (await later(Gio.DBus.session, "call", "org.gnome.Shell", "/io/github/stoneharborent/Miracle/Pictures",
            "io.github.stoneharborent.Miracle.Pictures", "Under", null, null, Gio.DBusCallFlags.NO_AUTO_START, 2000, null)).deepUnpack();
        const { app, held } = JSON.parse(found), ask = find(id);
        if (ask?.kind === "open" && !held && app.toLowerCase() === all.app.toLowerCase())
            answer(ask, ask.show.many ? all.files : all.files.slice(0, 1), all.choices);
    },
    save: async (id, all) => {
        const name = places.fileName(all.name, all.end ?? "");
        if (name === "")
            return;
        const file = GLib.build_filenamev([all.folder, name]), there = await knock(file), folder = there?.get_file_type() === Gio.FileType.DIRECTORY;
        const ask = find(id);
        if (!ask)
            return;                     // closed before the drive was awake
        if (folder || there && !all.sure)
            say({ taken: file, folder });
        else
            answer(ask, [file], all.choices);
    },
};
async function free(folder, name) {
    const { name: first, end } = places.split(name, []);
    let file = GLib.build_filenamev([folder, name]);
    for (let n = 2; await knock(file); n++)
        file = GLib.build_filenamev([folder, `${first} ${n}${end && `.${end}`}`]);
    return file;
}

async function follow(line) {
    const all = JSON.parse(new TextDecoder().decode(line));
    const what = Object.keys(orders).find(name => name in all);
    await orders[what](all[what], all);
}
const input = new Gio.DataInputStream({ base_stream: Gio.File.new_for_path("/dev/stdin").read(null) });
async function hear() {
    for (;;) {
        const [line] = await later(input, "read_line_async", GLib.PRIORITY_DEFAULT, null);
        if (line === null)
            break;
        // What comes next doesn't wait for this one: its drive may be asleep.
        follow(line).catch(error => printerr(`${error.message}\n${error.stack}`));
    }
    loop.quit();
}

const door = Gio.DBusExportedObject.wrapJSObject(DOOR, {
    OpenFileAsync: (values, invocation) => begin(values[4].directory?.deepUnpack() ? "folder" : "open", values, invocation),
    SaveFileAsync: (values, invocation) => begin("save", values, invocation),
    SaveFilesAsync: (values, invocation) => begin("folder", values, invocation),
});
door.export(Gio.DBus.session, PATH);
Gio.bus_own_name(Gio.BusType.SESSION, NAME, Gio.BusNameOwnerFlags.ALLOW_REPLACEMENT | Gio.BusNameOwnerFlags.REPLACE, null, null,
    () => printerr("another desktop answers the apps that want a file"));
hear().catch(error => {
    printerr(error.message);
    loop.quit();
});
await loop.runAsync();
for (const ask of [...asks])
    finish(ask, 2, {});
rest();
Gio.DBus.session.flush_sync(null);
