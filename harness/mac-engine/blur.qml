// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// One see-through panel that asks for blur behind it, and nothing else. Only
// for miracle.sh, to see whether the engine does it and what it costs.
import QtQuick

import Quickshell
import Quickshell.Wayland

ShellRoot {
    PanelWindow {
        id: panel
        anchors.right: true
        anchors.bottom: true
        margins.right: 60
        margins.bottom: 60
        implicitWidth: 500
        implicitHeight: 360
        color: "transparent"

        BackgroundEffect.blurRegion: Region { item: sheet; radius: 22 }

        Rectangle {
            id: sheet
            anchors.fill: parent
            radius: 22
            color: Qt.rgba(0.11, 0.15, 0.18, 0.6)
        }
    }
}
