// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// AppScroll: a fine line at the right that shows how far down a list is
// =============================================================================
// It is there while the list moves or the mouse is near, and it can be pulled. With
// `across` it lies at the bottom, for something that moves sideways.
// =============================================================================
import QtQuick

import "../miracle"

Item {
    id: root

    required property Flickable list
    property bool across: false

    readonly property real all: root.across ? root.list.contentWidth : root.list.contentHeight + root.list.topMargin + root.list.bottomMargin
    readonly property real seen: root.across ? root.list.width : root.list.height
    readonly property real far: root.across ? root.list.contentX : root.list.contentY - root.list.originY + root.list.topMargin
    readonly property real long: root.across ? root.width : root.height

    anchors {
        top: root.across ? undefined : root.list.top
        bottom: root.list.bottom
        left: root.across ? root.list.left : undefined
        right: root.list.right
        margins: 4
        rightMargin: root.across ? 4 : 3
        bottomMargin: root.across ? 3 : 4
    }
    width: 9
    height: 9
    visible: root.all > root.seen + 1

    Rectangle {
        id: knob
        property int thick: near.containsMouse || near.pressed ? 7 : 4
        readonly property real long: Math.max(36, root.long * root.seen / Math.max(1, root.all))
        readonly property real at: Math.max(0, Math.min(1, root.far / Math.max(1, root.all - root.seen))) * (root.long - long)
        x: root.across ? at : root.width - width
        y: root.across ? root.height - height : at
        width: root.across ? long : thick
        height: root.across ? thick : long
        radius: thick / 2
        color: Qt.alpha(Look.ink, near.pressed ? 0.5 : 0.3)
        opacity: root.list.moving || near.containsMouse || near.pressed || rest.running ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Look.fade } }
        Behavior on thick { NumberAnimation { duration: Look.fade } }
    }
    Timer { id: rest; interval: 900 }
    onFarChanged: rest.restart()
    MouseArea {
        id: near
        property real from: 0
        anchors.fill: parent
        hoverEnabled: true
        preventStealing: true
        onPressed: event => {
            const at = root.across ? event.x : event.y;
            from = at >= knob.at && at <= knob.at + knob.long ? at - knob.at : knob.long / 2;
            pull(at);
        }
        onPositionChanged: event => { if (pressed) pull(root.across ? event.x : event.y); }
        function pull(at: real): void {
            const far = Math.max(0, Math.min(1, (at - from) / Math.max(1, root.long - knob.long))) * (root.all - root.seen);
            if (root.across)
                root.list.contentX = far;
            else
                root.list.contentY = root.list.originY - root.list.topMargin + far;
        }
    }
}
