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
//     "place": [34.05, -118.24],             only if the time zone isn't enough
//     "project": "short-film",               the one that is open
//     "projects": {
//       "short-film": {
//         "name": "Short film",
//         "apps": ["aquarius-editor", "firefox", "org.gnome.Nautilus"]
//       }
//     }
//   }
//
// Making and renaming projects has not been designed yet. Until then this file
// is the only way.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io

import "accent.js" as AccentMath

Singleton {
    id: root

    property var saved: ({})

    readonly property string look: ["light", "dark"].includes(root.saved.look) ? root.saved.look : "sun"
    readonly property string accent: AccentMath.chosen(root.saved.accent)
    readonly property var place: {
        const p = root.saved.place;
        return Array.isArray(p) && p.length === 2 && p.every(n => typeof n === "number") ? p : null;
    }

    readonly property var project: {
        const all = root.saved.projects;
        return all && typeof all === "object" && all[root.saved.project] || ({});
    }
    readonly property string projectName: typeof root.project.name === "string" && root.project.name !== ""
        ? root.project.name : qsTr("My project")
    readonly property var projectApps: Array.isArray(root.project.apps)
        ? root.project.apps.filter(a => typeof a === "string")
        : ["org.gnome.Nautilus", "org.mozilla.firefox"]

    function read(text: string): void {
        try {
            const found = JSON.parse(text);
            root.saved = found && typeof found === "object" ? found : {};
        } catch (error) {
            // Keep what we had: a file being saved is empty for a moment.
            console.warn("desktop.json could not be read:", error.message);
        }
    }

    FileView {
        id: file
        path: (Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config") + "/miracleos/desktop.json"
        printErrors: false
        watchChanges: true
        onFileChanged: file.reload()
        onLoaded: root.read(file.text())
    }
}
