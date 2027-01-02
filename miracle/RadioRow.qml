// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// RadioRow: a network or a device in the list, and what unfolds under it
// =============================================================================
// Whatever is put inside shows while it is `open`. Its height decides how far
// the row unfolds.
// =============================================================================
import QtQuick

Item {
    id: root

    property string label: ""
    // At the end, in small letters.
    property string doing: ""
    property string tail: ""
    // Either a drawing, or how well it reaches you.
    property string glyph: ""
    property real strength: 0
    property bool plain: false      // neither of the two
    property bool on: false
    property bool open: false
    // Where the arrow keys are.
    property bool chosen: false
    // Stands above it, where another kind of row begins.
    property string heading: ""

    default property alias inside: under.data

    signal use()

    readonly property int down: root.heading === "" ? 0 : 34
    readonly property bool filled: root.on && !root.open
    readonly property color ink: root.filled ? Look.chosenInk : Look.ink

    height: root.down + 46 + (root.open ? under.childrenRect.height + 12 : 0)
    clip: true
    Behavior on height { NumberAnimation { duration: Look.fade; easing.type: Easing.OutCubic } }

    Text {
        visible: root.heading !== ""
        x: 14
        y: 11
        text: root.heading
        color: Look.quiet
        font { family: Look.words; pixelSize: Look.small; weight: Font.Medium }
    }
    Rectangle {
        y: root.down
        width: parent.width
        height: parent.height - root.down
        radius: 14
        color: root.filled ? Look.chosen : root.open ? Look.field : hover.hovered || root.chosen ? Look.lit : "transparent"
    }
    Item {
        id: head
        y: root.down
        width: parent.width
        height: 46

        Accessible.role: Accessible.ListItem
        Accessible.name: root.label
        Accessible.description: root.doing
        Accessible.onPressAction: root.use()

        Arcs {
            visible: root.glyph === "" && !root.plain
            x: 14
            anchors.verticalCenter: parent.verticalCenter
            strength: root.strength
            color: root.ink
        }
        Glyph {
            visible: root.glyph !== ""
            x: 14
            anchors.verticalCenter: parent.verticalCenter
            size: 21
            name: root.glyph
            color: root.ink
        }
        Text {
            x: root.plain ? 14 : 48
            width: (info.visible ? info.x : last.visible ? last.x : parent.width) - x - 10
            anchors.verticalCenter: parent.verticalCenter
            elide: Text.ElideRight
            textFormat: Text.PlainText
            text: root.label
            color: root.ink
            font { family: Look.words; pixelSize: 15; weight: root.open ? Font.DemiBold : Font.Medium }
        }
        Text {
            id: info
            visible: root.doing !== ""
            anchors.right: last.visible ? last.left : parent.right
            anchors.rightMargin: last.visible ? 12 : 14
            anchors.verticalCenter: parent.verticalCenter
            text: root.doing
            color: root.filled ? Qt.alpha(Look.chosenInk, 0.78) : Look.quiet
            font { family: Look.words; pixelSize: Look.small }
        }
        Glyph {
            id: last
            visible: root.tail !== "" && !root.open
            anchors.right: parent.right
            anchors.rightMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            size: root.on ? 18 : 16
            line: root.on ? 2 : 1.6
            name: root.tail
            color: root.on ? root.ink : Look.quiet
        }
        HoverHandler { id: hover }
        Tap { onTapped: root.use() }
    }
    Item {
        id: under
        visible: root.open
        x: 12
        y: root.down + 46
        width: parent.width - 24
        height: childrenRect.height
    }
}
