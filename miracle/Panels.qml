// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Panels: which panel is open, and on which screen. Never more than one.
// =============================================================================
// `open` is what it should be. `shown` follows a moment later when something
// closes, so that it can fade away before it is taken down.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell

Singleton {
    id: root

    property string open: ""
    property string shown: ""
    property var screen: null

    function toggle(name: string, screen: var): void {
        const again = root.open === name && root.screen === screen;
        root.screen = screen;
        root.open = again ? "" : name;
        if (!again)
            root.shown = name;
    }
    function close(): void {
        root.open = "";
    }

    // What a panel starts with. The wall of projects can start at "what are you
    // making?", and "back" sends its camera back to where you were.
    property string part: ""
    onOpenChanged: if (root.open === "") root.part = ""

    Timer {
        interval: Look.fade
        running: root.open === "" && root.shown !== ""
        onTriggered: root.shown = ""
    }
}
