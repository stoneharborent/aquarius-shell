// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle.qml: the new MiracleOS desktop
// =============================================================================
// Built step by step from docs/miracleos-design-2026-12-26.md. So far: the
// look and the bar (one bar on top, the wallpaper that follows the sun, the
// icons, light and dark), and of the panels the list behind the plus
// and the wall of projects. It stands beside the old desktop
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
                projects: Projects.all.map(p => ({ key: p.key, name: p.name, wall: p.wall, away: p.away, open: p.open, windows: Projects.windowsOf(p.key).length, picture: p.key in Projects.pictures })),
                part: Panels.part,
                hidden: Projects.hidden.length,
                panel: Panels.open,
                used: Desk.used,
                apps: ProjectApps.items.map(app => ({
                    id: app.key,
                    own: app.own,
                    windows: app.windows.length,
                    front: app.windows.some(w => w.activated)
                }))
            });
        }
    }
}
