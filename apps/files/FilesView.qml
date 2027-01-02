// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FilesView: places on the left, what is in them, and the details on the right
// =============================================================================
// This is the one that knows: which folder is open, what is chosen in it, and all
// that can be done with it. The parts around it only show that and tell what
// somebody does. Picked by Royce as "Files 1: Places on the left", round 10.
//
// A window belongs to the project it was opened in, and stays there. The folders
// of that project come first in the column on the left.
//
// `folder` is always the one that somebody works in. The grid and the list show only
// that one. In columns the folders that lead to it stand before it, and a folder that
// is chosen in it is open behind it: `into`.
// =============================================================================
import QtQuick

import Quickshell

import "../../miracle"
import "plan.js" as Plan

FocusScope {
    id: root

    required property var window
    property string project: ""

    signal another(string folder)

    // Has the keyboard while no field has it. A scope can't take it by itself: it hands it
    // on to whatever had it last. The keys go up from here, to Keys.onPressed below.
    Item { id: hands; focus: true }
    function takeKeys(): void { hands.forceActiveFocus(); }

    // --- the project ------------------------------------------------------------------
    readonly property var own: (Desk.saved.projects || {})[root.project] || {}
    readonly property string projectName: root.own.name || qsTr("My project")
    readonly property string projectFolder: typeof root.own.folder === "string" ? root.own.folder : ""
    property var projectRows: []
    property string projectWrong: ""
    property string inside: ""
    onProjectFolderChanged: root.lookInside()
    function lookInside(): void {
        if (root.inside !== "")
            Worker.tell({ outside: root.inside });
        root.inside = root.projectFolder;
        root.projectRows = [];
        root.projectWrong = "";
        if (root.inside !== "")
            Worker.tell({ inside: root.inside });
    }

    // --- where it is --------------------------------------------------------------------
    property string folder: ""
    property var behind: []
    property var ahead: []
    readonly property bool bin: root.folder.startsWith("trash:")
    // One place isn't a folder: where somebody signs in to Miracle Drive, and says what of it
    // stays here (CloudPage.qml).
    readonly property string cloudPage: "cloud:///"
    readonly property bool isPage: root.folder === root.cloudPage
    onIsPageChanged: if (!root.isPage) root.takeKeys()
    // To where somebody was before.
    function leavePage(): void {
        if (root.behind.length > 0)
            root.back();
        else
            root.show(root.places.home, null);
    }
    readonly property var places: Worker.places
    // Everything the way to a folder can begin at, with the name it has here.
    readonly property var known: [
        { name: qsTr("Trash"), folder: "trash:///" }, { name: qsTr("Miracle Drive"), folder: root.cloudPage }, { name: qsTr("Home"), folder: root.places.home },
        { name: qsTr("Documents"), folder: root.places.own.documents }, { name: qsTr("Downloads"), folder: root.places.own.downloads }
    ].concat(root.places.drives.map(drive => ({ name: Words.drive(drive), folder: drive.folder })),
        [{ name: qsTr("Miracle Drive"), folder: Worker.cloud.root }], Worker.cloud.rows.map(row => ({ name: row.name, folder: row.path })),
        Memory.pins.map(path => ({ name: Plan.nameOf(path), folder: path })),
        root.projectFolder ? [{ name: root.projectName, folder: root.projectFolder }] : [],
        root.projectRows.map(row => ({ name: row.name, folder: row.path }))).filter(one => one.folder)
    // The folder that is seen, down to the last column. What is new goes there.
    readonly property string where: root.into || root.folder
    readonly property var way: root.where === "" ? [] : Plan.trail(root.where, root.known)
    readonly property string title: root.way.length === 0 ? qsTr("Files") : root.way[root.way.length - 1].name || qsTr("This computer")
    // The place at the left that it belongs to.
    readonly property string place: root.columns ? root.base : root.way.length > 0 ? root.way[0].folder : ""

    property bool begins: false
    function begin(folder: string, file: string): void {
        root.columns = Memory.columns;
        root.lookInside();
        if (folder !== "")
            root.show(folder, { hope: file ? [file] : [] });
        else if (root.projectFolder !== "")
            root.begins = true;             // until its folders are counted
        else
            root.show(root.places.home, null);
    }
    Timer { interval: 900; running: root.begins && Worker.awake; onTriggered: root.beginAt("") }
    function beginAt(folder: string): void {
        if (!root.begins)
            return;
        root.begins = false;
        root.show(folder || root.places.home, null);
    }

    function here(): var {
        return { base: root.columns ? root.base : "", folder: root.folder, chosen: root.chosen, at: root.at, far: middle.item ? middle.item.gone() : 0 };
    }
    function go(folder: string): void {
        if (folder === root.where && (!root.columns || root.base === root.baseFor(folder)) && !root.searching)
            return;
        root.leaves(root.here());
        root.show(folder, null);
    }
    // Somebody can come back to it.
    function leaves(from: var): void {
        root.behind = root.behind.concat([from]).slice(-60);
        root.ahead = [];
    }
    function back(): void {
        const to = root.behind[root.behind.length - 1];
        if (!to)
            return;
        root.ahead = root.ahead.concat([root.here()]);
        root.behind = root.behind.slice(0, -1);
        root.show(to.folder, to);
    }
    function forward(): void {
        const to = root.ahead[root.ahead.length - 1];
        if (!to)
            return;
        root.behind = root.behind.concat([root.here()]);
        root.ahead = root.ahead.slice(0, -1);
        root.show(to.folder, to);
    }
    function up(): void {
        if (root.bin && Plan.nameOf(root.folder) === "trash:" || root.isPage || root.folder === "/")
            return;
        const from = root.folder;
        if (root.beside) {
            // At the first column, one more comes before it.
            if (from === root.base) {
                root.leaves(root.here());
                root.base = Plan.parentOf(from);
            }
            root.turnTo(Plan.parentOf(from), [from]);
            return;
        }
        root.go(Plan.parentOf(root.folder));
        root.hope = [from];
    }

    // --- how it is shown --------------------------------------------------------------------
    // The grid and the list belong to a folder. Columns show several folders, so they belong
    // to the window, and a new window begins the way the last one was.
    property bool columns: false
    readonly property string shape: root.columns ? "columns" : root.look.list ? "list" : "grid"
    function turn(shape: string): void {
        if (shape === root.shape)
            return;
        if (shape === "columns") {
            root.base = root.place;
        } else {
            root.dive();
            root.change({ list: shape === "list" });
        }
        root.columns = shape === "columns";
        Memory.set("columns", root.columns);
    }

    // What was found stands in a list, also in a window with columns.
    readonly property bool beside: root.columns && !root.searching && !root.isPage
    property string base: ""                // the folder in the first column
    // For one that somebody goes to: its place at the left, or it stays as it is if the way
    // to it can be seen already.
    function baseFor(folder: string): string {
        const place = Plan.trail(folder, root.known)[0].folder;
        return root.columns && root.base !== "" && place !== folder && Plan.isInside(folder, root.base) ? root.base : place;
    }
    readonly property string into: {
        if (!root.beside || root.bin || root.framing || root.chosen.length !== 1)
            return "";
        // Until the folder it lies in has been read, a column stays only if it was there.
        const path = root.chosen[0];
        return (root.ready ? root.picked.length === 1 && root.picked[0].folder : !!root.listings[path]) ? path : "";
    }
    // Another column is the one that somebody works in now.
    function turnTo(folder: string, chosen: var): void {
        root.renaming = "";
        root.typed = "";
        root.then = null;
        root.hope = [];
        root.folder = folder;
        root.chosen = chosen;
        root.from = root.at = chosen[0] || "";
    }
    // The one with this folder, because something in it was clicked. The way on from there
    // stays open as long as nothing else is chosen.
    function reach(folder: string): void {
        const at = root.line.indexOf(folder);
        if (root.beside && at >= 0 && folder !== root.folder)
            root.turnTo(folder, root.line.slice(at + 1, at + 2));
    }
    // The last one.
    function dive(): void {
        if (root.into !== "")
            root.turnTo(root.into, []);
    }
    // One further with the keys, to the first thing in it. In an empty one there is none.
    function enter(): void {
        const next = root.listings[root.into];
        if (!next || next.ready && next.paths.length === 0)
            return;
        root.dive();
        root.then = { top: true };
        root.settle();
    }
    // Held over a folder with files at the mouse: it opens.
    function unfold(file: var): void {
        if (!root.beside) {
            root.go(file.path);
            return;
        }
        root.reach(Plan.parentOf(file.path));
        root.pick(file.path, "only");
    }

    // --- what is in it --------------------------------------------------------------------
    // Every folder that is open: { path: Listing }. `wished` changes several times while
    // somebody goes somewhere, and only what it is in the end is opened and shown.
    property var listings: ({})
    property var line: []                   // the folders in the columns, or only the one
    readonly property var wished: root.folder === "" || root.isPage ? [] : root.beside ? Plan.columns(root.base, root.folder, root.into) : [root.folder]
    onWishedChanged: Qt.callLater(root.arrange)
    function arrange(): void {
        const before = root.listings, now = {};
        root.wished.forEach(path => now[path] = before[path] || listing.createObject(root, { folder: path }));
        root.listings = now;
        root.line = root.wished;
        Object.keys(before).filter(path => !now[path]).forEach(path => before[path].destroy());
    }
    Component { id: listing; Listing {} }
    readonly property var nothing: ({ all: [], files: [], paths: [], ready: false, wrong: "", odd: 0, away: false, look: ({}) })

    readonly property var listed: root.listings[root.folder] || root.nothing
    readonly property var last: root.listings[root.where] || root.nothing
    readonly property var all: root.listed.all
    readonly property bool ready: root.listed.ready
    readonly property string wrong: root.last.wrong
    property var then: null                 // what to go back to, once it is here
    property var hope: []                   // to be chosen as soon as it is there
    readonly property var look: Memory.viewOf(root.where)
    function change(look: var): void { Memory.setView(root.where, look); }

    readonly property var files: root.searching && root.wish !== "" ? root.results : root.listed.files
    readonly property var paths: root.files.map(file => file.path)
    onPathsChanged: root.settle()
    onReadyChanged: root.settle()
    function settle(): void {
        if (!root.ready)
            return;
        const now = new Set(root.paths), then = root.then;
        if (root.chosen.some(path => !now.has(path)))
            root.chosen = root.chosen.filter(path => now.has(path));
        root.then = null;
        if (then && then.top && root.chosen.length === 0 && root.paths.length > 0) {
            root.pick(root.paths[0], "only");
            Qt.callLater(root.reveal);
        }
        if (then && then.far !== undefined)
            Qt.callLater(() => { if (middle.item) middle.item.goTo(then.far); });
        const come = root.hope.filter(path => now.has(path));
        if (come.length === 0)
            return;
        root.hope = [];
        root.chosen = come;
        root.from = root.at = come[0];
        // The view hears of them a moment later.
        Qt.callLater(root.revealAll);
        if (root.renames === come[0])
            root.rename();
        root.renames = "";
    }

    function show(folder: string, then: var): void {
        root.searching = false;
        root.renaming = "";
        root.base = then && then.base || root.baseFor(folder);
        root.then = then;
        root.hope = then && then.hope || [];
        root.folder = folder;
        root.chosen = then && then.chosen || [];
        root.from = root.at = then && then.at || "";
        root.settle();
    }
    Component.onDestruction: {
        root.unpeek();
        if (root.inside !== "")
            Worker.tell({ outside: root.inside });
    }

    Connections {
        target: Worker
        function onBegan(): void {
            if (root.inside !== "")
                Worker.tell({ inside: root.inside });
        }
        // Nobody stays in a folder of the card that they have just ejected.
        function onUnplug(drive: var): void {
            const there = path => drive.folder !== "" && Plan.isInside(path, drive.folder);
            const next = root.projectRows.map(row => row.path).find(path => !there(path));
            if (there(root.folder))
                root.go(next || root.places.home);
        }
        function onListed(folder: string, files: var, said: var): void {
            // Somebody asked for a file: then its folder, with the file chosen.
            if (said.wrong === "file" && folder === root.folder)
                root.show(Plan.parentOf(folder), { hope: [folder] });
            // A folder on the way is gone. The columns before it are still there.
            if (said.wrong === "gone" && root.beside && folder !== root.base && Plan.isInside(root.folder, folder))
                root.turnTo(Plan.parentOf(folder), []);
        }
        function onCounted(folder: string, rows: var, wrong: string): void {
            if (folder !== root.inside)
                return;
            root.projectRows = rows;
            root.projectWrong = wrong;
            root.beginAt(wrong ? "" : rows.length > 0 ? rows[0].path : folder);
        }
        function onFound(text: string, folder: string, files: var, done: bool): void {
            if (!root.searching || text !== root.wish || folder !== root.folder)
                return;
            root.results = root.anew ? files : root.results.concat(files);
            root.anew = false;
            root.finding = !done;
        }
        function onMade(path: string, tag: int): void {
            if (tag !== root.tag)
                return;
            if (root.gives) {
                // A folder for the project, with the usual ones in it.
                root.gives = false;
                Memory.keepFolder(root.project, path);
                root.go(path);
                return;
            }
            root.renames = path;
            root.waitFor([path]);
        }
        function onRenamed(from: string, to: string, tag: int): void {
            if (tag === root.tag)
                root.waitFor([to]);
            if (Memory.pins.includes(from)) {
                Memory.pin(from, false);
                Memory.pin(to, true);
            }
            if (from === root.projectFolder && root.window.front)
                Memory.keepFolder(root.project, to);
        }
        function onTaken(name: string, tag: int): void {
            if (tag === root.tag)
                root.say(Words.wrongName("taken", name), "", null);
        }
        function onUnseen(path: string, why: string): void {
            const file = root.picked[0];
            if (path !== root.peeks.path || !file || file.path !== path)
                return;
            if (why === "far")
                root.say(qsTr("Your Drive can't be reached right now."), "", null);
            else
                root.say((why === "large" ? qsTr("%1 is too large to look at from here.") : qsTr("No app here can play %1 from your Drive.")).arg(Words.called([file])), qsTr("Bring it here"), () => root.keep([file], true, false));
        }
        function onStepped(way: string, tag: int): void {
            const path = root.peeks.path;
            if (tag !== root.peeks.tag || !root.paths.includes(path))
                return;
            // Somebody may have clicked on another one here in the meantime.
            root.pick(path, "only");
            if (way === "open") {
                root.open(root.picked);
            } else if (way === "rename") {
                root.rename();
            } else if (way === "trash") {
                root.trash();
            } else {
                // Left and right are the one before and the one after, also in columns.
                root.move(root.beside ? { left: "up", right: "down" }[way] || way : way, false);
                if (root.at !== path)
                    root.glance(root.picked[0], true);
            }
        }
        function onEnded(job: var): void {
            // What was put here, or came back, is chosen: so it can be seen between the
            // others. In columns that is only so in the last one, or the folders behind it
            // would close while somebody still takes things out of them.
            const come = job.made && root.window.front ? job.made.filter(path => Plan.parentOf(path) === root.where) : [];
            if (come.length > 0) {
                root.dive();
                root.waitFor(come);
            }
            // What was found may be gone now, or have another name.
            if (root.searching && root.wish !== "" && job.kind !== "copy") {
                root.anew = true;
                root.find();
            }
        }
    }
    function readAgain(): void { Object.values(root.listings).forEach(one => one.readAgain()); }
    function waitFor(paths: var): void {
        root.hope = paths;
        root.settle();
    }

    // --- looking for a name ----------------------------------------------------------------
    property bool searching: false
    property string wish: ""
    property var results: []
    property bool finding: false
    property bool anew: false               // what comes now takes the place of the old results
    signal seeking()
    function seek(): void {
        if (root.isPage)
            return;
        root.dive();
        root.searching = true;
        root.seeking();
    }
    function search(text: string): void {
        root.wish = text.trim();
        root.results = [];
        root.anew = false;
        root.find();
    }
    function find(): void {
        root.finding = root.wish !== "";
        Worker.tell({ find: root.wish, in: root.folder, hidden: Memory.hidden });
    }
    onSearchingChanged: {
        root.search("");
        if (root.searching)
            return;
        root.takeKeys();
        // What was found and chosen can be seen between the others now.
        Qt.callLater(root.revealAll);
    }

    // --- what is chosen ------------------------------------------------------------------------
    property var chosen: []
    property string from: ""                // where a row with Shift begins
    property string at: ""                  // where the arrow keys are
    readonly property var isChosen: {
        const out = {};
        root.chosen.forEach(path => out[path] = true);
        return out;
    }
    readonly property var picked: root.files.filter(file => root.isChosen[file.path])
    readonly property int atRow: root.paths.indexOf(root.at)
    readonly property bool several: root.picked.length > 1
    property bool framing: false            // the mouse pulls a frame over some of them

    function pick(path: string, how: string): void {
        const now = Plan.pick(root.paths, root.chosen, root.from, path, how);
        root.from = now.from;
        root.at = path;
        root.chosen = now.chosen;
    }
    function tapped(file: var, count: int, modifiers: int): void {
        root.takeKeys();
        const plain = !(modifiers & (Qt.ControlModifier | Qt.ShiftModifier)), from = root.here(), where = root.where;
        root.reach(Plan.parentOf(file.path));
        if (count === 2 && plain)
            root.open([file]);
        else if (count === 1 || !plain)
            root.pick(file.path, modifiers & Qt.ControlModifier ? "also" : modifiers & Qt.ShiftModifier ? "until" : "only");
        // In columns that can already lead somewhere else.
        if (root.beside && root.where !== where)
            root.leaves(from);
    }
    function none(): void {
        root.takeKeys();
        root.chosen = [];
    }
    function reveal(): void {
        const row = root.atRow;
        if (row >= 0 && middle.item)
            middle.item.reveal(row);
    }
    // As many of the chosen ones as there is room for, and the one it is at for sure.
    function revealAll(): void {
        for (let row = root.paths.length - 1; row >= 0; row--) {
            if (!root.isChosen[root.paths[row]])
                continue;
            if (middle.item)
                middle.item.reveal(row);
            break;
        }
        root.reveal();
    }
    function move(way: string, add: bool): void {
        if (root.beside && way === "right") {
            root.enter();
            return;
        }
        if (root.beside && way === "left") {
            if (root.folder !== root.base)
                root.turnTo(Plan.parentOf(root.folder), [root.folder]);
            root.reveal();
            return;
        }
        const to = Plan.step(root.atRow, way, middle.item.across, root.files.length, middle.item.page());
        if (to < 0)
            return;
        root.pick(root.paths[to], add ? "until" : "only");
        root.reveal();
    }
    // Typing a name goes there.
    property string typed: ""
    Timer { id: typing; interval: 900; onTriggered: root.typed = "" }
    function type(text: string): void {
        root.typed += text;
        typing.restart();
        const to = Plan.jump(root.files.map(file => file.name), root.typed, root.atRow);
        if (to >= 0) {
            root.pick(root.paths[to], "only");
            root.reveal();
        }
    }

    // --- everything that can be done ---------------------------------------------------------------
    property int tag: 0
    property bool gives: false
    property string renames: ""             // the new folder that gets its name at once
    property string renaming: ""
    readonly property bool writes: !root.bin && !root.isPage && root.wrong === ""

    function real(files: var): var { return files.map(file => file.real || file.path); }
    function open(files: var): void {
        const folder = files.find(file => file.folder);
        if (root.bin && files.length > 0)
            root.window.ask({ picture: root.icon, title: qsTr("%1 is in the Trash").arg(Words.called(files)), about: qsTr("Bring it back first, and then you can open it."),
                yes: qsTr("Bring it back"), does: () => Worker.tell({ bring: files.map(file => file.path) }) });
        else if (folder && folder.path === root.into)
            root.dive();
        else if (folder)
            root.go(folder.path);
        else if (files.length > 0)
            root.openAll(files);
    }
    // A clip that isn't here plays from Miracle Drive at once. Anything else comes first, and
    // then it opens.
    function openAll(files: var): void {
        const here = files.filter(file => !file.away), away = files.filter(file => file.away);
        if (here.length > 0)
            Worker.tell({ open: here.map(file => file.path), app: "" });
        if (files.length === 1 && away.length === 1 && ["video", "audio"].includes(files[0].kind))
            root.glance(files[0], false);
        else if (away.length > 0)
            root.keep(away, true, true);
    }
    // Whether it lies on this computer, or only in Miracle Drive.
    function keep(files: var, here: bool, opens: bool): void {
        Worker.tell({ keep: files.map(file => ({ path: file.path, id: file.id })), here: here, opens: opens });
    }
    function keepRows(files: var): var {
        if (files.length === 0 || ["away", "moving"].includes(Worker.cloud.state) || !files.every(file => file.away || Worker.holds(file.path) && file.path !== Worker.cloud.root))
            return [];
        const can = Plan.choicesFor(files.map(file => file.mark || Worker.markOf(file)));
        return [can.bring ? { text: files.length === 1 ? qsTr("Bring it here") : qsTr("Bring them here"), does: () => root.keep(files, true, false) } : undefined,
            can.let ? { text: qsTr("Only in your Drive"), does: () => root.keep(files, false, false) } : undefined].filter(row => row);
    }
    function goIn(): void { root.into !== "" ? root.enter() : root.open(root.picked); }
    readonly property string icon: Qt.resolvedUrl("../../miracle/art/icons/files.png")
    function openWith(id: string): void { Worker.tell({ open: root.real(root.picked), app: id }); }
    // The quick look stands in a window of its own. With the arrows it goes through
    // the files here, so every time it has to be known which one it shows.
    property var peeks: ({ tag: 0, path: "" })
    function peek(): void { root.glance(root.picked[0], false); }
    function glance(file: var, stays: bool): void {
        // Of a folder that isn't here there is nothing to see.
        if (!file || file.away && file.folder)
            return;
        root.peeks = { tag: Worker.tag(), path: file.path };
        Worker.tell(Object.assign({ peek: file.real || file.path, stays: stays, tag: root.peeks.tag }, file.away ? { id: file.id, version: file.version, size: file.size } : {}));
    }
    // With a click in this window it would only stand behind it.
    readonly property bool awake: root.Window.active
    onAwakeChanged: if (root.awake) root.unpeek()
    function unpeek(): void {
        if (root.peeks.path !== "")
            Worker.tell({ unpeek: true });
    }
    function copy(cut: bool): void {
        if (root.picked.length === 0)
            return;
        Memory.copy(root.picked.map(file => file.path), cut);
        root.say(cut ? qsTr("Paste it where %1 should go.").arg(Words.called(root.picked)) : qsTr("%1 can be pasted now.").arg(Words.called(root.picked)), "", null);
    }
    function paste(): void {
        const files = Memory.pasted();
        if (files.length === 0 || !root.writes)
            return;
        root.searching = false;
        root.say("", "", null);
        root.dive();
        Worker.tell({ [Memory.cut ? "move" : "copy"]: files, to: root.folder, twin: Words.twin });
        if (Memory.cut)
            Memory.copy([], false);
    }
    // Let go with the mouse. The helper copies between drives and moves on the same one.
    function dropped(paths: var, folder: string, action: int): void {
        if (folder.startsWith("trash:")) {
            Worker.tell({ trash: paths });
            return;
        }
        const copying = action === Qt.CopyAction, files = Plan.goingTo(paths, folder, copying);
        if (files.length > 0)
            Worker.tell({ [copying ? "copy" : "drop"]: files, to: folder, twin: Words.twin });
    }
    function twin(): void {
        if (root.picked.length > 0 && root.writes)
            Worker.tell({ copy: root.picked.map(file => file.path), to: root.folder, twin: Words.twin });
    }
    function trash(): void {
        if (root.bin)
            root.erase();
        else if (root.picked.length > 0)
            Worker.tell({ trash: root.picked.map(file => file.path) });
    }
    function erase(): void {
        const files = root.picked, some = files.length > 1, shared = files.some(file => file.away || Worker.holds(file.path));
        if (files.length > 0)
            root.window.ask({ picture: root.icon, title: qsTr("Delete %1 for good?").arg(Words.called(files)), about: !shared ? qsTr("This can't be undone.")
                    : some ? qsTr("They go from all of your devices, and this can't be undone.") : qsTr("It goes from all of your devices, and this can't be undone."), no: some ? qsTr("Keep them") : qsTr("Keep it"), yes: qsTr("Delete"),
                does: () => Worker.tell({ "delete": files.map(file => file.path) }) });
    }
    function emptyBin(): void {
        const many = root.places.bin;
        if (many > 0)
            root.window.ask({ picture: root.icon, title: qsTr("Empty the Trash?"), about: qsTr("%1 will be gone for good.").arg(Words.many(many, "things")), no: qsTr("Keep it"), yes: qsTr("Empty it"),
                does: () => Worker.tell({ empty: true }) });
    }
    function newFolder(): void {
        if (!root.writes)
            return;
        root.searching = false;
        root.dive();
        root.tag = Worker.tag();
        Worker.tell({ make: qsTr("New folder"), in: root.folder, tag: root.tag });
    }
    function rename(): void {
        if (root.picked.length !== 1 || root.bin)
            return;
        root.at = root.picked[0].path;
        root.reveal();
        root.renaming = root.at;
    }
    // Says whether the field may close.
    function renameTo(file: var, name: string): bool {
        const text = name.trim();
        if (root.renaming !== file.path || text === file.name) {
            root.renaming = "";
            return true;
        }
        const wrong = Plan.wrongName(text, root.all.some(one => one.path !== file.path && one.name === text));
        if (wrong !== "") {
            root.say(Words.wrongName(wrong, text), "", null);
            return false;
        }
        root.renaming = "";
        root.tag = Worker.tag();
        Worker.tell({ rename: file.path, name: text, tag: root.tag });
        return true;
    }
    function zip(): void {
        const files = root.picked;
        if (files.length > 0 && root.writes)
            Worker.tell({ zip: files.map(file => file.path), in: root.folder, name: files.length === 1 ? files[0].name.slice(0, Plan.wordsOf(files[0].name, files[0].folder)) : root.title });
    }
    function bring(): void {
        if (root.picked.length > 0)
            Worker.tell({ bring: root.picked.map(file => file.path) });
    }
    function undo(): void { root.goBack("undo"); }
    function redo(): void { root.goBack("redo"); }
    function goBack(way: string): void {
        if (!Worker.past[way] || Worker.busy)
            return;
        root.say("", "", null);
        Worker.tell({ back: way });
    }

    // --- a folder for the project ---------------------------------------------------------------------
    readonly property string projectHome: {
        const apps = Array.isArray(root.own.apps) ? root.own.apps.join(" ") : "";
        return (/editor|obs/i.test(apps) ? root.places.own.videos : root.places.own.documents) || root.places.home;
    }
    function giveNew(): void {
        root.gives = true;
        root.tag = Worker.tag();
        const name = Plan.nameOnDrive(root.projectName);
        Worker.tell({ makeAll: root.projectHome + "/" + name, names: [qsTr("Footage"), qsTr("Sound"), qsTr("Scripts"), qsTr("Exports")], tag: root.tag });
    }
    function give(folder: string): void {
        Memory.keepFolder(root.project, folder);
        root.say(qsTr("“%1” is the folder of %2 now.").arg(Plan.nameOf(folder)).arg(root.projectName), "", null);
    }

    // --- the menus --------------------------------------------------------------------------------------
    // The list of apps comes a moment later, and then the open menu changes.
    property var apps: ({})
    readonly property var first: root.picked.length > 0 && !root.picked[0].folder ? root.picked[0] : null
    onFirstChanged: ask.restart()
    Timer { id: ask; interval: 60; onTriggered: if (root.first && root.apps.apps !== root.first.path) Worker.tell({ apps: root.first.path, real: root.first.real }) }
    Connections {
        target: Worker
        function onOffered(path: string, apps: var): void {
            if (root.first && path === root.first.path)
                root.apps = apps;
        }
    }
    readonly property var offer: root.first && root.apps.apps === root.first.path ? root.apps : { all: [], more: [], first: null, usual: "", type: "" }

    function appRows(does: var): var {
        const row = app => ({ text: app.name, on: app.id === root.offer.usual, does: () => does(app) });
        return [...root.offer.all.map(row), null, ...root.offer.more.slice(0, 16).map(row)];
    }
    function orderRows(): var {
        const row = (by, text) => ({ text: text, on: root.look.by === by, does: () => root.change({ by: by, turned: false }) });
        return [row("name", qsTr("By name")), row("new", qsTr("Newest first")), row("size", qsTr("Largest first")), row("length", qsTr("Longest first")), row("kind", qsTr("By kind")),
            null, { text: qsTr("The other way round"), on: root.look.turned, does: () => root.change({ turned: !root.look.turned }) }];
    }
    function undoRows(): var {
        const past = Worker.past;
        return [{ text: past.undo ? Words.undoing[past.undo.kind] || qsTr("Undo") : qsTr("Undo"), hint: "Cmd Z", off: !past.undo || Worker.busy, does: () => root.undo() },
            { text: past.redo ? Words.redoing[past.redo.kind] || qsTr("Redo") : qsTr("Redo"), hint: "Shift Cmd Z", off: !past.redo || Worker.busy, does: () => root.redo() }];
    }
    // For whatever is chosen: from the menu under the name, and with the right button.
    function pickedRows(): var {
        const files = root.picked, one = files.length === 1 ? files[0] : null, clips = files.filter(file => file.kind === "video"), here = !files.some(file => file.away), keeps = root.keepRows(files), stays = files.some(file => Worker.needs(file.path));
        if (root.bin)
            return [{ text: qsTr("Bring back"), does: () => root.bring() }, null, { text: qsTr("Delete for good"), hint: "Cmd Backspace", does: () => root.erase() }];
        return [
            { text: qsTr("Open"), hint: "Return", does: () => root.open(files) },
            one && one.folder ? { text: qsTr("Open in a new window"), does: () => root.another(one.path) } : undefined,
            files.some(file => file.folder) || !here ? undefined : { text: qsTr("Open with"), more: () => root.appRows(app => root.openWith(app.id)) },
            one && !one.folder && here ? { text: qsTr("Always open with"), more: () => root.appRows(app => Worker.tell({ always: root.offer.type, app: app.id })) } : undefined,
            { text: qsTr("Quick look"), hint: "Space", off: !one || one.folder && !here, does: () => root.peek() },
            keeps.length > 0 ? null : undefined, ...keeps,
            null,
            { text: qsTr("Copy"), hint: "Cmd C", does: () => root.copy(false) },
            { text: qsTr("Cut"), hint: "Cmd X", off: stays, does: () => root.copy(true) },
            { text: qsTr("Duplicate"), hint: "Cmd D", does: () => root.twin() },
            root.otherDrives.length > 0 ? { text: qsTr("Copy to"), more: root.driveRows(files) } : undefined,
            null,
            { text: qsTr("Rename"), hint: "F2", off: !one || stays, does: () => root.rename() },
            Worker.can.zip && files.some(file => !file.away) ? { text: qsTr("Make a zip"), does: () => root.zip() } : undefined,
            Worker.can.ready && here && clips.length > 0 && clips.length === files.length ? { text: qsTr("Make ready for editing"), does: () => Worker.tell({ tool: "ready", files: clips.map(file => file.path) }) } : undefined,
            one && one.folder ? { text: qsTr("Keep on the left"), on: Memory.pins.includes(one.path), does: () => Memory.pin(one.path, !Memory.pins.includes(one.path)) } : undefined,
            one && one.folder && one.path !== root.projectFolder ? { text: qsTr("Use for %1").arg(root.projectName), does: () => root.give(one.path) } : undefined,
            null,
            { text: files.every(file => file.away) ? qsTr("Delete") : qsTr("Move to the Trash"), hint: "Cmd Backspace", off: stays, does: () => root.trash() }
        ];
    }
    readonly property var otherDrives: root.places.drives.filter(drive => drive.folder && !Plan.isInside(root.folder, drive.folder))
    function driveRows(files: var): var {
        return root.otherDrives.map(drive => ({ text: Words.drive(drive), does: () => Worker.tell({ copy: root.real(files), to: drive.folder }) }));
    }
    function shareRows(): var {
        const files = root.picked;
        return [{ text: qsTr("Copy it"), hint: "Cmd C", does: () => root.copy(false) },
            files.some(file => file.away) ? undefined : { text: qsTr("Copy where it is"), does: () => { Quickshell.clipboardText = root.real(files).join("\n"); root.say(qsTr("Paste it anywhere you can type."), "", null); } },
            root.otherDrives.length > 0 ? null : undefined, ...root.driveRows(files).map(row => Object.assign(row, { text: qsTr("Copy to %1").arg(row.text) }))];
    }
    function plusMenu(): var {
        const files = Memory.pasted();
        return [{ text: qsTr("New folder"), hint: "Shift Cmd N", off: !root.writes, does: () => root.newFolder() },
            { text: qsTr("New window"), hint: "Cmd N", does: () => root.another(root.where) }, null,
            { text: qsTr("Paste"), hint: "Cmd V", off: files.length === 0 || !root.writes, does: () => root.paste() }];
    }
    // On an empty place in a folder.
    function folderMenu(): var {
        return [{ text: qsTr("New folder"), hint: "Shift Cmd N", off: !root.writes, does: () => root.newFolder() },
            { text: qsTr("Paste"), hint: "Cmd V", off: Memory.pasted().length === 0 || !root.writes, does: () => root.paste() }, null,
            { text: qsTr("Choose all"), hint: "Cmd A", off: root.files.length === 0, does: () => root.chosen = root.paths },
            { text: qsTr("Order"), more: root.orderRows() },
            root.folder !== root.projectFolder && root.writes ? { text: qsTr("Use this folder for %1").arg(root.projectName), does: () => root.give(root.folder) } : undefined,
            root.bin ? { text: qsTr("Empty the Trash"), off: root.places.bin < 1, does: () => root.emptyBin() } : undefined];
    }
    function mainMenu(): var {
        const some = root.picked.length > 0;
        return [
            { text: qsTr("New window"), hint: "Cmd N", does: () => root.another(root.where) },
            { text: qsTr("New folder"), hint: "Shift Cmd N", off: !root.writes, does: () => root.newFolder() },
            { text: qsTr("Find"), hint: "Cmd F", off: root.isPage, does: () => root.seek() },
            null, ...root.undoRows(), null,
            { text: some ? Words.called(root.picked) : qsTr("What is chosen"), off: !some, more: some ? root.pickedRows() : [] },
            { text: qsTr("Paste"), hint: "Cmd V", off: Memory.pasted().length === 0 || !root.writes, does: () => root.paste() },
            { text: qsTr("Choose all"), hint: "Cmd A", off: root.files.length === 0, does: () => root.chosen = root.paths },
            null,
            { text: qsTr("Order"), more: root.orderRows() },
            { text: qsTr("View"), more: [
                { text: qsTr("Grid"), hint: "Cmd 1", on: root.shape === "grid", does: () => root.turn("grid") },
                { text: qsTr("List"), hint: "Cmd 2", on: root.shape === "list", does: () => root.turn("list") },
                { text: qsTr("Columns"), hint: "Cmd 3", on: root.shape === "columns", does: () => root.turn("columns") }, null,
                { text: qsTr("Details"), hint: "Cmd I", on: Memory.details, does: () => Memory.set("details", !Memory.details) },
                { text: qsTr("Hidden files"), hint: "Shift Cmd .", on: Memory.hidden, does: () => Memory.set("hidden", !Memory.hidden) }] },
            { text: qsTr("Go"), more: [
                { text: qsTr("Back"), hint: "Cmd [", off: root.behind.length === 0, does: () => root.back() },
                { text: qsTr("Forward"), hint: "Cmd ]", off: root.ahead.length === 0, does: () => root.forward() },
                { text: qsTr("The folder above"), hint: "Cmd Up", does: () => root.up() }] },
            null,
            { text: qsTr("Close"), hint: "Cmd W", does: () => root.window.left() }
        ];
    }
    function popFile(file: var, item: Item, x: real, y: real): void {
        root.reach(Plan.parentOf(file.path));
        if (!root.isChosen[file.path])
            root.pick(file.path, "only");
        root.window.frame.pop(root.pickedRows(), x, y, item);
    }

    // --- the keys --------------------------------------------------------------------------------------------
    // The keyboard of a Mac says Cmd and means Control here: the system trades them.
    readonly property var ways: ({ [Qt.Key_Left]: "left", [Qt.Key_Right]: "right", [Qt.Key_Up]: "up", [Qt.Key_Down]: "down",
        [Qt.Key_Home]: "first", [Qt.Key_End]: "last", [Qt.Key_PageUp]: "above", [Qt.Key_PageDown]: "below" })
    readonly property var keys: ({
        "Ctrl N": () => root.another(root.where), "Ctrl Shift N": () => root.newFolder(), "Ctrl F": () => root.seek(), "Ctrl W": () => root.window.left(),
        "Ctrl Z": () => root.undo(), "Ctrl Shift Z": () => root.redo(), "Ctrl Y": () => root.redo(),
        "Ctrl C": () => root.copy(false), "Ctrl X": () => root.copy(true), "Ctrl V": () => root.paste(), "Ctrl D": () => root.twin(), "Ctrl A": () => root.chosen = root.paths,
        "Ctrl 1": () => root.turn("grid"), "Ctrl 2": () => root.turn("list"), "Ctrl 3": () => root.turn("columns"), "Ctrl H": () => Memory.set("hidden", !Memory.hidden),
        "Ctrl I": () => Memory.set("details", !Memory.details), "Alt Return": () => Memory.set("details", !Memory.details),
        "Return": () => root.goIn(), "Ctrl O": () => root.goIn(), "Ctrl Down": () => root.goIn(), "Alt Down": () => root.goIn(),
        "Ctrl Up": () => root.up(), "Alt Up": () => root.up(), "Ctrl [": () => root.back(), "Alt Left": () => root.back(), "Ctrl ]": () => root.forward(), "Alt Right": () => root.forward(),
        "Space": () => root.peek(), "F2": () => root.rename(), "Ctrl R": () => root.readAgain(),
        "Delete": () => root.trash(), "Ctrl Backspace": () => root.trash(), "Shift Delete": () => root.erase(), "Ctrl Shift Backspace": () => root.erase(),
        "Escape": () => root.searching ? root.searching = false : root.none(), "F10": () => root.window.frame.openMenu(), "Menu": () => root.window.frame.openMenu()
    })
    readonly property var names: ({ [Qt.Key_Return]: "Return", [Qt.Key_Enter]: "Return", [Qt.Key_Space]: "Space", [Qt.Key_Delete]: "Delete", [Qt.Key_Backspace]: "Backspace", [Qt.Key_Escape]: "Escape",
        [Qt.Key_Left]: "Left", [Qt.Key_Right]: "Right", [Qt.Key_Up]: "Up", [Qt.Key_Down]: "Down", [Qt.Key_F2]: "F2", [Qt.Key_F10]: "F10", [Qt.Key_Menu]: "Menu",
        [Qt.Key_BracketLeft]: "[", [Qt.Key_BracketRight]: "]" })
    Keys.onPressed: event => {
        const ctrl = event.modifiers & Qt.ControlModifier, alt = event.modifiers & Qt.AltModifier, shift = event.modifiers & Qt.ShiftModifier;
        const name = root.names[event.key] || (event.key >= Qt.Key_0 && event.key <= Qt.Key_Z ? String.fromCharCode(event.key) : "");
        const does = root.keys[(ctrl ? "Ctrl " : "") + (alt ? "Alt " : "") + (shift ? "Shift " : "") + name];
        event.accepted = true;
        if (does && !(name === "Space" && root.typed !== ""))
            does();
        else if (root.ways[event.key] && !ctrl && !alt)
            root.move(root.ways[event.key], !!shift);
        else if (!ctrl && !alt && /^[^\x00-\x1f\x7f]+$/.test(event.text))
            root.type(event.text);
        else
            event.accepted = false;
    }

    // --- a line below that says what just happened ---------------------------------------------------------------
    property var note: ({ text: "", more: "", does: null })
    function say(text: string, more: string, does: var): void {
        root.note = { text: text, more: more, does: does };
        quiet.restart();
    }
    Timer { id: quiet; interval: 7000; onTriggered: root.note = { text: "", more: "", does: null } }
    // A long name loses its middle, so that the sentence can be read to its end.
    function fitted(text: string, room: real): string {
        const over = letters.advanceWidth(text) - room;
        return over <= 0 ? text : text.replace(/“([^”]+)”/, (_, name) => "“" + letters.elidedText(name, Qt.ElideMiddle, Math.max(60, letters.advanceWidth(name) - over)) + "”");
    }
    FontMetrics { id: letters; font { family: Look.words; pixelSize: Look.small } }

    // --- what it looks like ------------------------------------------------------------------------------------------
    readonly property bool wide: root.width >= 760 && Memory.details && !root.beside && !root.isPage
    readonly property Load load: cart

    Places {
        id: aside
        width: 220
        height: parent.height
        view: root
    }
    Rectangle { x: 220; width: 1; height: parent.height; color: Look.line }

    Item {
        id: space
        x: 221
        width: root.width - x - (root.wide ? 238 : 0)
        height: parent.height

        Crumbs {
            id: crumbs
            visible: root.searching || !root.columns && root.way.length > 1
            x: 13
            y: 10
            width: parent.width - 26
            view: root
        }
        Loader {
            id: middle
            // Below the files is a line that says something. On the page it is only there when it does.
            anchors { fill: parent; topMargin: crumbs.visible ? 44 : 0; bottomMargin: root.isPage && root.note.text === "" ? 0 : 44 }
            sourceComponent: root.isPage ? page : root.beside ? strip : root.shape === "grid" ? tiles : lines
            // Who goes from one to the other still sees what is chosen.
            onLoaded: root.revealAll()
            // Something that comes from elsewhere can be let go anywhere here.
            Landing { id: anywhere; view: root; wide: true; folder: !root.beside && (root.writes || root.bin) ? root.folder : "" }
        }
        Component { id: tiles; Tiles { view: root } }
        Component { id: lines; Lines { view: root } }
        Component { id: strip; Columns { view: root } }
        Component { id: page; CloudPage { view: root } }

        Rectangle {
            visible: anywhere.over && !root.load.ours
            anchors { fill: middle; margins: 6 }
            radius: 12
            color: "transparent"
            border { width: 2; color: Look.accent }
        }

        Column {
            visible: !root.beside && root.files.length === 0 && (root.ready || root.wrong !== "") && !root.finding
            anchors.centerIn: middle
            width: Math.min(300, parent.width - 40)
            spacing: 12
            Glyph {
                anchors.horizontalCenter: parent.horizontalCenter
                size: 34
                line: 1.2
                name: root.wrong === "closed" ? "lock" : root.searching ? "search" : root.bin ? "tray" : "folder"
                color: Look.quiet
            }
            Text {
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
                text: root.searching && root.wrong === "" ? qsTr("Nothing here is called that.") : Words.nothingIn(root.wrong, root.bin)
                color: Look.quiet
                font { family: Look.words; pixelSize: 15 }
            }
        }

        Rectangle { visible: root.beside; anchors { top: middle.bottom; left: parent.left; right: parent.right } height: 1; color: Look.line }

        // How much it is, or for a moment what just happened.
        Row {
            anchors { left: parent.left; leftMargin: 19; right: parent.right; rightMargin: 16; bottom: parent.bottom; bottomMargin: 16 }
            height: 20
            spacing: 10
            Text {
                readonly property real room: parent.width - (more.visible ? more.width + 10 : 0)
                width: Math.min(implicitWidth, room)
                elide: Text.ElideRight
                textFormat: Text.PlainText
                text: root.fitted(root.note.text, room) || (root.isPage ? "" : root.searching && root.wish !== "" ? (root.finding ? qsTr("Looking for “%1”").arg(root.wish) : qsTr("%1 found").arg(Words.many(root.files.length, Plan.wordFor(root.files))))
                    : root.several ? qsTr("%1 chosen").arg(Words.together(root.picked)) : Words.inside(root.into !== "" ? root.last.files : root.files))
                    + (root.note.text || root.last.odd === 0 ? "" : ", " + qsTr("%1 with a name that can't be read").arg(root.last.odd))
                color: root.note.text ? Look.ink : Look.quiet
                font { family: Look.words; pixelSize: Look.small }
            }
            Text {
                id: more
                visible: root.note.more !== ""
                text: root.note.more
                color: Look.accent
                font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
                Accessible.role: Accessible.Button
                Accessible.name: text
                Accessible.onPressAction: root.note.does()
                MouseArea {
                    anchors { fill: parent; margins: -6 }
                    cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        const does = root.note.does;
                        root.note = { text: "", more: "", does: null };
                        does();
                    }
                }
            }
        }
    }

    Rectangle { visible: root.wide; x: root.width - 238; width: 1; height: parent.height; color: Look.line }
    // What stands about it right now, wherever that is.
    readonly property var told: (root.beside ? middle.item?.told : panel.item?.rows) ?? []
    Loader {
        id: panel
        active: root.wide
        x: root.width - 220
        width: 204
        height: parent.height
        sourceComponent: Details { view: root }
    }
    Load { id: cart; view: root }
}
