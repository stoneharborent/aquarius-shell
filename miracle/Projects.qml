// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Projects: every project, and which windows belong to which
// =============================================================================
// A window belongs to the project that was open when it appeared. Going to
// another project hides the windows of this one and brings back the other's, in
// the state they were left in: one that you had hidden yourself stays hidden.
//
// Every screen shows a project of its own. A window belongs to the project of the
// screen it is on, so dragging it to the other screen takes it along. Fetching a
// project from the other screen makes the two trade places, windows and all.
//
// The window engine knows nothing about projects. It is only asked to hide and
// show windows, which is something every engine can do, and to put some of them
// on another screen (`Move` in pictures.js of our part inside the engine).
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io
import Quickshell.Wayland

import "../services"
import "desk.js" as DeskFile

Singleton {
    id: root

    // --- which screen shows what -----------------------------------------------
    // When there is no screen at all, Qt makes one up, without a name. A window on that
    // takes the whole engine down. It happens for a blink when a MacBook gives its screen
    // another number of dots, and for longer when somebody pulls out the only cable.
    readonly property var real: Array.from(Quickshell.screens).filter(screen => screen.name !== "")
    readonly property var screens: root.real.map(screen => screen.name)
    readonly property var places: DeskFile.placed(Desk.saved, root.screens)
    // The screen somebody is busy on: a window there is in front, or a panel is open.
    property string busy: ""
    readonly property string here: root.screens.includes(root.busy) ? root.busy : root.screens[0] || ""
    readonly property var hereScreen: root.real.find(screen => screen.name === root.here) || null

    // `open` on one of the screens, `here` on the one somebody is busy on.
    readonly property var all: {
        const shown = Object.values(root.places);
        return DeskFile.projectList(Desk.saved).map(p => Object.assign(p, {
            name: p.name || qsTr("My project"),
            here: root.here === "" ? p.open : p.key === root.places[root.here],
            open: shown.length === 0 ? p.open : shown.includes(p.key)
        }));
    }
    // While a screen is being plugged in or out, for a moment none is.
    readonly property var current: root.all.find(p => p.here) || root.all.find(p => p.open) || root.all[0]
    function whose(screen: var): var {
        const key = screen ? root.places[screen.name] : undefined;
        return root.all.find(p => p.key === key) || root.current;
    }
    function windowOn(window: var, screen: var): bool {
        return root.screens.length < 2 || Array.from(window.screens).some(one => one.name === screen.name);
    }

    // A window that has the whole screen lies over the bar, and over all that stands beside it.
    function isCovered(screen: var): bool {
        return ToplevelManager.toplevels.values.some(window => window.fullscreen && !window.minimized && root.windowOn(window, screen));
    }

    readonly property var front: ToplevelManager.activeToplevel
    onFrontChanged: {
        root.tell("in front", root.front ? root.front.title : "nothing");
        root.lookBusy();
        if (root.front && !root.changing && !sure.running)
            root.before = root.front;
    }
    function lookBusy(): void {
        if (sure.running && root.front === root.before)
            return;
        // While projects change places, or a panel is open, the engine picks
        // another window by itself. That is nobody being busy there.
        const at = root.front && !root.changing && Panels.open === "" ? root.screenOf(root.front) : "";
        if (at === "")
            return;
        root.busy = at;
        root.lately = Object.assign({}, root.lately, { [root.ownerOf(root.front)]: root.front });
    }
    property var lately: ({})           // { project: the window that was last in front }
    Connections {
        target: Panels
        function onScreenChanged(): void { if (Panels.screen) root.busy = Panels.screen.name; }
        function onOpenChanged(): void { if (Panels.open !== "" && Panels.screen) root.busy = Panels.screen.name; }
    }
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
    readonly property var files: ["miracleos-files"]
    readonly property var web: ["miracleos-browser", "org.mozilla.firefox", "firefox"]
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

    // The name of the screen it is on, or "" while it is on none.
    function screenOf(window: var): string {
        const names = Array.from(window.screens).map(screen => screen.name).filter(name => root.screens.includes(name));
        return names.includes(root.here) ? root.here : names[0] || "";
    }
    function ownerOf(window: var): string {
        const found = root.owners.find(pair => pair[0] === window);
        return found ? found[1] : root.places[root.screenOf(window)] || root.current.key;
    }
    function windowsOf(key: string): var {
        return ToplevelManager.toplevels.values.filter(window => root.ownerOf(window) === key);
    }

    function look(): void {
        const open = ToplevelManager.toplevels.values;
        const known = root.owners.filter(pair => open.includes(pair[0]));
        const fresh = open.filter(window => !known.some(pair => pair[0] === window));
        for (const window of fresh)
            known.push([window, root.ownerOf(window)]);
        root.owners = known;
        root.hidden = root.hidden.filter(window => open.includes(window));
        if (fresh.length > 0 && !early.running) {
            born.fresh = born.fresh.concat(fresh);
            born.restart();
        }
    }
    // An app can ask the engine to put its windows back as they were, and the engine still knows
    // that we had hidden one with its project. Then it would open, and nobody would see it. The
    // windows that are there when the desktop itself starts keep what they have.
    Timer { id: early; interval: 5000; running: true }
    Timer {
        id: born
        property var fresh: []
        interval: 300
        onTriggered: {
            born.fresh.filter(window => ToplevelManager.toplevels.values.includes(window)).forEach(window => root.unfold(window));
            born.fresh = [];
        }
    }
    // Not one that is out of the way because its project is. This also works before anybody has
    // clicked anything. activate() does nothing then.
    function unfold(window: var): void {
        if (window.minimized && !root.hidden.includes(window) && Object.values(root.places).includes(root.ownerOf(window)))
            window.minimized = false;
    }
    Component.onCompleted: root.look()
    Connections {
        target: ToplevelManager.toplevels
        function onValuesChanged(): void { root.look(); }
    }

    // One that somebody has moved to another screen belongs to the project there.
    // As long as a part of it is on its own screen it stays.
    function follow(window: var): void {
        if (root.changing || root.screens.length < 2 || window.minimized || root.hidden.includes(window))
            return;
        const there = Array.from(window.screens).map(screen => root.places[screen.name]).filter(key => key);
        if (there.length > 0 && !there.includes(root.ownerOf(window)))
            root.owners = root.owners.map(pair => pair[0] === window ? [window, there[0]] : pair);
    }
    // A moment later, because a screen that is unplugged also moves windows, and
    // sometimes before we hear that it is gone.
    Timer {
        id: moved
        property bool front: false
        interval: 400
        onTriggered: {
            ToplevelManager.toplevels.values.forEach(window => root.follow(window));
            if (moved.front)
                root.lookBusy();
            moved.front = false;
        }
    }
    Instantiator {
        model: ToplevelManager.toplevels
        delegate: Connections {
            required property var modelData
            target: modelData
            function onScreensChanged(): void {
                if (root.changing)
                    return;
                moved.front = moved.front || modelData === root.front;
                moved.restart();
            }
        }
    }

    // --- hiding, showing and moving ----------------------------------------------
    // From the moment projects change places until every window is where it should
    // be. What the engine does with windows meanwhile means nothing.
    property bool changing: false
    property bool twice: false
    Timer {
        id: settled
        interval: 600
        onTriggered: {
            // A busy computer may still be carrying them. Looking now would give
            // every window to the project it is just leaving.
            if (root.tries > 0 && root.astray().some(one => !one.hidden)) {
                root.tries--;
                settled.restart();
                return;
            }
            root.changing = false;
            ToplevelManager.toplevels.values.forEach(window => root.follow(window));
            sure.restart();
            root.stay();
        }
    }
    // What you type goes to the project you went to, not to the other screen.
    function stay(): void {
        const key = root.current.key, isRight = root.windowsOf(key).some(window => window === root.front && !window.minimized);
        const right = isRight || Panels.open !== "" ? undefined : root.latest(key);
        root.tell("stay", key, right ? right.title : "nothing to do");
        if (right)
            right.activate();
    }
    // The window that was last in front there, or else any that can be seen.
    function latest(key: string): var {
        const mine = root.windowsOf(key).filter(window => !window.minimized);
        return mine.find(window => window === root.lately[key]) || mine[0];
    }
    // When a panel is gone, the engine goes back to the window that was in front
    // before it, and that can be after we chose another. So one more look.
    property var before: null
    // For the tests: what happened, and in which order.
    readonly property bool tells: Quickshell.env("MIRACLE_TELL") === "projects"
    function tell(...what): void {
        if (root.tells)
            console.info("projects:", ...what, "| busy on", root.here, root.changing ? "changing" : "", sure.running ? "not sure yet" : "");
    }
    Timer {
        id: sure
        interval: 1200
        onTriggered: {
            sure.stop();
            if (root.front === root.before)
                root.stay();
            else
                root.lookBusy();
            root.before = root.front;
        }
    }
    // A screen was plugged in or out. The engine moves windows first, then we look.
    onScreensChanged: {
        root.changing = true;
        settled.stop();
        moved.stop();
        plugged.restart();
    }
    Timer { id: plugged; interval: 800; onTriggered: root.arrange() }

    // Windows that are on another screen than their project.
    property int tries: 0
    function astray(): var {
        if (root.screens.length < 2)
            return [];
        return ToplevelManager.toplevels.values.map(window => {
            const at = Array.from(window.screens).map(screen => screen.name);
            const right = root.screens.filter(name => root.places[name] === root.ownerOf(window));
            return right.length === 0 || at.some(name => right.includes(name)) ? null
                : { app: window.appId, title: window.title, hidden: window.minimized, to: right.includes(root.here) ? root.here : right[0] };
        }).filter(one => one);
    }
    // Hides what no screen shows, and brings back what one shows again.
    function arrange(): void {
        const shown = Object.values(root.places), hidden = root.hidden.slice();
        for (const window of ToplevelManager.toplevels.values) {
            const owner = root.ownerOf(window);
            if (!shown.includes(owner)) {
                if (!hidden.includes(window) && !window.minimized) {
                    hidden.push(window);
                    window.minimized = true;
                }
            }
        }
        root.hidden = hidden;
        const astray = root.astray();
        root.tries = 8;
        if (astray.length === 0) {
            root.reveal();
        } else if (mover.running) {
            root.twice = true;
        } else {
            root.changing = true;
            settled.stop();
            mover.command = [...root.door, "Move", "s", JSON.stringify(astray)];
            mover.running = true;
        }
    }
    function reveal(): void {
        const shown = Object.values(root.places);
        const back = root.hidden.filter(window => shown.includes(root.ownerOf(window)));
        root.hidden = root.hidden.filter(window => !back.includes(window));
        back.forEach(window => window.minimized = false);
        if (root.changing)
            settled.restart();
    }
    readonly property var door: ["busctl", "--user", "call", "org.gnome.Shell",
        "/io/github/stoneharborent/Miracle/Pictures", "io.github.stoneharborent.Miracle.Pictures"]
    Process {
        id: mover
        onExited: {
            const again = root.twice;
            root.twice = false;
            if (again)
                root.arrange();
            else
                root.reveal();
        }
    }

    // Fetches a window from whichever project it is in, and puts it in front.
    function bring(window: var): void {
        if (!root.places || !Object.values(root.places).includes(root.ownerOf(window))) {
            root.owners = root.owners.filter(pair => pair[0] !== window).concat([[window, root.current.key]]);
            root.arrange();
        }
        root.unfold(window);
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
    // Goes to where it is, or else fetches it to the screen somebody is busy on.
    function open(key: string): void {
        const at = root.screens.find(name => root.places[name] === key);
        if (at === undefined) {
            root.fetch(key);
        } else if (at !== root.here) {
            root.busy = at;
            const window = root.latest(key);
            if (window)
                window.activate();
        }
    }
    // For another program, like the browser: goes there, and has the window of this app in front.
    function visit(key: string, app: string): void {
        if (!root.all.some(p => p.key === key))
            return;
        const mine = root.windowsOf(key).filter(window => window.appId === app);
        const window = mine.find(one => one === root.lately[key]) || mine[0];
        if (window)
            root.lately = Object.assign({}, root.lately, { [key]: window });
        root.open(key);
        if (window)
            root.unfold(window);
        // With a second screen it may still be on its way there, and then stay() does this.
        if (window && !root.changing)
            window.activate();
    }
    // Always to this screen. That is what the wall of projects does.
    function fetch(key: string): void {
        if (key !== root.current.key)
            root.change(DeskFile.goTo(Desk.saved, key, Date.now(), root.here, root.screens));
    }
    function make(kind: var, name: string): void {
        root.change(DeskFile.addProject(Desk.saved, name.trim() || kind.name, root.appsFor(kind), kind.wall, Date.now(), root.here, root.screens));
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
    function keepPicture(key: string, picture: var): void {
        const all = Object.assign({}, root.pictures);
        all[key] = picture;
        root.pictures = all;
    }

    function when(project: var): string {
        if (project.here)
            return qsTr("open now");
        if (project.open)
            return root.screens.length > 2 ? qsTr("on another screen") : qsTr("on your other screen");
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
