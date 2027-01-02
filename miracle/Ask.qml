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
//
// Our own apps ask in the same way (apps/AppWindow.qml), and some of their questions
// have more to them: `picture` is an icon instead of a drawing, `other` a third
// answer between the two, with doesOther(), and doesNot() is what no does. `tick`
// is a line to tick, and all three are told whether it is; `ticked` ticks it from the
// start. With `stay`, no is the better answer: it has the color, and Return gives it. An
// empty `no` leaves only the one button. A second question waits until the first is
// answered.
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
    property bool ticked: false
    property var waiting: []

    function sure(screen: var, about: var): void {
        if (root.open) {
            root.waiting = root.waiting.concat([[screen, about]]);
            return;
        }
        root.screen = screen;
        root.about = about;
        root.ticked = !!about.ticked;
        root.shown = true;
        root.open = true;
    }
    function answer(yes: bool): void {
        root.close(yes ? root.about.does : root.about.doesNot);
    }
    function other(): void {
        root.close(root.about.doesOther);
    }
    function close(then: var): void {
        if (!root.open)
            return;
        root.open = false;
        if (then)
            then(root.ticked);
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
        onTriggered: {
            root.shown = false;
            const next = root.waiting[0];
            root.waiting = root.waiting.slice(1);
            if (next)
                root.sure(next[0], next[1]);
        }
    }
}
