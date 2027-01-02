// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Slider: one thick bar to drag, with its icon and its number in it
// =============================================================================
import QtQuick

Rectangle {
    id: root

    property string glyph: ""
    property string label: ""
    property real level: 0

    signal moved(real level)

    readonly property real shown: Math.max(0, Math.min(1, root.level))
    readonly property real filled: Math.round(root.width * root.shown)

    height: 48
    radius: 16
    color: Look.field

    Accessible.role: Accessible.Slider
    Accessible.name: root.label
    Accessible.description: number.text
    Accessible.onIncreaseAction: root.moved(root.shown + 0.05)
    Accessible.onDecreaseAction: root.moved(root.shown - 0.05)

    Rectangle {
        width: root.filled
        height: parent.height
        visible: width > 0
        color: Look.chosen
        topLeftRadius: Math.min(16, width / 2)
        bottomLeftRadius: topLeftRadius
        // Square while it is dragged along, round where it meets the end.
        topRightRadius: Math.max(0, 16 - (root.width - width))
        bottomRightRadius: topRightRadius
    }
    Glyph {
        x: 16
        anchors.verticalCenter: parent.verticalCenter
        size: 22
        name: root.glyph
        color: root.filled > 28 ? Look.chosenInk : Look.ink
    }
    Text {
        id: number
        anchors.right: parent.right
        anchors.rightMargin: 14
        anchors.verticalCenter: parent.verticalCenter
        text: Math.round(root.shown * 100)
        color: root.filled > root.width - 26 ? Look.chosenInk : Look.ink
        font { family: Look.numbers; pixelSize: 15; weight: Font.Medium; features: ({ "tnum": 1 }) }
    }
    MouseArea {
        anchors.fill: parent
        preventStealing: true
        onPressed: event => root.moved(Math.max(0, Math.min(1, event.x / root.width)))
        onPositionChanged: event => root.moved(Math.max(0, Math.min(1, event.x / root.width)))
        onWheel: event => root.moved(Math.max(0, Math.min(1, root.shown + event.angleDelta.y / 2400)))
    }
}
