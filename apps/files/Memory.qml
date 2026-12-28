// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Memory: what Files remembers, and what was copied in it
// =============================================================================
// Kept in ~/.local/state/miracleos/files.json:
//
//   {
//     "views": { "/run/media/me/T7/Footage": { "list": true, "by": "new", "turned": false } },
//     "pins": ["/run/media/me/T7/Fonts"],     folders put in the column on the left
//     "hidden": false, "details": true
//   }
//
// A project's own folder is not here. That one belongs to the project, so it is
// in desktop.json: "folder".
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io

import "../../miracle"
import "../../miracle/desk.js" as DeskFile

Singleton {
    id: root

    property var saved: ({})
    readonly property var pins: Array.isArray(root.saved.pins) ? root.saved.pins.filter(path => typeof path === "string") : []
    readonly property bool hidden: root.saved.hidden === true
    readonly property bool details: root.saved.details !== false

    function set(name: string, value: var): void {
        root.saved = Object.assign({}, root.saved, { [name]: value });
        file.setText(JSON.stringify(root.saved) + "\n");
    }
    // The newest first where things arrive by themselves, else by name.
    function viewOf(folder: string): var {
        const usual = { list: false, by: folder === Worker.places.own.downloads || folder.startsWith("trash:") ? "new" : "name", turned: false };
        return Object.assign(usual, (root.saved.views || {})[folder]);
    }
    function setView(folder: string, changed: var): void {
        const views = Object.assign({}, root.saved.views), now = Object.assign(root.viewOf(folder), changed);
        delete views[folder];               // so that the last ones used stay
        views[folder] = now;
        Object.keys(views).slice(0, -300).forEach(old => delete views[old]);
        root.set("views", views);
    }
    function pin(folder: string, on: bool): void {
        root.set("pins", root.pins.filter(one => one !== folder).concat(on ? [folder] : []));
    }
    function keepFolder(project: string, folder: string): void {
        Desk.save(DeskFile.changeProject(Desk.saved, project, one => one.folder = folder));
    }

    // --- copied, to be pasted ------------------------------------------------------------
    // Other apps get the paths. Something copied in another app since then counts
    // instead of ours, and paths copied there are files here.
    property var copied: []
    property bool cut: false
    property string words: ""
    function copy(paths: var, cut: bool): void {
        root.copied = paths;
        root.cut = cut;
        root.words = paths.join("\n");
        Quickshell.clipboardText = root.words;
    }
    function pasted(): var {
        const text = Quickshell.clipboardText;
        if (root.copied.length > 0 && (text === root.words || text === ""))
            return root.copied;
        const lines = text.split(/\r?\n/).filter(line => line !== "").map(line => line.startsWith("file:///") ? decodeURIComponent(line.slice(7)) : line);
        return lines.length > 0 && lines.length < 2000 && lines.every(line => /^\/[^\0]+$/.test(line)) ? lines : [];
    }

    // What hangs from the mouse right now, if it comes from one of our windows. The helper
    // listens for the Control key as long as that.
    property var carried: []
    readonly property bool carries: root.carried.length > 0
    onCarriesChanged: Worker.tell({ pulled: root.carries })

    FileView {
        id: file
        path: (Quickshell.env("XDG_STATE_HOME") || Quickshell.env("HOME") + "/.local/state") + "/miracleos/files.json"
        blockLoading: true
        printErrors: false
        onLoaded: {
            try {
                const found = JSON.parse(file.text());
                root.saved = DeskFile.isObject(found) ? found : {};
            } catch (error) {
                root.saved = {};            // then every folder looks as it always does
            }
        }
    }
}
