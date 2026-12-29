// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Drive: Miracle Drive, for whoever shows it or changes it
// =============================================================================
// A service of its own keeps somebody's folders the same on all of their devices.
// `there` says whether this computer has that service at all. Everything else comes
// from drive.js, which only runs while a page looks at it: such a page adds one to
// `looks` when it opens, and takes it away again when it closes.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io

import "drive-plan.js" as Plan

Singleton {
    id: root

    // Whether it is there is a question for the disk. "systemctl cat" says yes to any name on
    // Fedora, which has a few lines for all services.
    property bool there: false
    Process {
        // Files finds that out by itself.
        running: !Desk.app && (Settings.open || First.open)
        command: ["sh", "-c", 'for units in /usr/lib /etc "${XDG_CONFIG_HOME:-$HOME/.config}"; do test -e "$units/systemd/user/aquarius-sync.service" && exit; done; '
            + 'test -e "${AQUARIUS_SYNC_RUNTIME:-$XDG_RUNTIME_DIR/aquarius-sync}/control.json"']
        onExited: code => root.there = code === 0
    }

    // --- how it is ---------------------------------------------------------------------
    // What the helper says is described on top of drive.js. `state` is null until it has.
    property var now: ({ state: null })
    property var pictures: ({})
    property var places: []
    // What had to stay although it was let go, by name.
    property var stays: []
    // The last order that failed, and the reason if there is one to tell.
    property string wrong: ""
    property string why: ""
    property int code: 0
    signal did(what: string)
    signal failed(what: string)
    signal planned(plan: var)

    readonly property var place: root.now.place || { path: "", name: "", inside: "", disk: "" }
    readonly property var items: root.now.items || []
    // The disk as it will be, see filled() in drive-plan.js.
    readonly property var bar: root.now.room ? Plan.filled(root.items, root.now.room, root.now.own) : null

    function tell(order: var): void {
        // Whoever only looks around still has to see what went wrong.
        if (!order.places && order.look !== "more") {
            root.wrong = "";
            root.stays = [];
        }
        helper.write(JSON.stringify(order) + "\n");
    }
    function hear(told: var): void {
        if (told.now) {
            root.now = told.now;
        } else if (told.picture) {
            root.pictures = Object.assign({}, root.pictures, { [told.picture]: told.path });
        } else if (told.places) {
            root.places = told.places;
        } else if (told.plan) {
            root.planned(told.plan);
        } else if (told.done) {
            root.stays = told.stays || [];
            root.did(told.done);
        } else if (told.wrong) {
            console.warn("Miracle Drive,", told.wrong + ":", told.why);
            root.why = told.why;
            root.code = told.code;
            root.wrong = told.wrong;
            root.failed(told.wrong);
        }
    }

    // --- the helper -----------------------------------------------------------------------
    // Closing its input ends it, once it has told the service what was switched last. Somebody
    // who comes back before that waits for the next one.
    property int looks: 0
    onLooksChanged: {
        if (root.looks === 0)
            helper.stdinEnabled = false;
        else if (!helper.running)
            root.start();
    }
    function start(): void {
        helper.stdinEnabled = true;
        helper.running = true;
    }
    Process {
        id: helper
        command: ["gjs", "-m", decodeURIComponent(String(Qt.resolvedUrl("drive.js")).replace("file://", ""))]
        stdout: SplitParser { onRead: line => root.hear(JSON.parse(line)) }
        stderr: SplitParser { onRead: line => console.warn("drive.js:", line) }
        onExited: code => {
            again.interval = code === 0 ? 1 : 1000;
            if (root.looks > 0)
                again.start();
        }
    }
    Timer { id: again; onTriggered: if (root.looks > 0) root.start() }
}
