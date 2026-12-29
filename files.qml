// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// files.qml: Files, the file manager of MiracleOS
// =============================================================================
// A program of its own beside the desktop (miracle.qml). It is here at the top,
// because Quickshell only loads what lies under its first file.
//
//   qs -p files.qml                                  a window
//   qs -p files.qml ipc call files open FOLDER       one more, in the running one
//
// session/gnome/miracleos-files does the right one of the two. Files goes away
// with its last window, once everything has been copied.
// =============================================================================
//@ pragma AppId miracleos-files
//@ pragma Env MIRACLE_APP=files
import QtQuick

import Quickshell
import Quickshell.Io

import "apps/files"
import "apps/files/plan.js" as Plan
import "miracle"

ShellRoot {
    id: root

    // Nothing starts over by itself here: something may be being copied.
    settings.watchFiles: false

    // Every window: { id, start, choose }.
    property var windows: []
    property int count: 0
    property var shown: ({})
    // The one somebody is busy in, or was last.
    property int front: 0
    readonly property var frontWindow: root.shown[root.front] || Object.values(root.shown).pop() || null

    function open(start: string, choose: string): void {
        root.count++;
        root.windows = root.windows.concat([{ id: root.count, start: start, choose: choose }]);
    }
    function close(id: int): void {
        root.windows = root.windows.filter(one => one.id !== id);
    }
    // A path or an address, and whether it has to be chosen in its folder.
    function openAt(where: string, choose: bool): void {
        const path = where.startsWith("file://") ? decodeURIComponent(where.slice(7)) : where;
        if (choose && path !== "")
            root.open(Plan.parentOf(path), path);
        else
            root.open(path, "");
    }
    Component.onCompleted: root.openAt(Quickshell.env("MIRACLE_OPEN") || "", !!Quickshell.env("MIRACLE_CHOOSE"))

    readonly property bool idle: root.count > 0 && root.windows.length === 0 && !Worker.busy && !Ask.shown
    onIdleChanged: if (root.idle) end.restart()
    Timer { id: end; interval: 400; onTriggered: if (root.idle) Qt.quit() }

    Variants {
        model: root.windows
        FilesWindow {
            id: window
            required property var modelData
            readonly property bool front: root.front === window.modelData.id
            start: window.modelData.start
            choose: window.modelData.choose
            onLeft: root.close(window.modelData.id)
            onAnother: folder => root.open(folder, "")
            onActiveChanged: if (window.active) root.front = window.modelData.id
            readonly property bool active: window.view.Window.active
            Component.onCompleted: {
                root.shown = Object.assign({}, root.shown, { [window.modelData.id]: window });
                root.front = window.modelData.id;
            }
            Component.onDestruction: {
                const rest = Object.assign({}, root.shown);
                delete rest[window.modelData.id];
                root.shown = rest;
            }
        }
    }
    Questions { front: root.frontWindow }

    IpcHandler {
        target: "files"

        function open(where: string): void { root.openAt(where, false); }
        // Its folder, with this one chosen in it.
        function reveal(where: string): void { root.openAt(where, true); }
        // What the front window believes right now, for the checks and for bug reports.
        function status(): string {
            const view = root.frontWindow ? root.frontWindow.view : null;
            return JSON.stringify(!view ? { windows: 0, jobs: Worker.jobs.map(job => [job.kind, job.state]), asks: Ask.open ? Ask.about.title : "" } : {
                windows: root.windows.length,
                title: view.title,
                folder: view.folder,
                way: view.way.map(one => one.name),
                ready: view.ready,
                wrong: view.wrong,
                list: view.look.list,
                shape: view.shape,
                // What stands in each column: its folder, how many files, and where the way goes on.
                columns: view.beside ? view.line.map((folder, at) => ({ folder: folder, files: view.listings[folder].files.length, own: folder === view.folder, next: folder === view.folder ? view.into : view.line[at + 1] || "" })) : [],
                order: view.look.by,
                names: view.files.slice(0, 60).map(file => file.name),
                chosen: view.picked.map(file => file.name),
                details: view.told,
                far: Math.round(view.here().far),
                pictures: view.files.filter(file => !file.writing && Worker.fact(file.path).picture !== "" && Worker.fact(file.path).changed === file.changed).length,
                lengths: view.files.map(file => Worker.fact(file.path).seconds).filter(seconds => seconds > 0),
                project: view.projectName,
                rows: view.projectRows.map(row => [row.name, row.count]),
                drives: Worker.places.drives.map(drive => Words.drive(drive)),
                bin: Worker.places.bin,
                // Miracle Drive: its rows at the left, and where the files stand that aren't simply here.
                cloud: [Worker.cloud.state].concat(Worker.cloud.rows.map(row => [row.name, row.here ? "here" : "away", row.mark ? row.mark.state : ""])),
                marks: view.files.map(file => [file.name, Worker.markOf(file)?.state ?? ""]).filter(one => one[1] !== ""),
                searching: view.searching,
                renaming: view.renaming,
                menu: root.frontWindow.frame.menuTexts,
                note: view.note.text,
                asks: Ask.open ? Ask.about.title : "",
                jobs: Worker.jobs.map(job => [job.kind, job.state]),
                past: Worker.past
            });
        }
    }
}
