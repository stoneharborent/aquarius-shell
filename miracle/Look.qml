// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Look: every colour, size and typeface of the MiracleOS desktop
// =============================================================================
// The values come from docs/miracleos-design-2026-12-26.md, where Royce picked
// them one by one. This is the only file in miracle/ that may hold a colour.
//
// LIGHT BY DAY, DARK AFTER SUNSET
//   `day` decides, and every colour below follows it. The rest of the apps are
//   told through GNOME's own light or dark setting, which they already obey.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell

Singleton {
    id: root

    readonly property bool day: Desk.look === "light" || Desk.look === "sun" && Sun.up

    // --- colours -------------------------------------------------------------
    readonly property color ink: root.day ? "#14212A" : "#EAF1F4"
    readonly property color quiet: root.day ? "#4C616D" : "#A9BAC4"
    readonly property color orange: "#FF8650"
    readonly property color bar: root.day ? "#DBEEF4F7" : "#A81C262E"
    readonly property color barEdge: root.day ? "#2616303E" : "#29EAF4F8"
    readonly property color pill: root.day ? "#1816303E" : "#1AEAF4F8"
    readonly property color pillEdge: root.day ? "#3516303E" : "#38EAF4F8"
    readonly property color ring: root.day ? "#BF3A8CAE" : "#BFC6E2EE"

    // On the wallpaper itself, which is dark at the top day and night.
    readonly property color scaleInk: "#C6E2EE"
    readonly property color scaleText: root.day ? "#EAF1F4" : "#A9BAC4"
    readonly property color space: "#05080C"

    // --- sizes, in points ----------------------------------------------------
    readonly property int barHeight: 48
    readonly property int barPadding: 16
    readonly property int tile: 34
    readonly property int tileRadius: 9
    readonly property int tileGap: 9
    readonly property int glyph: 18
    readonly property int glyphGap: 17
    readonly property int text: 14

    // --- motion --------------------------------------------------------------
    // "Glide": calm and smooth.
    readonly property int glide: 520
    readonly property var glideCurve: [0.25, 0.1, 0.1, 1, 1, 1]

    // --- type ----------------------------------------------------------------
    // Figtree for words, Saira for numbers. Both come along with the desktop.
    readonly property string words: figtree.status === FontLoader.Ready ? figtree.name : "sans-serif"
    readonly property string numbers: saira.status === FontLoader.Ready ? saira.name : "sans-serif"

    FontLoader { id: figtree; source: "art/fonts/Figtree-Regular.ttf" }
    FontLoader { source: "art/fonts/Figtree-Medium.ttf" }
    FontLoader { source: "art/fonts/Figtree-SemiBold.ttf" }
    FontLoader { id: saira; source: "art/fonts/Saira-Regular.ttf" }
    FontLoader { source: "art/fonts/Saira-Light.ttf" }
    FontLoader { source: "art/fonts/Saira-Medium.ttf" }

    // --- telling the other apps ----------------------------------------------
    // Waits a moment, because at the very start the place and the choice are
    // still being read and the first answer can be the wrong one.
    onDayChanged: tell.restart()

    Timer {
        id: tell
        interval: 1500
        running: true
        onTriggered: Quickshell.execDetached(["gsettings", "set", "org.gnome.desktop.interface",
            "color-scheme", root.day ? "default" : "prefer-dark"])
    }
}
