// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Backdrop: the window behind all others, with the open project's wallpaper
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Wayland

PanelWindow {
    id: root

    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    exclusionMode: ExclusionMode.Ignore
    color: Look.space

    WlrLayershell.namespace: "miracle-backdrop"
    WlrLayershell.layer: WlrLayer.Background

    Wallpaper {
        anchors.fill: parent
        wall: Projects.current.wall
        clear: !ToplevelManager.toplevels.values.some(w => !w.minimized)
    }
}
