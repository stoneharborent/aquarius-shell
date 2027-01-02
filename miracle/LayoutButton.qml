// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// LayoutButton: a small drawing of where you are in the video
// =============================================================================
import QtQuick

import "record-plan.js" as RecordPlan

Item {
    id: root

    property string layout: "classic"
    property string label: ""
    property bool on: false
    property int wide: 76
    property int high: 43
    // Drawn large and made smaller, so that every layout is what it will be.
    readonly property var plan: RecordPlan.plan({ width: 1920, height: 1080 }, root.layout, 0.5)
    readonly property real scale_: root.high / root.plan.canvas.height

    signal use()

    width: root.wide
    height: root.high + 27

    Accessible.role: Accessible.RadioButton
    Accessible.name: root.label
    Accessible.checked: root.on
    Accessible.onPressAction: root.use()

    Rectangle {
        anchors { fill: picture; margins: -4 }
        radius: 11
        color: "transparent"
        border { width: 2; color: root.on ? Look.chosen : hover.hovered ? Look.pillEdge : "transparent" }
    }
    Rectangle {
        id: picture
        anchors.horizontalCenter: parent.horizontalCenter
        width: Math.round(root.plan.canvas.width * root.scale_)
        height: root.high
        radius: 7
        color: Qt.alpha(Look.ink, 0.20)
        Rectangle {
            readonly property var at: root.plan.camera
            readonly property bool floats: at.border
            readonly property real r: Math.max(floats ? 2 : 0, at.radius * root.scale_)
            x: Math.round(at.x * root.scale_)
            y: Math.round(at.y * root.scale_)
            width: Math.round(at.width * root.scale_)
            height: Math.round(at.height * root.scale_)
            topLeftRadius: floats ? r : at.x === 0 ? 7 : 0
            topRightRadius: floats ? r : 7
            bottomLeftRadius: floats ? r : 0
            bottomRightRadius: floats ? r : at.y === 0 && at.height < root.plan.canvas.height ? 0 : 7
            color: Look.chosen
        }
    }
    Text {
        anchors { top: picture.bottom; topMargin: 9; horizontalCenter: parent.horizontalCenter }
        text: root.label
        color: root.on ? Look.ink : Look.quiet
        font { family: Look.words; pixelSize: 12; weight: root.on ? Font.DemiBold : Font.Medium }
    }
    HoverHandler { id: hover }
    Tap { onTapped: root.use() }
}
