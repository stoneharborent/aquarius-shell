// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Ask: "are you sure?", before something that can't be taken back.
// =============================================================================
// Ask.sure(screen, { glyph, title, about, no, yes, does }) shows the question
// (Question.qml) and calls does() only if the answer is yes. Passwords and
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

    Timer {
        interval: Look.fade
        running: !root.open && root.shown
        onTriggered: root.shown = false
    }
}
