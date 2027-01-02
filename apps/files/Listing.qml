// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Listing: what is in one folder, for as long as a window shows it
// =============================================================================
// The grid and the list need one of these, and columns one for every folder on the
// way. It asks the helper for the files, hears what changes, and puts them in order.
// =============================================================================
import QtQuick

import "plan.js" as Plan

Item {
    id: root

    required property string folder

    property var all: []
    property bool ready: false
    property string wrong: ""
    property int odd: 0                     // names that can't be read
    property bool away: false               // the folder itself is only in Miracle Drive

    // How somebody wants to see this folder.
    readonly property var look: Memory.viewOf(root.folder)
    readonly property string by: root.look.by
    readonly property bool turned: root.look.turned

    // The longest first needs the length of everything in the folder.
    property int lengths: 0
    Timer { interval: 1000; repeat: true; running: root.by === "length"; onTriggered: root.lengths = Worker.told }
    readonly property bool measures: root.by === "length" && root.ready
    onMeasuresChanged: if (root.measures) root.all.filter(file => file.kind === "video" || file.kind === "audio").forEach(file => Worker.want(file))

    readonly property var files: {
        void root.lengths;
        return Plan.order(Memory.hidden ? root.all : root.all.filter(file => !file.hidden), root.by, root.turned, file => (Worker.facts[file.path] || Worker.nothing).seconds);
    }
    readonly property var paths: root.files.map(file => file.path)

    // Before the helper is awake nobody has to ask: it says when it is.
    function ask(): void {
        if (Worker.awake)
            Worker.tell({ look: root.folder });
    }
    // Some places far away don't tell when something changes there.
    function readAgain(): void {
        Worker.tell({ leave: root.folder });
        root.ask();
    }
    Component.onCompleted: root.ask()
    Component.onDestruction: Worker.tell({ leave: root.folder })

    Connections {
        target: Worker
        function onBegan(): void { root.ask(); }
        function onListed(folder: string, files: var, said: var): void {
            if (folder !== root.folder)
                return;
            root.all = files;
            root.wrong = said.wrong || "";
            root.odd = said.odd || 0;
            root.away = !!said.away;
            root.ready = !said.more;
        }
        function onChanged(folder: string, files: var, gone: var): void {
            if (folder !== root.folder)
                return;
            const all = new Map(root.all.map(file => [file.path, file]));
            gone.forEach(path => all.delete(path));
            files.forEach(file => all.set(file.path, file));
            root.all = [...all.values()];
        }
    }
}
