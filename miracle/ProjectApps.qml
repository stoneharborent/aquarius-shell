// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// ProjectApps: which apps stand in the bar, in what order
// =============================================================================
// First the project's own apps, open or not. Then anything else that is open in it,
// in the order it was opened, so no window is ever without its icon.
//
// Every item is { key, name, picture, entry, windows, own }. `own` says that it
// belongs to the project.
//
// `others` is what the list behind the plus shows: every app on this computer
// that is not in the project.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Wayland

import "../services"
import "desk.js" as DeskFile

Singleton {
    id: root

    // Our own icons, by the name an app goes by. Everything else keeps the icon
    // its maker gave it.
    readonly property var pictures: ({
        "aquarius-editor": "editor",
        "aquarius-writer": "writer",
        "firefox": "web",
        "org.mozilla.firefox": "web",
        "miracleos-files": "files",
        "org.gnome.nautilus": "files",
        "miracleos-settings": "settings",
        "org.gnome.settings": "settings",
        "org.gnome.calculator": "calculator",
        "org.gnome.calendar": "calendar",
        "org.gnome.clocks": "clock",
        "org.gnome.loupe": "photos",
        "org.gnome.ptyxis": "terminal",
        "org.gnome.console": "terminal"
    })

    // The quick look stands in front of the app that asked for it, until the next key.
    // It is no app of its own.
    readonly property string quickLook: "org.gnome.nautiluspreviewer"

    function pictureFor(key: string, entry: var, appId: string): string {
        const ours = root.pictures[key];
        return ours ? Qt.resolvedUrl("art/icons/" + ours + ".png") : AppIdentity.iconPath(entry, appId);
    }

    // For every project that a screen shows: { project: items }.
    readonly property var shown: {
        void DesktopEntries.applications.values.length;
        const out = {};
        Projects.all.filter(p => p.open).forEach(p => out[p.key] = root.itemsFor(p));
        return out;
    }
    function itemsOf(project: var): var {
        return root.shown[project.key] || [];
    }
    // In the project somebody is busy in.
    readonly property var items: root.itemsOf(Projects.current)

    function itemsFor(project: var): var {
        const open = new Map();
        for (const window of Projects.windowsOf(project.key)) {
            const entry = AppIdentity.lookup(window.appId);
            const key = AppIdentity.keyFor(window.appId || "", entry);
            if (key === "" || key === root.quickLook)
                continue;
            if (!open.has(key))
                open.set(key, { entry: entry, appId: window.appId, windows: [] });
            open.get(key).windows.push(window);
        }

        const out = [];
        const add = (key, entry, appId, windows, own) => out.push({
            key: key,
            name: entry ? entry.name : appId,
            picture: root.pictureFor(key, entry, appId),
            entry: entry,
            windows: windows,
            own: own
        });

        for (const id of project.apps) {
            const entry = AppIdentity.lookupPinned(id);
            const key = AppIdentity.normaliseId(entry ? entry.id : id);
            const found = open.get(key);
            // An app that is not installed has nothing to open.
            if (!entry && !found || out.some(item => item.key === key))
                continue;
            add(key, entry || found.entry, id, found ? found.windows : [], true);
            open.delete(key);
        }
        open.forEach((app, key) => add(key, app.entry, app.appId, app.windows, false));
        return out;
    }

    function choice(entry: var): var {
        const key = AppIdentity.normaliseId(entry.id);
        return { key: key, name: entry.name, picture: root.pictureFor(key, entry, entry.id), entry: entry };
    }

    function nameOf(id: string): string {
        const entry = AppIdentity.lookupPinned(id);
        return AppIdentity.displayName(entry, id);
    }
    // The icons of these apps, without the ones that are not installed.
    function picturesOf(ids: var): var {
        return ids.map(id => {
            const entry = AppIdentity.lookupPinned(id);
            return entry ? root.pictureFor(AppIdentity.normaliseId(entry.id), entry, id) : "";
        }).filter(picture => picture !== "");
    }

    // Only worked out while the list is open.
    function everyApp(): var {
        const seen = new Set();
        return DesktopEntries.applications.values
            .filter(entry => entry && !entry.noDisplay && entry.name)
            .map(entry => root.choice(entry))
            .filter(app => !DeskFile.ours(app.key) && !seen.has(app.key) && seen.add(app.key))
            .sort((a, b) => a.name.localeCompare(b.name));
    }
    function isOwn(key: string): bool {
        return Projects.current.apps.some(id => DeskFile.same(id, key));
    }

    // The app in front is the one that was used last.
    readonly property string front: {
        const app = Object.values(root.shown).reduce((all, items) => all.concat(items), []).find(item => item.windows.some(w => w.activated));
        return app ? app.key : "";
    }
    onFrontChanged: Desk.use(root.front)
}
