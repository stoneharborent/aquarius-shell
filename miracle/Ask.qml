// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Ask: "are you sure?", before something that can't be taken back.
// =============================================================================
// Ask.sure(screen, { glyph, title, about, no, yes, does }) shows the question
// (Question.qml) and calls does() only if the answer is yes. With "keys: false" the
// window that asks keeps the keyboard and passes the answer on. Passwords and
// permissions are asked for by the engine, in the same clothes: see questions.js
// in session/gnome.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell

Singleton {
    id: root

    property bool open: false
    property bool shown: false
    property var screen: null
    property var about: ({})

    function sure(screen: var, about: var): void {
        root.screen = screen;
        root.about = about;
        root.shown = true;
        root.open = true;
    }
    function answer(yes: bool): void {
        if (!root.open)
            return;
        root.open = false;
        if (yes)
            root.about.does();
    }

    // The search and the star's menu both end here.
    function restart(screen: var): void {
        root.end(screen, qsTr("Restart the computer?"), qsTr("Restart"), "reboot");
    }
    function shutDown(screen: var): void {
        root.end(screen, qsTr("Shut the computer down?"), qsTr("Shut down"), "poweroff");
    }
    function end(screen: var, title: string, yes: string, how: string): void {
        root.sure(screen, { glyph: "power", title: title, about: root.closing, yes: yes, does: () => Quickshell.execDetached(["systemctl", how]) });
    }
    readonly property string closing: qsTr("Every app closes first. Save what you are working on.")

    Timer {
        interval: Look.fade
        running: !root.open && root.shown
        onTriggered: root.shown = false
    }
}
