// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FileAsk: an app wants to open or save a file
// =============================================================================
// files.js hears the apps and looks through the folders. Here is what of that is
// on the screen now, and what a person has chosen. FilePanel.qml shows it.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io
import Quickshell.Wayland

Singleton {
    id: root

    // What the app asks (see files.js). It stays while the panel fades away.
    property var ask: ({ places: [], all: [], filters: [], choices: [] })
    property bool open: false
    property bool shown: false
    property var screen: null
    property string app: ""             // the one that asks
    readonly property bool saving: root.ask.kind === "save"
    readonly property bool wantsFolder: root.ask.kind === "folder"

    // --- where we are ----------------------------------------------------------------
    // The three likely places, and "more" where all the others are. While saving,
    // the folders only show after "Another place".
    property var likely: []
    property int at: 0                  // which of the three, or -1
    property bool more: false           // the list of all places
    property bool away: false           // saving: looking for another place
    property string folder: ""
    property string folderName: ""
    property string up: ""
    property var files: []
    property int unseen: 0                // more than can be shown
    property string wrong: ""
    property bool listed: false         // it has been looked at
    property bool slow: false           // it hasn't answered yet: a drive that wakes up
    readonly property bool inside: !root.more && !root.likely.some(one => one.folder === root.folder)

    // { path: { picture, changed, seconds } }
    property var facts: ({})
    // A film that was exported again has the same address. Qt only looks again if the
    // address says that it is another version.
    function pictureOf(path: string): string {
        const fact = root.facts[path];
        return fact && fact.picture ? "file://" + fact.picture.split("/").map(encodeURIComponent).join("/") + "?" + fact.changed : "";
    }
    property var chosen: []
    readonly property var pictures: root.files.filter(file => root.chosen.includes(file.path))
    property var choices: []
    property int filter: 0
    property string name: ""
    property string end: ""

    function tell(what: var): void {
        maker.write(JSON.stringify(what) + "\n");
    }
    function look(folder: string): void {
        root.more = false;
        root.at = root.likely.findIndex(one => one.folder === folder);
        // What is lit is what counts, also before its drive has answered.
        if (root.at >= 0) {
            root.folder = folder;
            root.folderName = root.likely[root.at].name;
        }
        root.tell({ look: folder });
    }
    function back(): void {
        if (root.up !== "" && !root.ask.all.some(one => one.folder === root.folder))
            root.look(root.up);
        else
            root.more = true;
    }
    function pick(file: var): void {
        if (file.folder)
            root.look(file.path);
        else if (!root.ask.many)
            root.chosen = root.chosen.includes(file.path) ? [] : [file.path];
        else
            root.chosen = root.chosen.includes(file.path) ? root.chosen.filter(path => path !== file.path) : root.chosen.concat([file.path]);
    }
    // The next kind of file the app can use.
    function other(): void {
        if (root.ask.filters.length < 2)
            return;
        root.filter = (root.filter + 1) % root.ask.filters.length;
        root.chosen = [];
        if (root.saving)
            root.end = root.ask.ends[root.filter] || root.end;
        root.tell({ filter: root.filter, in: root.folder });
    }
    function next(choice: var): void {
        const values = choice.values.length > 0 ? choice.values.map(one => one[0]) : ["false", "true"];
        root.choices = root.choices.map(one => one.id !== choice.id ? one
            : Object.assign({}, one, { value: values[(values.indexOf(one.value) + 1) % values.length] }));
    }

    // --- how it ends -----------------------------------------------------------------
    readonly property bool ready: root.saving ? root.name.trim() !== "" : root.wantsFolder ? !root.more : root.chosen.length > 0
    function answer(): void {
        if (!root.open || !root.ready)
            return;
        const choices = root.choices.map(one => [one.id, one.value]);
        if (root.saving)
            root.tell({ save: root.ask.id, folder: root.folder, name: root.name, end: root.end, choices: choices });
        else
            root.tell({ answer: root.ask.id, files: root.wantsFolder ? [root.folder] : root.chosen, choices: choices });
    }
    // Files that were let go somewhere. Only counts on the app that asked.
    function drop(files: var): void {
        if (root.open && root.app !== "" && files.length > 0)
            root.tell({ drop: root.ask.id, app: root.app, files: files.map(file => file.path), choices: root.choices.map(one => [one.id, one.value]) });
    }
    function cancel(): void {
        if (root.open)
            root.tell({ cancel: root.ask.id });
    }

    function begin(ask: var): void {
        root.ask = ask;
        root.likely = ask.places;
        root.at = 0;
        root.more = false;
        root.away = false;
        root.folder = ask.places[0].folder;
        root.files = [];
        root.facts = ({});
        root.listed = false;
        root.chosen = [];
        root.choices = ask.choices;
        root.filter = ask.filter;
        root.name = ask.name;
        root.end = ask.end;
        root.wrong = "";
        root.slow = false;
        const front = ToplevelManager.activeToplevel;
        root.app = front ? front.appId : "";
        root.screen = front && front.screens.length > 0 ? front.screens[0] : Projects.hereScreen;
        Panels.close();
        root.shown = true;
        root.open = true;
    }
    function hear(told: var): void {
        if (told.ask) {
            root.begin(told.ask);
        } else if (told.gone !== undefined) {
            if (told.gone === root.ask.id)
                root.open = false;
        } else if (told.list) {
            root.folder = told.list;
            root.folderName = told.name;
            root.up = told.up;
            root.files = told.files;
            root.listed = true;
            root.unseen = told.more || 0;
            root.wrong = told.wrong || "";
            root.slow = told.slow === true;
            root.chosen = root.chosen.filter(path => told.files.some(file => file.path === path));
        } else if (told.about) {
            root.facts = Object.assign({}, root.facts, { [told.about]: { picture: told.picture, changed: told.changed, seconds: told.seconds } });
        } else if (told.there) {
            root.look(told.there);
        } else if (told.taken) {
            if (told.folder)
                root.wrong = qsTr("There is a folder with that name");
            else
                Ask.sure(root.screen, {
                    glyph: "page",
                    title: qsTr("Replace \u201c%1\u201d?").arg(told.taken.split("/").pop()),
                    about: qsTr("There is already a file with this name in %1. Its contents would be gone.").arg(root.folderName || qsTr("your own folder")),
                    yes: qsTr("Replace it"),
                    no: qsTr("Keep both apart"),
                    keys: false,
                    does: () => root.tell({ save: root.ask.id, folder: root.folder, name: root.name, end: root.end, sure: true, choices: root.choices.map(one => [one.id, one.value]) })
                });
        }
    }

    Process {
        id: maker
        running: true
        command: ["gjs", "-m", decodeURIComponent(String(Qt.resolvedUrl("files.js")).replace("file://", ""))]
        stdinEnabled: true
        onStarted: root.tell({ project: Projects.current.key })
        stdout: SplitParser { onRead: line => root.hear(JSON.parse(line)) }
        onExited: {
            root.open = false;
            again.start();
        }
    }
    Timer { id: again; interval: 3000; onTriggered: maker.running = true }
    readonly property string project: Projects.current.key
    onProjectChanged: if (maker.running) root.tell({ project: root.project })

    Timer {
        interval: Look.glide
        running: !root.open && root.shown
        onTriggered: {
            root.shown = false;
            root.facts = {};
            root.files = [];
        }
    }
}
