// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Sheet: the pane of glass every panel is made of
// =============================================================================
// Put the panel's contents inside, and say where it hangs and how big it is.
// A click anywhere else, or Escape, puts it away.
//
// Its window covers the whole screen, the bar too, so that something can be
// dragged from the panel into the bar. But the bar's own strip is left out of
// what it catches, so a click there still reaches the bar.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Wayland

PanelWindow {
    id: root

    required property string name
    property int from: 0
    property int wide: 400
    property int tall: 400
    // What gets the keyboard when the panel opens.
    property Item first: pane
    // Things that may leave the panel, like an icon that is being dragged.
    property alias above: over.data
    default property alias inside: pane.data

    readonly property bool open: Panels.open === root.name

    // What Escape does. A panel may have something smaller to close first.
    property var leave: () => Panels.close()

    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    color: "transparent"
    mask: Region {
        y: Look.barHeight
        width: root.width
        height: root.height - Look.barHeight
    }

    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "miracle-" + root.name
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: root.open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    BackgroundEffect.blurRegion: Region { item: root.open ? pane : null; radius: Look.sheetRadius }

    Component.onCompleted: Qt.callLater(() => root.first.forceActiveFocus())

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        onPressed: Panels.close()
    }

    // The same numbers as in art/source/draw-shadow.py.
    BorderImage {
        anchors.fill: pane
        anchors.margins: -110
        opacity: pane.opacity
        source: "art/shadow.png"
        border { left: 200; right: 200; top: 200; bottom: 200 }
    }

    FocusScope {
        id: pane

        // Comes down out of the bar, and is simply gone when it closes.
        property real arrived: 0
        x: Math.min(root.from, root.width - width - Look.gap)
        y: Look.barHeight + Look.gap - Math.round((1 - pane.arrived) * 14)
        width: root.wide
        height: root.tall
        opacity: root.open ? Math.min(1, pane.arrived * 1.6) : 0

        NumberAnimation on arrived {
            to: 1
            duration: Look.glide
            easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve }
        }
        Behavior on opacity {
            enabled: !root.open
            NumberAnimation { duration: Look.fade }
        }

        Keys.onEscapePressed: root.leave()

        // Its own empty parts are not "anywhere else".
        MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons }

        Rectangle {
            anchors.fill: parent
            z: -1
            radius: Look.sheetRadius
            color: Look.sheet
            border.width: 1
            border.color: Look.sheetEdge
        }
    }

    Item { id: over; anchors.fill: parent }
}
