// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Settings: everything that can be set, and the helper that sets it
// =============================================================================
// The window (SettingsWindow.qml) opens with show("screen"), or without a page
// where it was last. What is only about this desktop is in desktop.json and changes
// through Desk. The rest belongs to the engine and the other apps: keeper.js reads
// and changes that, and only runs while the window is open.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io
import Quickshell.Wayland

import "settings-plan.js" as Plan

Singleton {
    id: root

    property bool open: false
    property string page: "color"

    readonly property var names: ({
        color: qsTr("Color and look"), screen: qsTr("Screen"), sound: qsTr("Sound"), networks: qsTr("Networks"), bluetooth: qsTr("Bluetooth"),
        notices: qsTr("Notifications"), projects: qsTr("Projects and apps"), keys: qsTr("Keyboard and trackpad"), easier: qsTr("Easier to use"),
        you: qsTr("You"), drive: qsTr("Miracle Drive"), battery: qsTr("Battery"), computer: qsTr("This computer")
    })
    function find(typed: string): var {
        return Plan.find(typed, root.names).filter(one => one === null || one.id !== "drive" || Drive.there);
    }

    readonly property string appId: "miracleos-settings"
    function show(page: string): void {
        if (page in root.names)
            root.page = page;
        Panels.close();
        const window = ToplevelManager.toplevels.values.find(one => one.appId === root.appId);
        if (root.open && window)
            Projects.bring(window);
        root.open = true;
    }

    // --- what the helper knows -----------------------------------------------------
    property var values: ({})
    property var screen: ({ sizes: [], size: "", rates: [], rate: 0, name: "", dots: [0, 0] })
    property var opens: ({})
    property var computer: ({})
    // The last order that failed.
    property string wrong: ""
    // And the last that worked, for the checks.
    property string worked: ""
    signal did(what: string)

    function set(name: string, value: var): void {
        // It shows at once, and is told again when it has really changed.
        root.values = Object.assign({}, root.values, { [name]: value });
        root.tell({ set: [name, value] });
    }
    function tell(order: var): void {
        root.wrong = "";
        keeper.write(JSON.stringify(order) + "\n");
    }
    function hear(told: var): void {
        if (told.values)
            root.values = Object.assign({}, root.values, told.values);
        for (const what of ["screen", "opens", "computer"])
            if (told[what])
                root[what] = told[what];
        if (told.done) {
            root.worked = told.done;
            root.did(told.done);
        }
        if (told.wrong) {
            console.warn("settings,", told.wrong + ":", told.why);
            root.wrong = told.wrong;
        }
    }
    Process {
        id: keeper
        running: root.open
        command: ["gjs", "-m", decodeURIComponent(String(Qt.resolvedUrl("keeper.js")).replace("file://", ""))]
        stdinEnabled: true
        stdout: SplitParser { onRead: line => root.hear(JSON.parse(line)) }
    }
    // Moving a slider would otherwise be a hundred orders.
    property var late: ({})
    function setSoon(name: string, value: var): void {
        root.values = Object.assign({}, root.values, { [name]: value });
        root.late[name] = value;
        if (!soon.running)
            soon.start();
    }
    Timer {
        id: soon
        interval: 120
        onTriggered: {
            for (const name in root.late)
                root.tell({ set: [name, root.late[name]] });
            root.late = {};
        }
    }

    // --- the account, the languages and the keyboards --------------------------------
    // The same helper as in the first start, because it is the same work. Only while
    // a page wants it: the lists are long.
    property bool wantsPerson: false
    property var lists: ({ language: [], keyboard: [], zone: [] })
    property var chosen: ({ language: "", keyboard: "", zone: "" })
    property var you: ({ name: "", user: "" })
    readonly property string yourName: root.you.name || root.you.user || Quickshell.env("USER") || ""
    function choose(what: string, value: string): void {
        if (what === "name")
            root.you = Object.assign({}, root.you, { name: value });
        else
            root.chosen = Object.assign({}, root.chosen, { [what]: value });
        root.wrong = "";
        person.write(JSON.stringify({ [what]: value }) + "\n");
    }
    function hearPerson(told: var): void {
        for (const [many, one] of [["languages", "language"], ["keyboards", "keyboard"], ["zones", "zone"]])
            if (told[many])
                root.lists = Object.assign({}, root.lists, { [one]: told[many] });
        if (told.now)
            root.chosen = Object.assign({}, root.chosen, told.now);
        if (told.you)
            root.you = told.you;
        if (told.done === "zone")
            Sun.look();
        if (told.wrong) {
            console.warn("settings,", told.wrong + ":", told.why);
            root.wrong = told.wrong;
        }
    }
    Process {
        id: person
        running: root.open && root.wantsPerson
        command: ["gjs", "-m", decodeURIComponent(String(Qt.resolvedUrl("first.js")).replace("file://", ""))]
        stdinEnabled: true
        stdout: SplitParser { onRead: line => root.hearPerson(JSON.parse(line)) }
    }
}
