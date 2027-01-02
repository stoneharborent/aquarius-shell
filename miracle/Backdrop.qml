// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Backdrop: the window behind all others, with the wallpaper of its screen's project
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
        wall: Projects.whose(root.screen).wall
        clear: !ToplevelManager.toplevels.values.some(w => !w.minimized && Projects.windowOn(w, root.screen))
    }
}
