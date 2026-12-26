// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SettingsWindow: the window that Settings is in
// =============================================================================
import QtQuick

import Quickshell

FloatingWindow {
    id: root

    title: qsTr("Settings")
    implicitWidth: 930
    // As tall as the drawing, or what fits below the bar.
    implicitHeight: Math.min(832, (root.screen ? root.screen.height : 900) - Look.barHeight - 2 * Look.gap)
    minimumSize: Qt.size(700, 460)
    color: "transparent"
    onClosed: Settings.open = false

    SettingsView {
        anchors.fill: parent
        filling: root.maximized || root.fullscreen
        focus: true
        onMoved: root.startSystemMove()
        onSized: edges => root.startSystemResize(edges)
        onHidden: root.minimized = true
        onFilled: root.maximized = !root.maximized
        onClosed: Settings.open = false
    }
}
