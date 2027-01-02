// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// First: the very first start, and everything somebody has chosen in it so far
// =============================================================================
// It opens by itself when nobody has used this desktop yet: there is no
// desktop.json, or one without any project. FirstStart.qml is what you see, and
// first.js changes the computer itself: language, keyboard, clock, accounts.
//
// Every answer counts at once, so you can close the lid halfway. Only the
// account and the first project are made at the very end.
//
// MAKING THE ACCOUNT
//   Somebody who installs MiracleOS over a Fedora they already use has an account,
//   and is only asked what they are called. On a fresh computer the login screen
//   runs this for nobody in particular, and then "You" asks for a password and makes
//   the account. Going on into that account belongs to the login screen, which
//   isn't built yet.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io

import "desk.js" as DeskFile
import "first-plan.js" as Plan

Singleton {
    id: root

    readonly property bool open: Desk.fresh && !Desk.app
    // It fades away before it is gone.
    property bool shown: false
    onOpenChanged: if (root.open) root.shown = true
    Component.onCompleted: root.shown = root.open
    Timer {
        interval: Look.glide * 2
        running: root.shown && !root.open
        onTriggered: root.shown = false
    }

    // Where somebody is stays the same, also if there turns out to be one question more.
    property string at: "language"
    readonly property var steps: Plan.steps(Drive.there && !root.makes)
    readonly property int step: root.steps.indexOf(root.at)
    readonly property var names: root.steps.map(one => ({ language: qsTr("Language"), wifi: qsTr("Wi-Fi"), you: qsTr("You"), color: qsTr("Color"), drive: qsTr("Drive"), project: qsTr("First project"), ready: qsTr("Ready") })[one])
    function next(): void { root.at = root.steps[Math.min(root.steps.length - 1, root.step + 1)]; }
    function back(): void { root.at = root.steps[Math.max(0, root.step - 1)]; }

    // The Drive at home is looked for in time, so that it has been found when it is asked for.
    readonly property bool looksForDrive: root.open && root.step > 0 && root.steps.includes("drive")
    onLooksForDriveChanged: Drive.looks += root.looksForDrive ? 1 : -1

    // --- the answers -------------------------------------------------------------
    // Lists of { id, name, about, find }, and which one is set.
    property var lists: ({ language: [], keyboard: [], zone: [] })
    property var set: ({ language: "", keyboard: "", zone: "" })
    function named(what: string): string {
        const one = root.lists[what].find(one => one.id === root.set[what]);
        return one ? one.name : what === "zone" ? Plan.cityOf(root.set.zone) : "";
    }
    function choose(what: string, id: string): void {
        root.set = Object.assign({}, root.set, { [what]: id });
        root.tell({ [what]: id });
    }

    property string name: ""
    property string user: ""
    property var others: []
    property bool makes: false          // there is no account yet
    property bool made: false
    readonly property string firstName: root.name.trim().split(/\s+/)[0]
    readonly property string account: root.user || Plan.accountName(root.name, root.others)

    property int kind: 0
    property string project: ""

    // What went wrong last, one of the orders of first.js.
    property string wrong: ""
    property string busy: ""
    signal did(what: string)

    function call(name: string): void {
        root.name = name.trim();
        if (!root.makes)
            root.tell({ name: root.name });
    }
    function makeAccount(password: string): void {
        root.busy = "make";
        root.tell({ make: { name: root.name, user: root.account, password: password, language: root.set.language } });
    }
    function finish(): void {
        const kind = Projects.kinds[root.kind];
        Desk.save(DeskFile.firstProject(Desk.saved, root.project.trim() || kind.name, Projects.appsFor(kind), kind.wall, Date.now()));
        Desk.tellStart();
    }

    // --- the helper -----------------------------------------------------------------
    function tell(order: var): void {
        root.wrong = "";
        helper.write(JSON.stringify(order) + "\n");
    }
    function hear(told: var): void {
        for (const [many, one] of [["languages", "language"], ["keyboards", "keyboard"], ["zones", "zone"]])
            if (told[many])
                root.lists = Object.assign({}, root.lists, { [one]: told[many] });
        if (told.now) {
            root.set = Object.assign({}, root.set, told.now);
        } else if (told.you) {
            root.name = root.name || told.you.name;
            root.user = told.you.user;
            root.others = told.you.others;
            root.makes = told.you.make;
        } else if (told.done) {
            if (told.done === "make") {
                root.made = true;
                root.busy = "";
            } else if (told.done === "zone") {
                Sun.look();
            }
            root.did(told.done);
        } else if (told.wrong) {
            console.warn("the first start,", told.wrong + ":", told.why);
            root.wrong = told.wrong;
            root.busy = "";
        }
    }
    Process {
        id: helper
        running: root.open
        command: ["gjs", "-m", decodeURIComponent(String(Qt.resolvedUrl("first.js")).replace("file://", ""))]
        stdinEnabled: true
        stdout: SplitParser { onRead: line => root.hear(JSON.parse(line)) }
    }
}
