// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Notices: what your apps have to tell you
// =============================================================================
// Takes in every notification, keeps it until you deal with it, and works out
// which project it is about. The newest one shows itself in the bar for a
// moment, unless Quiet is on or you hushed the app in Settings. Then it only waits
// in the list. The one exception is something the computer can't solve without
// you, like an empty battery.
//
// Nothing is ever dropped without a word.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Services.Notifications
import Quickshell.Wayland

import "../components/notifications/progress.js" as Progress
import "../services"
import "desk.js" as DeskFile
import "notices.js" as NoticeText

Singleton {
    id: root

    // [{ id, n, at, project, key, name, picture, entry }]
    property var items: []
    readonly property var groups: NoticeText.byProject(root.items, Projects.all)

    // The one in the bar.
    property var shown: null
    property bool held: false
    signal arrived()

    readonly property bool quiet: FocusState.enabled
    function setQuiet(on: bool): void {
        on ? FocusState.turnOn(0) : FocusState.turnOff();
    }

    function words(text: string): string {
        return NoticeText.plain(text);
    }
    // 0 to 100, or -1 when it is not about something that takes a while.
    function progressOf(n: var): int {
        return n ? Progress.percentOf(n.hints) : -1;
    }

    function take(n: var): void {
        // One that isn't claimed is thrown away.
        n.tracked = true;
        n.closed.connect(() => root.forget(n));
        // An app may change its words later on, "Copying" into "Copied". That is news too,
        // but not each step of something that is still going on.
        const changed = () => {
            const step = root.progressOf(n);
            if (root.items.some(item => item.n === n) && (step < 0 || step >= 100))
                root.put(n, true);
        };
        n.summaryChanged.connect(() => Qt.callLater(changed));
        n.bodyChanged.connect(() => Qt.callLater(changed));
        root.put(n, !n.lastGeneration);
    }
    // Into the list, and into the bar if it is news.
    function put(n: var, news: bool): void {
        const id = n.desktopEntry || n.appName;
        const entry = AppIdentity.lookupPinned(id) || AppIdentity.lookup(id);
        const key = AppIdentity.keyFor(id, entry);
        const item = {
            id: n.id,
            n: n,
            at: Sun.now.getTime(),
            key: key,
            name: entry ? entry.name : n.appName,
            entry: entry,
            picture: root.pictureOf(n, key, entry, id),
            project: NoticeText.projectFor(Projects.all.map(p => ({
                key: p.key, open: p.open, last: p.last,
                windows: key !== "" && Projects.windowsOf(p.key).some(w => AppIdentity.keyFor(w.appId, AppIdentity.lookup(w.appId)) === key),
                // GNOME's Files counts as ours, that stands in the project instead.
                has: p.apps.some(app => DeskFile.same(app, DeskFile.ours(key) || key) || entry !== null && AppIdentity.lookupPinned(app) === entry)
            })))
        };
        root.items = root.items.filter(other => other.id !== n.id).concat([item]);
        const hushed = root.quiet || Desk.hush.some(app => DeskFile.same(app, key));
        if (!news || hushed && n.urgency !== NotificationUrgency.Critical)
            return;
        root.shown = item;
        // Its time starts now. An urgent one stays until somebody answers it.
        if (moment.running)
            moment.restart();
        root.arrived();
    }
    function forget(n: var): void {
        root.items = root.items.filter(item => item.n !== n);
        if (root.shown && root.shown.n === n)
            root.shown = null;
    }
    function pictureOf(n: var, key: string, entry: var, id: string): string {
        if (n.image)
            return n.image;
        if (entry)
            return ProjectApps.pictureFor(key, entry, id);
        if (n.appIcon.startsWith("/"))
            return "file://" + n.appIcon;
        return n.appIcon ? Quickshell.iconPath(n.appIcon, true) : "";
    }

    // Its window comes to the front, in the project where that is, and what the app
    // wants to happen, happens. The app can't come to the front by itself: the engine
    // only lets it when it can prove that somebody clicked, and Quickshell doesn't
    // pass that proof on.
    function show(item: var): void {
        const n = item.n;
        const stays = n.resident;
        const wish = n.actions.find(action => action.identifier === "default");
        const mine = root.windowsOf(item.key);
        const window = mine.find(one => Projects.ownerOf(one) === item.project) || mine[0];
        const project = window ? Projects.ownerOf(window) : item.project;
        if (project !== "")
            Projects.open(project);
        if (window)
            window.activate();
        else if (item.entry && !wish)
            Start.app(item.entry);
        if (wish) {
            late.expect(item.key, window ? null : item.entry);
            // This puts it away as well.
            wish.invoke();
        } else if (!stays) {
            root.clear(item);
        }
        Panels.close();
    }
    function windowsOf(key: string): var {
        return key === "" ? [] : ToplevelManager.toplevels.values.filter(window => AppIdentity.keyFor(window.appId || "", AppIdentity.lookup(window.appId)) === key);
    }
    // A window that opens because of that click comes to the front too. An app that has
    // no window, and doesn't open one, is started. A click always does something.
    Timer {
        id: late

        property var before: []
        property string key: ""
        property var entry: null
        property int turns: 0

        function expect(key: string, entry: var): void {
            late.before = ToplevelManager.toplevels.values.slice();
            late.key = key;
            late.entry = entry;
            late.turns = 0;
            late.restart();
        }
        interval: 250
        repeat: true
        onTriggered: {
            const fresh = ToplevelManager.toplevels.values.filter(window => !late.before.includes(window));
            late.turns++;
            if (fresh.length > 0) {
                fresh[fresh.length - 1].activate();
                late.stop();
            } else if (late.turns === 12) {
                if (late.entry && root.windowsOf(late.key).length === 0)
                    Start.app(late.entry);
                late.stop();
            }
        }
    }
    function clear(item: var): void {
        item.n.dismiss();
    }
    function clearAll(): void {
        for (const item of root.items.slice())
            root.clear(item);
    }

    function when(item: var): string {
        const then = new Date(item.at), today = new Date(Sun.now);
        const days = Math.round((today.setHours(0, 0, 0, 0) - new Date(then).setHours(0, 0, 0, 0)) / 86400000);
        return days <= 0 ? Qt.formatTime(then, "h:mm AP").split(" ")[0] : days === 1 ? qsTr("Yesterday") : Qt.formatDate(then, "ddd");
    }

    Timer {
        id: moment
        interval: 6000
        running: root.shown !== null && !root.held && root.shown.n.urgency !== NotificationUrgency.Critical
        onTriggered: root.shown = null
    }

    NotificationServer {
        keepOnReload: true
        persistenceSupported: true
        actionsSupported: true
        bodySupported: true
        bodyMarkupSupported: false
        bodyHyperlinksSupported: false
        bodyImagesSupported: false
        imageSupported: true
        onNotification: notification => root.take(notification)
    }
}
