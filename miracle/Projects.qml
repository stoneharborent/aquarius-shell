// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Projects: every project, and which windows belong to which
// =============================================================================
// A window belongs to the project that was open when it appeared. Going to
// another project hides the windows of this one and brings back the other's, in
// the state they were left in: one that you had hidden yourself stays hidden.
//
// The window engine knows nothing about projects. It is only asked to hide and
// show windows, which is something every engine can do.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Wayland

import "../services"
import "desk.js" as DeskFile

Singleton {
    id: root

    readonly property var all: DeskFile.projectList(Desk.saved).map(p => Object.assign(p, {
        name: p.name || qsTr("My project")
    }))
    readonly property var current: root.all.find(p => p.open)
    readonly property var shown: root.all.filter(p => !p.away)
    readonly property var away: root.all.filter(p => p.away)

    // What you can start from. The first app of each group that is installed is
    // the one that comes along.
    readonly property var kinds: [
        { name: qsTr("Film"), about: qsTr("Script, footage and the cut"), wall: "edge", picture: "edge-kind",
            apps: [root.writer, root.editor, root.files, root.recorder] },
        { name: qsTr("Video"), about: qsTr("For your channel"), wall: "clouds", picture: "clouds-evening",
            apps: [root.editor, root.files, root.recorder, root.web] },
        { name: qsTr("Writing"), about: qsTr("A novel or a screenplay"), wall: "silk", picture: "silk-night",
            apps: [root.writer, root.notes, root.files] },
        { name: qsTr("Empty"), about: qsTr("You add everything yourself"), wall: "clouds", picture: "clouds-night", apps: [] }
    ]
    readonly property var writer: ["miracle-writer", "aquarius-writer"]
    readonly property var editor: ["miracle-editor", "aquarius-editor"]
    readonly property var files: ["org.gnome.Nautilus"]
    readonly property var web: ["org.mozilla.firefox", "firefox"]
    readonly property var recorder: ["com.obsproject.Studio"]
    readonly property var notes: ["org.gnome.TextEditor"]

    function appsFor(kind: var): var {
        return kind.apps.map(group => group.find(id => DesktopEntries.byId(id))).filter(id => id);
    }

    // --- whose window is it ----------------------------------------------------
    // Lists of [window, project] and of the windows hidden by us. Windows can't
    // be used as names in an ordinary object.
    property var owners: []
    property var hidden: []

    function ownerOf(window: var): string {
        const found = root.owners.find(pair => pair[0] === window);
        return found ? found[1] : root.current.key;
    }
    function windowsOf(key: string): var {
        return ToplevelManager.toplevels.values.filter(window => root.ownerOf(window) === key);
    }

    function look(): void {
        const open = ToplevelManager.toplevels.values;
        const known = root.owners.filter(pair => open.includes(pair[0]));
        for (const window of open)
            if (!known.some(pair => pair[0] === window))
                known.push([window, root.current.key]);
        root.owners = known;
        root.hidden = root.hidden.filter(window => open.includes(window));
    }
    Component.onCompleted: root.look()
    Connections {
        target: ToplevelManager.toplevels
        function onValuesChanged(): void { root.look(); }
    }

    // Hides and shows what has to be, after the open project has changed.
    function arrange(): void {
        const here = root.current.key;
        const hidden = root.hidden.slice();
        for (const window of ToplevelManager.toplevels.values) {
            const mine = root.ownerOf(window) === here, at = hidden.indexOf(window);
            if (mine && at >= 0) {
                hidden.splice(at, 1);
                window.minimized = false;
            } else if (!mine && at < 0 && !window.minimized) {
                hidden.push(window);
                window.minimized = true;
            }
        }
        root.hidden = hidden;
    }
    // Fetches a window from whichever project it is in, and puts it in front.
    function bring(window: var): void {
        root.owners = root.owners.filter(pair => pair[0] !== window).concat([[window, root.current.key]]);
        root.hidden = root.hidden.filter(one => one !== window);
        window.minimized = false;
        window.activate();
    }
    // A window of a project that is gone comes along to the one that is open.
    function change(saved: var): void {
        Desk.save(saved);
        const keys = root.all.map(p => p.key);
        root.owners = root.owners.map(pair => keys.includes(pair[1]) ? pair : [pair[0], root.current.key]);
        root.arrange();
    }

    // --- what a person can do --------------------------------------------------
    function open(key: string): void {
        if (key !== root.current.key)
            root.change(DeskFile.goTo(Desk.saved, key, Date.now()));
    }
    function make(kind: var, name: string): void {
        root.change(DeskFile.addProject(Desk.saved, name.trim() || kind.name, root.appsFor(kind), kind.wall, Date.now()));
    }
    function rename(key: string, name: string): void {
        if (name.trim() !== "")
            root.change(DeskFile.changeProject(Desk.saved, key, p => p.name = name.trim()));
    }
    function setWall(key: string, wall: string): void {
        root.change(DeskFile.changeProject(Desk.saved, key, p => p.wall = wall));
    }
    function setApp(key: string, id: string, keep: bool): void {
        root.change(DeskFile.changeProject(Desk.saved, key, p => {
            p.apps = DeskFile.appsOf(p).filter(app => !DeskFile.same(app, id)).concat(keep ? [id] : []);
        }));
    }
    function copy(key: string): void {
        const from = root.all.find(p => p.key === key);
        root.change(DeskFile.copyProject(Desk.saved, key, qsTr("%1, copy").arg(from.name), Date.now()));
    }
    function putAway(key: string): void {
        root.change(DeskFile.putAway(Desk.saved, key));
    }
    function remove(key: string): void {
        root.change(DeskFile.removeProject(Desk.saved, key));
    }

    // --- its picture on the wall -------------------------------------------------
    // Taken as you leave a project, so it shows what you left. { key: picture }
    property var pictures: ({})
    function keepPicture(picture: var): void {
        const all = Object.assign({}, root.pictures);
        all[root.current.key] = picture;
        root.pictures = all;
    }

    function when(project: var): string {
        if (project.open)
            return qsTr("open now");
        if (project.last === 0)
            return "";
        const then = new Date(project.last), now = new Date(Sun.now);
        const days = Math.round((now.setHours(0, 0, 0, 0) - new Date(then).setHours(0, 0, 0, 0)) / 86400000);
        if (days <= 0)
            return then.getHours() < 12 ? qsTr("this morning") : qsTr("today");
        if (days === 1)
            return qsTr("yesterday");
        return Qt.formatDate(then, days < 7 ? "dddd" : "MMMM d");
    }
    function about(project: var): string {
        const count = root.windowsOf(project.key).length;
        const windows = count === 0 ? "" : count === 1 ? qsTr("1 window") : qsTr("%1 windows").arg(count);
        return [windows, root.when(project)].filter(part => part !== "").join(", ");
    }
}
