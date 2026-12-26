// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// AppChoice: one app in the list behind the plus, its icon with its name below
// =============================================================================
// Click it to open the app, or pick it up and drag it into the bar.
// =============================================================================
import QtQuick

Item {
    id: root

    required property var app
    property bool chosen: false
    property bool away: false       // being dragged, so not here

    signal use()
    signal picked(point at)
    signal moved(point at)
    signal dropped(point at)
    signal cancelled()

    implicitWidth: 99
    implicitHeight: 94

    Accessible.role: Accessible.Button
    Accessible.name: root.app.name
    Accessible.onPressAction: root.use()

    Rectangle {
        x: 3
        y: -10
        width: parent.width - 6
        height: parent.height + 4
        radius: 16
        color: Look.lit
        visible: root.chosen || mouse.containsMouse && !root.away
    }

    Image {
        id: icon
        anchors.horizontalCenter: parent.horizontalCenter
        width: 52
        height: 52
        source: root.app.picture
        sourceSize: Qt.size(104, 104)
        opacity: root.away ? 0.25 : 1
        scale: mouse.pressed && !root.away ? 0.94 : 1
        Behavior on scale { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }
    }

    // An app without a picture still has to be found.
    Rectangle {
        anchors.fill: icon
        radius: 13
        color: Look.field
        visible: icon.status !== Image.Ready
        Text {
            anchors.centerIn: parent
            text: root.app.name.slice(0, 1).toUpperCase()
            color: Look.ink
            font { family: Look.words; pixelSize: 22; weight: Font.DemiBold }
        }
    }

    Text {
        y: 61
        x: 5
        width: parent.width - 10
        horizontalAlignment: Text.AlignHCenter
        elide: Text.ElideRight
        text: root.app.name
        color: Look.ink
        font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
    }

    MouseArea {
        id: mouse

        property point from
        property bool dragging: false

        function at(event: var): point {
            return mouse.mapToItem(null, event.x, event.y);
        }

        y: -10
        width: parent.width
        height: parent.height + 4
        hoverEnabled: true
        preventStealing: true

        onPressed: event => mouse.from = Qt.point(event.x, event.y)
        onPositionChanged: event => {
            if (!mouse.pressed)
                return;
            if (!mouse.dragging && Math.hypot(event.x - mouse.from.x, event.y - mouse.from.y) > 8) {
                mouse.dragging = true;
                root.picked(mouse.at(event));
            }
            if (mouse.dragging)
                root.moved(mouse.at(event));
        }
        onReleased: event => {
            if (mouse.dragging)
                root.dropped(mouse.at(event));
            else if (mouse.containsMouse)
                root.use();
            mouse.dragging = false;
        }
        onCanceled: {
            mouse.dragging = false;
            root.cancelled();
        }
    }
}
