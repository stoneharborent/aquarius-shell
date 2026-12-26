// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle.qml: the new MiracleOS desktop
// =============================================================================
// Built step by step from docs/miracleos-design-2026-12-26.md. So far it is the
// first step, the look and the bar: one bar on top, the wallpaper that follows
// the sun, the icons, and light and dark. It stands beside the old desktop
// (shell.qml), which is untouched, and nothing starts it by itself yet.
//
//   qs -p miracle.qml
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Io

import "miracle"

ShellRoot {
    Variants {
        model: Quickshell.screens

        Scope {
            id: perScreen
            required property var modelData

            Backdrop { screen: perScreen.modelData }
            Bar { screen: perScreen.modelData }
        }
    }

    // qs -p miracle.qml ipc call miracle status
    // What the desktop believes right now, for the checks and for bug reports.
    IpcHandler {
        target: "miracle"

        function status(): string {
            return JSON.stringify({
                time: Qt.formatDateTime(Sun.now, "yyyy-MM-dd HH:mm"),
                zone: Sun.zone,
                place: Sun.place,
                sun: Math.round(Sun.altitude * 10) / 10,
                look: Look.day ? "light" : "dark",
                accent: String(Look.accent),
                project: Desk.projectName,
                apps: ProjectApps.items.map(app => ({
                    id: app.key,
                    windows: app.windows.length,
                    front: app.windows.some(w => w.activated)
                }))
            });
        }
    }
}
