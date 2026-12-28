// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// AppScroll: a fine line at the right that shows how far down a list is
// =============================================================================
// It is there while the list moves or the mouse is near, and it can be pulled.
// =============================================================================
import QtQuick

import "../miracle"

Item {
    id: root

    required property Flickable list
    readonly property real all: root.list.contentHeight + root.list.topMargin + root.list.bottomMargin
    readonly property real far: root.list.contentY - root.list.originY + root.list.topMargin

    anchors { top: root.list.top; bottom: root.list.bottom; right: root.list.right; topMargin: 4; bottomMargin: 4; rightMargin: 3 }
    width: 9
    visible: root.all > root.list.height + 1

    Rectangle {
        id: knob
        anchors.right: parent.right
        width: near.containsMouse || near.pressed ? 7 : 4
        radius: width / 2
        height: Math.max(36, root.height * root.list.height / Math.max(1, root.all))
        y: Math.max(0, Math.min(1, root.far / Math.max(1, root.all - root.list.height))) * (root.height - height)
        color: Qt.alpha(Look.ink, near.pressed ? 0.5 : 0.3)
        opacity: root.list.moving || near.containsMouse || near.pressed || rest.running ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Look.fade } }
        Behavior on width { NumberAnimation { duration: Look.fade } }
    }
    Timer { id: rest; interval: 900 }
    Connections {
        target: root.list
        function onContentYChanged(): void { rest.restart(); }
    }
    MouseArea {
        id: near
        property real from: 0
        anchors.fill: parent
        hoverEnabled: true
        preventStealing: true
        onPressed: event => {
            from = event.y >= knob.y && event.y <= knob.y + knob.height ? event.y - knob.y : knob.height / 2;
            pull(event.y);
        }
        onPositionChanged: event => { if (pressed) pull(event.y); }
        function pull(y: real): void {
            const part = Math.max(0, Math.min(1, (y - from) / Math.max(1, root.height - knob.height)));
            root.list.contentY = root.list.originY - root.list.topMargin + part * (root.all - root.list.height);
        }
    }
}
