// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Drift: a list goes on by itself while files are held at its edge
// =============================================================================
// With files hanging from the mouse there are no two fingers and no wheel: the system
// keeps them. So the folder far up in a long list has to come to the mouse. `across`
// is for a strip that moves sideways.
// =============================================================================
import QtQuick

import "plan.js" as Plan

Timer {
    id: root

    required property var view
    required property Flickable list
    property bool across: false

    readonly property int near: 26
    readonly property point mouse: root.view.load.hanging ? root.list.mapFromItem(null, root.view.load.mouse.x, root.view.load.mouse.y) : Qt.point(-1, -1)
    // How far the mouse is into the edge, to the left or up below 0.
    readonly property real far: {
        const at = root.across ? root.mouse.x : root.mouse.y, long = root.across ? root.list.width : root.list.height;
        return !root.list.contains(root.mouse) ? 0 : at < root.near ? at - root.near : at > long - root.near ? at - long + root.near : 0;
    }
    // Who only comes past doesn't move anything.
    property int waited: 0
    onFarChanged: if (root.far === 0) root.waited = 0

    interval: 16
    repeat: true
    running: root.far !== 0
    onTriggered: {
        if (++root.waited < 14)
            return;
        const list = root.list;
        if (root.across) {
            list.contentX = Math.max(0, Math.min(Math.max(0, list.contentWidth - list.width), list.contentX + root.far * 0.4));
        } else {
            const [first, last] = Plan.ends(list);
            list.contentY = Math.max(first, Math.min(last, list.contentY + root.far * 0.4));
        }
        root.view.load.look();
    }
}
