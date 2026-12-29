// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Desk: the choices a person has made about their desktop
// =============================================================================
// Read from ~/.config/miracleos/desktop.json, and read again when it changes.
// Without that file, or with a broken one, the desktop simply starts plain.
//
//   {
//     "look": "sun",                         "sun", "light" or "dark"
//     "accent": "#19B5A5",                   the colour of all that stands out
//     "hours": false,                        no time scale on an empty desktop
//     "strong": true, "calm": true,          stronger contrast, less movement
//     "flash": true,                         the bar lights up for a notification
//     "hush": ["firefox"],                   apps that only tell things in the list
//     "place": [34.05, -118.24],             only if the time zone isn't enough
//     "project": "short-film",               the one that is open
//     "screens": {"eDP-1": "short-film"},    what each showed, once there were two
//     "browser": "miracleos-browser",        our browser took Firefox's place, see desk.js
//     "projects": {
//       "short-film": {
//         "name": "Short film",
//         "apps": ["aquarius-editor", "miracleos-browser", "miracleos-files"],
//         "wall": "edge",                    "edge", "clouds" or "silk"
//         "folder": "/run/media/me/T7/Film"   where its files are, see apps/files
//       }
//     }
//   }
//
// Dragging an app into the bar, and all that is done on the wall of projects,
// writes to this file. A file that can't be read
// is never written over: somebody was in the middle of changing it.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io

import "accent.js" as AccentMath
import "desk.js" as DeskFile

Singleton {
    id: root

    // An app of our own (apps/) wears the same clothes, but it isn't the desktop:
    // it doesn't tell the rest of the computer what to look like.
    readonly property bool app: !!Quickshell.env("MIRACLE_APP")

    property var saved: DeskFile.withBrowser({})
    property bool broken: false
    // Whether the file has been looked for, and whether anybody used it yet.
    property bool known: false
    readonly property bool fresh: root.known && !root.broken && DeskFile.isFresh(root.saved)

    readonly property string look: ["light", "dark"].includes(root.saved.look) ? root.saved.look : "sun"
    readonly property string accent: AccentMath.chosen(root.saved.accent)
    readonly property bool strong: root.saved.strong === true
    readonly property bool calm: root.saved.calm === true
    readonly property var hush: Array.isArray(root.saved.hush) ? root.saved.hush : []
    readonly property var place: {
        const p = root.saved.place;
        return Array.isArray(p) && p.length === 2 && p.every(n => typeof n === "number") ? p : null;
    }

    // The apps used lately, the last one first.
    property var used: []

    function save(changed: var): void {
        if (root.broken) {
            console.warn("desktop.json can't be read, so it is left alone");
            return;
        }
        root.saved = changed;
        file.setText(JSON.stringify(changed, null, 2) + "\n");
    }
    function keep(id: string, before: string, project: string): void {
        root.save(DeskFile.keepApp(root.saved, id, before, project));
    }
    function set(name: string, value: var): void {
        root.save(Object.assign({}, root.saved, { [name]: value }));
    }
    function paint(accent: string): void {
        root.set("accent", accent);
    }
    function use(id: string): void {
        if (id === "" || root.used[0] === id)
            return;
        root.used = DeskFile.usedNow(root.used, id);
        usedFile.setText(JSON.stringify(root.used) + "\n");
    }

    // The star at startup and the login screen take the colour from the system.
    function tellStart(): void {
        Quickshell.execDetached(["sh", "-c", 'command -v aq > /dev/null && exec aq accent "$1"', "sh", root.accent]);
    }

    function read(text: string): void {
        try {
            root.saved = DeskFile.withBrowser(JSON.parse(text));
            root.broken = false;
        } catch (error) {
            // Keep what we had: a file being saved is empty for a moment.
            root.broken = true;
            console.warn("desktop.json could not be read:", error.message);
        }
    }

    FileView {
        id: file
        path: (Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config") + "/miracleos/desktop.json"
        printErrors: false
        watchChanges: true
        onFileChanged: file.reload()
        onLoaded: {
            root.read(file.text());
            root.known = true;
        }
        onLoadFailed: root.known = true
    }

    FileView {
        id: usedFile
        path: (Quickshell.env("XDG_STATE_HOME") || Quickshell.env("HOME") + "/.local/state") + "/miracleos/used.json"
        printErrors: false
        onLoaded: {
            try {
                const found = JSON.parse(usedFile.text());
                root.used = Array.isArray(found) ? found.filter(id => typeof id === "string") : [];
            } catch (error) {
                // It fills up again by itself.
                root.used = [];
            }
        }
    }
}
