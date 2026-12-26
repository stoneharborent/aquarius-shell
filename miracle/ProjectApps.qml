// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// ProjectApps: which apps stand in the bar, in what order
// =============================================================================
// First the project's own apps, open or not. Then anything else that is open,
// in the order it was opened, so no window is ever without its icon.
//
// Every item is { key, name, picture, entry, windows }.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Wayland

import "../services"

Singleton {
    id: root

    // Our own icons, by the name an app goes by. Everything else keeps the icon
    // its maker gave it.
    readonly property var pictures: ({
        "aquarius-editor": "editor",
        "aquarius-writer": "writer",
        "firefox": "web",
        "org.mozilla.firefox": "web",
        "org.gnome.nautilus": "files",
        "org.gnome.settings": "settings"
    })

    function pictureFor(key: string, entry: var, appId: string): string {
        const ours = root.pictures[key];
        return ours ? Qt.resolvedUrl("art/icons/" + ours + ".png") : AppIdentity.iconPath(entry, appId);
    }

    readonly property var items: {
        void DesktopEntries.applications.values.length;

        const open = new Map();
        for (const window of ToplevelManager.toplevels.values) {
            const entry = AppIdentity.lookup(window.appId);
            const key = AppIdentity.keyFor(window.appId || "", entry);
            if (key === "")
                continue;
            if (!open.has(key))
                open.set(key, { entry: entry, appId: window.appId, windows: [] });
            open.get(key).windows.push(window);
        }

        const out = [];
        const add = (key, entry, appId, windows) => out.push({
            key: key,
            name: entry ? entry.name : appId,
            picture: root.pictureFor(key, entry, appId),
            entry: entry,
            windows: windows
        });

        for (const id of Desk.projectApps) {
            const entry = AppIdentity.lookupPinned(id);
            const key = AppIdentity.normaliseId(entry ? entry.id : id);
            const found = open.get(key);
            // An app that is not installed has nothing to open.
            if (!entry && !found || out.some(item => item.key === key))
                continue;
            add(key, entry || found.entry, id, found ? found.windows : []);
            open.delete(key);
        }
        open.forEach((app, key) => add(key, app.entry, app.appId, app.windows));
        return out;
    }
}
