// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Framing: a frame drawn with the mouse, that chooses all that it touches
// =============================================================================
// It lies behind the files, so it only gets what none of them wanted. A click on
// an empty place chooses nothing. `touched(x1, y1, x2, y2)` gives the rows that a
// frame touches, measured in the list, and `list` scrolls along at the edges.
// =============================================================================
import QtQuick

import "../../miracle"
import "plan.js" as Plan

MouseArea {
    id: root

    required property var view
    required property Flickable list
    required property var touched
    // In columns, the folder whose column it is.
    property string folder: ""

    property bool framing: false
    onFramingChanged: root.view.framing = root.framing
    property real startX: 0
    property real startY: 0
    property var before: []

    readonly property real nowX: Math.max(0, Math.min(root.width, root.mouseX))
    readonly property real nowY: Math.max(0, Math.min(root.height, root.mouseY)) + root.list.contentY

    acceptedButtons: Qt.LeftButton | Qt.RightButton
    preventStealing: true

    onPressed: event => {
        root.view.takeKeys();
        root.view.reach(root.folder);
        root.framing = false;
        root.startX = event.x;
        root.startY = event.y + root.list.contentY;
        root.before = event.modifiers & (Qt.ControlModifier | Qt.ShiftModifier) ? root.view.chosen : [];
        if (event.button === Qt.RightButton) {
            root.view.none();
            root.view.window.frame.pop(root.view.folderMenu(), event.x, event.y, root);
        }
    }
    onPositionChanged: event => {
        if (!(event.buttons & Qt.LeftButton))
            return;
        if (Math.abs(event.x - root.startX) + Math.abs(event.y + root.list.contentY - root.startY) > 6)
            root.framing = true;
        root.choose();
    }
    onReleased: event => {
        if (!root.framing && event.button === Qt.LeftButton && root.before.length === 0)
            root.view.none();
        root.framing = false;
    }
    onCanceled: root.framing = false

    function choose(): void {
        if (!root.framing)
            return;
        const paths = root.touched(root.startX, root.startY, root.nowX, root.nowY).map(at => root.view.paths[at]).filter(path => path);
        const all = root.before.concat(paths.filter(path => !root.before.includes(path)));
        if (all.join("\n") !== root.view.chosen.join("\n"))
            root.view.chosen = all;
    }
    Timer {
        readonly property real beyond: root.mouseY < 24 ? root.mouseY - 24 : root.mouseY > root.height - 24 ? root.mouseY - root.height + 24 : 0
        interval: 16
        repeat: true
        running: root.framing && beyond !== 0
        onTriggered: {
            const list = root.list, [first, last] = Plan.ends(list);
            list.contentY = Math.max(first, Math.min(last, list.contentY + Math.max(-24, Math.min(24, beyond * 0.4))));
            root.choose();
        }
    }

    // Seen over the files, though it lies behind them.
    Rectangle {
        parent: root.parent
        z: 5
        visible: root.framing
        x: root.x + Math.min(root.startX, root.nowX)
        y: root.y + Math.max(0, Math.min(root.startY, root.nowY) - root.list.contentY)
        width: Math.abs(root.nowX - root.startX)
        height: Math.min(root.height, Math.max(root.startY, root.nowY) - root.list.contentY) - (y - root.y)
        radius: 6
        color: Look.lit
        border { width: 1; color: Look.accent }
    }
}
