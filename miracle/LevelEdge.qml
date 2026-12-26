// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// LevelEdge: how loud or how bright, at the right edge of the screen
// =============================================================================
// There for a moment after one of the keys. Clicks go through it.
// =============================================================================
import QtQuick
import QtQuick.Shapes

import Quickshell
import Quickshell.Wayland

PanelWindow {
    id: root

    readonly property bool here: Levels.flash !== ""
    // Stays while it fades away.
    property string kind: ""
    property real level: 0
    Binding { target: root; property: "kind"; value: Levels.flash; when: root.here; restoreMode: Binding.RestoreNone }
    Binding { target: root; property: "level"; value: Levels.flashed; when: root.here; restoreMode: Binding.RestoreNone }

    anchors.right: true
    implicitWidth: 72 + 110 + 14
    implicitHeight: 322 + 220
    color: "transparent"
    mask: Region {}

    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "miracle-level"
    WlrLayershell.layer: WlrLayer.Overlay
    BackgroundEffect.blurRegion: Region { item: root.here ? pane : null; radius: 24 }

    BorderImage {
        anchors.fill: pane
        anchors.margins: -110
        opacity: pane.opacity
        source: "art/shadow.png"
        border { left: 200; right: 200; top: 200; bottom: 200 }
    }

    Rectangle {
        id: pane

        property real arrived: 0
        x: 110 + Math.round((1 - pane.arrived) * 40)
        y: 110
        width: 72
        height: 322
        radius: 24
        color: Look.sheet
        border.width: 1
        border.color: Look.sheetEdge
        opacity: root.here ? pane.arrived : 0

        Accessible.role: Accessible.Indicator
        Accessible.name: root.kind === "light" ? qsTr("Brightness %1").arg(number.text) : qsTr("Volume %1").arg(number.text)

        NumberAnimation on arrived {
            to: 1
            duration: Look.glide * 0.6
            easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve }
        }
        Behavior on opacity {
            enabled: !root.here
            NumberAnimation { duration: Look.fade }
        }

        // The marks, every fifth one longer.
        Repeater {
            model: 21
            Rectangle {
                required property int index
                x: 45
                y: 20 + index * 11.4
                width: index % 5 === 0 ? 10 : 5
                height: 1
                color: Look.quiet
                opacity: 0.75
            }
        }
        Rectangle {
            x: 25
            y: 16
            width: 8
            height: 236
            radius: 4
            color: Look.field
            Rectangle {
                y: 4 + 228 * (1 - Math.min(1, root.level))
                width: 8
                height: 232 - y + 4
                radius: 4
                color: Look.chosen
                Behavior on y { NumberAnimation { duration: 120 } }
            }
        }
        Rectangle {
            x: 21
            y: 12 + 228 * (1 - Math.min(1, root.level))
            width: 16
            height: 16
            radius: 8
            color: Look.knob
            border.width: 2.5
            border.color: Look.accent
            Behavior on y { NumberAnimation { duration: 120 } }
        }
        Text {
            id: number
            visible: root.level > 0
            anchors.horizontalCenter: parent.horizontalCenter
            y: 268
            height: 34
            verticalAlignment: Text.AlignVCenter
            text: Math.round(root.level * 100)
            color: Look.ink
            font { family: Look.numbers; pixelSize: 22; features: ({ "tnum": 1 }) }
        }
        Glyph {
            visible: !number.visible
            anchors.horizontalCenter: parent.horizontalCenter
            y: 274
            size: 24
            name: "sound-off"
        }
    }
}
