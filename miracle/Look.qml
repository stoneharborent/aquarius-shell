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
//   The first start lies on a dark sky, so it is dark whatever the time is.
//
// ONE ACCENT COLOUR, AND PEOPLE CAN CHANGE IT
//   Everything that stands out uses `accent`, or `accentOnSky` on the wallpaper.
//   Both are worked out from the one colour in desktop.json (see accent.js).
//   `warning` is not the accent: a battery that is nearly empty has to look
//   like a warning whatever colour somebody likes.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io

import "accent.js" as AccentMath

Singleton {
    id: root

    readonly property bool day: !First.open && (Desk.look === "light" || Desk.look === "sun" && Sun.up)

    // --- colours -------------------------------------------------------------
    // Stronger contrast: darker or lighter letters, and edges that can be seen.
    readonly property bool strong: Desk.strong
    readonly property color ink: root.strong ? (root.day ? "#000000" : "#FFFFFF") : root.day ? "#14212A" : "#EAF1F4"
    readonly property color quiet: root.strong ? (root.day ? "#26343C" : "#DCE6EB") : root.day ? "#4C616D" : "#A9BAC4"
    // Between the two, for the name of something that isn't on this computer.
    readonly property color faint: Qt.tint(root.quiet, Qt.alpha(root.ink, 0.4))
    readonly property string ground: root.day ? "#EDF3F5" : "#181F25"
    readonly property color accent: AccentMath.readable(Desk.accent, root.ground)
    // Whatever is switched on or chosen, and the letters on it.
    readonly property color chosen: AccentMath.filled(Desk.accent)
    readonly property color chosenInk: "#14212A"
    readonly property color warning: root.day ? "#B8420F" : "#FF8650"
    readonly property color bar: root.day ? "#DBEEF4F7" : "#A81C262E"
    readonly property color barEdge: root.strong ? Qt.alpha(root.ink, 0.6) : root.day ? "#2616303E" : "#29EAF4F8"
    readonly property color pill: root.day ? "#1816303E" : "#1AEAF4F8"
    readonly property color pillEdge: root.strong ? Qt.alpha(root.ink, 0.6) : root.day ? "#3516303E" : "#38EAF4F8"
    readonly property color ring: Qt.alpha(root.day ? root.accent : root.chosen, 0.75)

    // --- the panes of glass that open over windows -------------------------------
    readonly property color sheet: root.day ? "#F5F3F7F9" : "#E61C262E"
    readonly property color sheetEdge: root.strong ? Qt.alpha(root.ink, 0.6) : root.day ? "#3516303E" : "#38EAF4F8"
    readonly property color line: root.strong ? Qt.alpha(root.ink, 0.4) : root.day ? "#1D16303E" : "#1FEAF4F8"
    readonly property color field: root.strong ? Qt.alpha(root.ink, 0.14) : root.day ? "#1316303E" : "#14EAF4F8"
    // Under the mouse, or chosen with the arrow keys.
    readonly property color lit: Qt.alpha(root.day ? root.accent : root.chosen, 0.18)
    // The part of a switch or a slider that moves.
    readonly property color knob: "#F6F9FA"
    // Laid over everything while something in the middle asks for attention.
    readonly property color behind: "#101519"
    // Round the thing in the bar whose panel is open.
    readonly property color opened: Qt.alpha(root.day ? root.accent : root.chosen, 0.20)
    readonly property color openedEdge: Qt.alpha(root.day ? root.accent : root.chosen, 0.45)

    // What fills a disk: the system, somebody's other files, and the folders of their Drive. Those
    // lie side by side, so they go from strong to pale in four steps. By day the ground is pale
    // too, so they begin darker.
    readonly property color filled: root.day ? "#6B7F8B" : "#8FA3AF"
    readonly property color filledToo: root.day ? "#A5B5BE" : "#5D717D"
    function tone(step: int): color {
        return root.day && step === 0 ? Qt.tint(Desk.accent, Qt.alpha("#000000", 0.18)) : Qt.tint(Desk.accent, Qt.alpha("#FFFFFF", (root.day ? [0, 0, 0.27, 0.48] : [0, 0.17, 0.42, 0.62])[step]));
    }

    // On the wallpaper itself, which is dark at the top day and night.
    readonly property color scaleInk: "#C6E2EE"
    readonly property color scaleText: root.day ? "#EAF1F4" : "#A9BAC4"
    readonly property color accentOnSky: AccentMath.readable(Desk.accent, "#0A141D")
    // Words on a wallpaper that has been darkened, and how much.
    readonly property color wallInk: "#EAF1F4"
    readonly property color wallQuiet: "#B9C8D0"
    readonly property color cardEdge: "#40EAF4F8"
    readonly property color dusk: root.day ? "#800C1217" : "#590C1217"
    readonly property color space: "#05080C"
    // A code for a phone's camera is always dark on light.
    readonly property color paper: "#F4FAFC"
    readonly property color paperInk: "#10181E"
    // As black as the notch of a MacBook, and the red light on it.
    readonly property color notch: "#000000"
    readonly property color recording: "#FF8650"
    // The pane that asks something, and what dims the rest of the screen.
    readonly property color asking: root.day ? "#FAF3F7F9" : "#F51C262E"
    readonly property color dim: "#85080D11"
    // Under everything that lies above something else.
    readonly property color shadow: "#8C000000"

    // --- sizes, in points ----------------------------------------------------
    readonly property int barHeight: 48
    readonly property int barPadding: 16
    readonly property int tile: 34
    readonly property int tileRadius: 9
    readonly property int tileGap: 9
    readonly property int glyph: 18
    readonly property int glyphGap: 17
    readonly property int text: 14
    readonly property int small: 13
    readonly property int gap: 10
    readonly property int sheetRadius: 22

    // --- motion --------------------------------------------------------------
    // "Glide": calm and smooth. Or nothing at all, for whoever gets dizzy from it.
    readonly property int glide: Desk.calm ? 0 : 520
    readonly property int fade: Desk.calm ? 0 : 160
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
    // Waits a moment at the very start, because the place and the choice are
    // still being read and the first answer can be the wrong one. After that the
    // apps change together with the desktop. The browser reads its colors from
    // the file below as soon as it hears of this, so the file has to be first.
    onDayChanged: if (!Desk.app) tell.restart()
    onGnomeAccentChanged: if (!Desk.app) tell.restart()
    readonly property string gnomeAccent: AccentMath.gnomeName(Desk.accent)
    property bool started: false

    Timer {
        id: tell
        interval: root.started ? 260 : 1500
        running: !Desk.app
        onTriggered: {
            root.started = true;
            const set = ["gsettings", "set", "org.gnome.desktop.interface"];
            Quickshell.execDetached([...set, "color-scheme", root.day ? "default" : "prefer-dark"]);
            Quickshell.execDetached([...set, "accent-color", root.gnomeAccent]);
        }
    }

    // The engine asks for passwords and permissions itself, and the browser is no
    // QML. Both read here what they should look like: questions.js in session/gnome,
    // and apps/browser/window/look.mjs.
    function css(c: color): string {
        return "rgba(" + [c.r, c.g, c.b].map(part => Math.round(part * 255)).join(",") + "," + c.a.toFixed(2) + ")";
    }
    readonly property string clothes: JSON.stringify({
        ink: root.css(root.ink), quiet: root.css(root.quiet), pane: root.css(root.asking), edge: root.css(root.sheetEdge),
        field: root.css(root.field), button: root.css(root.pill), lit: root.css(root.lit), accent: root.css(root.accent),
        chosen: root.css(root.chosen), chosenInk: root.css(root.chosenInk), waiting: root.css(Qt.alpha(root.chosen, 0.45)),
        warning: root.css(root.warning), behind: root.css(Qt.alpha(root.dim, 1)), ground: root.css(root.ground), line: root.css(root.line)
    })
    onClothesChanged: if (!Desk.app) dress.restart()
    Timer { id: dress; interval: 200; running: !Desk.app; onTriggered: clothesFile.setText(root.clothes) }
    FileView {
        id: clothesFile
        path: Quickshell.env("XDG_RUNTIME_DIR") + "/miracleos-look.json"
        preload: false
        printErrors: false
    }
}
