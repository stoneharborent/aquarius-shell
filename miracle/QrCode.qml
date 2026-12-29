// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// QrCode: a code for the camera of a phone, on a small sheet of paper
// =============================================================================
// Dark on light by day and by night, because not every camera takes it the other way round.
// Each of its squares is a whole number of the screen's own dots wide, or some of them would
// be wider than others. `text` is what the phone gets, usually a web address (see qr.js).
// =============================================================================
import QtQuick

import Quickshell

import "qr.js" as Qr

Rectangle {
    id: root

    property string text: ""
    readonly property real dots: root.QsWindow.window ? root.QsWindow.window.devicePixelRatio : 1

    implicitWidth: 150
    implicitHeight: 150
    radius: 16
    color: Look.paper

    Accessible.role: Accessible.Graphic
    Accessible.name: "A code for the camera of your phone"

    Image {
        anchors.centerIn: parent
        // 9 points of paper stay free all round. The camera needs them to find the edge.
        width: implicitWidth > 0 ? Math.floor((root.width - 18) * root.dots / implicitWidth) * implicitWidth / root.dots : 0
        height: width
        smooth: false
        source: Qr.picture(root.text, String(Look.paperInk), String(Look.paper))
    }
}
