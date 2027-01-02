// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// JobCard: something that is being copied, and how long it still takes
// =============================================================================
// Not drawn by Royce yet. It lies in the column on the left, where it covers
// nothing, and is only there for jobs that take longer than a moment.
// =============================================================================
import QtQuick

import "../../miracle"

Rectangle {
    id: root

    required property var job
    readonly property real part: root.job.all > 0 ? Math.min(1, root.job.done / root.job.all) : root.job.number > 0 ? Math.min(1, root.job.at / root.job.number) : 0

    property bool lasts: false
    Timer { interval: 400; running: true; onTriggered: root.lasts = true }

    visible: root.lasts
    width: 196
    height: 78
    radius: 14
    color: Look.field

    Accessible.role: Accessible.ProgressBar
    Accessible.name: title.text
    Accessible.description: rest.text

    Text {
        id: title
        x: 14
        y: 12
        width: parent.width - 48
        elide: Text.ElideRight
        text: Words.job(root.job)
        color: Look.ink
        font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
    }
    Text {
        id: rest
        x: 14
        y: 32
        width: parent.width - 28
        elide: Text.ElideMiddle
        textFormat: Text.PlainText
        text: Words.left(root.job)
        color: Look.quiet
        font { family: Look.words; pixelSize: Look.small }
    }
    Rectangle {
        x: 14
        y: 59
        width: parent.width - 28
        height: 5
        radius: 2.5
        color: Look.pill
        Rectangle {
            width: Math.max(root.part > 0 ? 5 : 0, parent.width * root.part)
            height: 5
            radius: 2.5
            color: Look.chosen
            Behavior on width { NumberAnimation { duration: Look.fade } }
        }
    }
    Rectangle {
        // What is on its way into Miracle Drive goes on by itself, whatever happens here.
        visible: root.job.kind !== "send"
        anchors { right: parent.right; rightMargin: 8; top: parent.top; topMargin: 7 }
        width: 26
        height: 26
        radius: 8
        color: over.hovered ? Look.pill : "transparent"
        Accessible.role: Accessible.Button
        Accessible.name: qsTr("Stop")
        Accessible.onPressAction: Worker.tell({ stop: root.job.id })
        Glyph { anchors.centerIn: parent; size: 14; name: "cross"; color: over.hovered ? Look.ink : Look.quiet }
        HoverHandler { id: over }
        Tap { onTapped: Worker.tell({ stop: root.job.id }) }
    }
}
