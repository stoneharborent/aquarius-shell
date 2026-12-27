// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FirstStart: the very first start, one question at a time
// =============================================================================
// It lies over everything, on your own sunrise. The scale along the edge of the
// world shows how far you are, and when you are done the desktop comes up
// from behind it.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Wayland

PanelWindow {
    id: root

    // Every screen is covered, but it is asked on one of them.
    readonly property bool here: root.screen === Quickshell.screens[0]

    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "miracle-first-start"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: First.open && root.here ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None

    Item {
        id: stage

        anchors.fill: parent
        opacity: First.open ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Look.glide * 2; easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve } } }

        Rectangle { anchors.fill: parent; color: Look.space }
        Image {
            anchors.fill: parent
            source: "art/wallpaper/sunrise.jpg"
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
        }
        Loader {
            anchors.fill: parent
            active: !Desk.calm
            sourceComponent: Stars { playing: First.open }
        }
        // Whatever is under it must not be clicked.
        MouseArea { anchors.fill: parent; hoverEnabled: true }

        Loader {
            anchors.fill: parent
            active: root.here
            focus: true
            sourceComponent: FirstSteps {}
        }
    }
}
