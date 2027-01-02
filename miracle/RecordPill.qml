// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// RecordPill: a video of the screen is being made, and this stops it
// =============================================================================
import QtQuick

Rectangle {
    id: root

    // The notch shows it instead.
    property bool elsewhere: false

    width: Shots.recording && !root.elsewhere ? inside.width + 14 + 4 : 0
    height: Look.tile
    radius: height / 2
    clip: true
    visible: width > 1
    color: Look.pill
    border { width: 1; color: Look.pillEdge }
    Behavior on width { NumberAnimation { duration: Look.glide; easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve } } }

    Row {
        id: inside
        x: 14
        anchors.verticalCenter: parent.verticalCenter
        spacing: 9

        Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            width: 10
            height: 10
            radius: 5
            color: Look.warning
        }
        Text {
            id: time
            anchors.verticalCenter: parent.verticalCenter
            // As wide as it gets, or the bar would move every second.
            width: Math.max(wide.width, implicitWidth)
            text: Shots.ending ? qsTr("Saving") : Shots.clock
            color: Look.ink
            font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold; features: ({ "tnum": 1 }) }
            TextMetrics { id: wide; font: time.font; text: "00:00" }
        }
        Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            width: stop.width + 26
            height: 26
            radius: 13
            color: Look.chosen
            opacity: Shots.ending ? 0.45 : 1
            Accessible.role: Accessible.Button
            Accessible.name: stop.text
            Accessible.onPressAction: Shots.stop()
            Text {
                id: stop
                anchors.centerIn: parent
                text: qsTr("Stop")
                color: Look.chosenInk
                font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
            }
            Tap { onTapped: Shots.stop() }
        }
    }
}
