// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// NoticePill: the newest notification, for a moment, in the bar
// =============================================================================
// It covers no window. It stays while the mouse is on it, and a click anywhere on it
// shows what it is about.
// =============================================================================
import QtQuick

Item {
    id: root

    property int room: 460
    // What it still shows while it goes away.
    property var item: null
    // The notch shows it instead.
    property bool elsewhere: false
    readonly property bool here: Notices.shown !== null && !root.elsewhere
    readonly property var n: root.item ? root.item.n : null

    Connections {
        target: Notices
        function onShownChanged(): void {
            if (Notices.shown) {
                root.item = Notices.shown;
                fresh.restart();
            }
        }
    }
    // A click just as it appears was meant for what was there before, like "Stop".
    Timer { id: fresh; interval: 600 }

    readonly property int full: 5 + 24 + 9 + title.width + (body.visible ? 8 + body.width : 0) + 14 + button.width + 4

    width: root.here ? root.full : 0
    height: Look.tile
    clip: true
    visible: width > 1
    Behavior on width { NumberAnimation { duration: Look.glide; easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve } } }

    Accessible.role: Accessible.AlertMessage
    Accessible.name: title.text + ". " + body.text

    HoverHandler { onHoveredChanged: Notices.held = hovered }

    Rectangle {
        anchors.right: parent.right
        width: root.full
        height: parent.height
        radius: height / 2
        color: Look.chosen

        // All of it, not only the button.
        Tap { onTapped: if (root.here && !fresh.running) Notices.show(root.item) }

        AppPicture {
            id: picture
            x: 5
            anchors.verticalCenter: parent.verticalCenter
            width: 24
            height: 24
            source: root.item ? root.item.picture : ""
            name: root.item ? root.item.name : ""
            ink: Look.chosenInk
        }
        Text {
            id: title
            x: 38
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, root.room - 140)
            elide: Text.ElideRight
            maximumLineCount: 1
            textFormat: Text.PlainText
            text: root.n ? Notices.words(root.n.summary) : ""
            color: Look.chosenInk
            font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
        }
        Text {
            id: body
            readonly property real spare: root.room - 140 - title.width
            visible: body.text !== "" && body.spare > 60
            anchors.left: title.right
            anchors.leftMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, body.spare)
            elide: Text.ElideRight
            maximumLineCount: 1
            textFormat: Text.PlainText
            text: root.n ? Notices.words(root.n.body).replace(/\n/g, " ") : ""
            color: Qt.alpha(Look.chosenInk, 0.8)
            font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
        }
        Rectangle {
            id: button
            anchors.right: parent.right
            anchors.rightMargin: 4
            anchors.verticalCenter: parent.verticalCenter
            width: show.width + 26
            height: 26
            radius: 13
            color: Look.chosenInk
            Accessible.role: Accessible.Button
            Accessible.name: show.text
            Accessible.onPressAction: Notices.show(root.item)
            Text {
                id: show
                anchors.centerIn: parent
                text: qsTr("Show it")
                color: Look.knob
                font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
            }
        }
    }
}
