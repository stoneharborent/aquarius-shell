// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// ColorDots: the colors to choose from, and one of your own
// =============================================================================
// Your own is any place on the band of colors that unfolds. It leaves out the
// very light and the very dark ones, because nobody could read them.
// =============================================================================
import QtQuick

import "accent.js" as AccentMath

Item {
    id: root

    property bool open: root.at < 0
    readonly property var all: AccentMath.swatches()
    readonly property int at: root.all.findIndex(one => one[1].toUpperCase() === Desk.accent.toUpperCase())
    readonly property var names: ({ Teal: qsTr("Teal"), Sky: qsTr("Sky"), Violet: qsTr("Violet"), Pink: qsTr("Pink"),
        Coral: qsTr("Coral"), Gold: qsTr("Gold"), Green: qsTr("Green") })

    function step(by: int): void {
        root.open = false;
        Desk.paint(root.all[Math.max(0, Math.min(root.all.length - 1, root.at + by))][1]);
    }

    width: 8 * 48 + 7 * 30
    height: 72 + (root.open ? 58 : 0)
    Behavior on height { NumberAnimation { duration: Look.fade * 1.5; easing.type: Easing.OutCubic } }

    Repeater {
        model: root.all.length + 1

        Item {
            id: dot

            required property int index
            readonly property bool own: dot.index === root.all.length
            readonly property bool on: dot.own ? root.at < 0 : dot.index === root.at
            readonly property string name: dot.own ? qsTr("Your own") : root.names[root.all[dot.index][0]]
            function use(): void {
                if (dot.own)
                    root.open = !root.open || root.at < 0;
                else {
                    root.open = false;
                    Desk.paint(root.all[dot.index][1]);
                }
            }

            x: dot.index * 78
            width: 48
            height: 72
            Accessible.role: Accessible.RadioButton
            Accessible.name: dot.name
            Accessible.checked: dot.on
            Accessible.onPressAction: dot.use()

            Rectangle {
                anchors { fill: ring; margins: -6 }
                visible: dot.on
                radius: width / 2
                color: "transparent"
                border { width: 3; color: Look.ink }
            }
            Rectangle {
                id: ring
                width: 48
                height: 48
                radius: 24
                color: !dot.own ? root.all[dot.index][1] : dot.on ? Desk.accent : hover.hovered ? Look.lit : Look.field
                border { width: dot.own && !dot.on ? 1.5 : 0; color: Look.quiet }
                scale: press.pressed ? 0.94 : 1
                Behavior on scale { NumberAnimation { duration: 120 } }
                Glyph { visible: dot.own; anchors.centerIn: parent; size: 22; name: "plus"; color: dot.on ? Look.chosenInk : Look.ink }
            }
            Text {
                anchors.horizontalCenter: parent.horizontalCenter
                y: 58
                text: dot.name
                color: dot.on ? Look.ink : Look.quiet
                font { family: Look.words; pixelSize: Look.small; weight: dot.on ? Font.DemiBold : Font.Normal }
            }
            HoverHandler { id: hover }
            Tap { id: press; margin: 6; onTapped: dot.use() }
        }
    }

    Item {
        id: band

        readonly property int parts: 72
        visible: root.open && root.height > 110
        y: 94
        width: parent.width
        height: 26

        Rounded {
            anchors.fill: parent
            radius: 13
            Row {
                Repeater {
                    model: band.parts
                    Rectangle {
                        required property int index
                        width: band.width / band.parts
                        height: band.height
                        color: AccentMath.ofHue(index * 360 / band.parts)
                    }
                }
            }
        }
        Rectangle {
            x: AccentMath.hueOf(Desk.accent) / 360 * band.width - width / 2
            anchors.verticalCenter: parent.verticalCenter
            width: 34
            height: 34
            radius: 17
            color: Desk.accent
            border { width: 3; color: Look.knob }
        }
        MouseArea {
            anchors { fill: parent; margins: -8 }
            preventStealing: true
            function pick(x: real): void {
                const part = Math.max(0, Math.min(band.parts - 1, Math.floor((x - 8) / band.width * band.parts)));
                const color = AccentMath.ofHue(part * 360 / band.parts);
                if (color !== Desk.accent)
                    Desk.paint(color);
            }
            onPressed: mouse => pick(mouse.x)
            onPositionChanged: mouse => pick(mouse.x)
        }
        Accessible.role: Accessible.Slider
        Accessible.name: qsTr("Your own color")
    }
}
