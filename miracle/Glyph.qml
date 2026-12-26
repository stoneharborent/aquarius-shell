// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Glyph: one of the fine line drawings in the bar
// =============================================================================
// Drawn on a 24 by 24 grid with a 1.6 line, in whatever colour it is given.
// `rest` is a second part in its own colour, for things like a crossed-out line.
// =============================================================================
import QtQuick
import QtQuick.Shapes

Item {
    id: root

    property string name: ""
    property int size: Look.glyph
    property real line: 1.6
    property color color: Look.ink

    readonly property var drawings: ({
        "search": "M4.5 11a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M16 16l5 5",
        "wifi": "M3 9.5a13 13 0 0 1 18 0M6.5 13a8 8 0 0 1 11 0M10 16.5a3 3 0 0 1 4 0",
        "wifi-off": "M3 9.5a13 13 0 0 1 18 0M6.5 13a8 8 0 0 1 11 0M10 16.5a3 3 0 0 1 4 0M5 20L19 4",
        "sound": "M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6",
        "sound-off": "M4 10v4h3l5 4V6L7 10zM16 10l4 4M20 10l-4 4",
        "battery": "M4.5 8h12a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zM21 11v2",
        "bell": "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
        "plus": "M12 5v14M5 12h14",
        "down": "M6 9l6 6 6-6",
        "right": "M9 6l6 6-6 6",
        "back": "M15 6l-6 6 6 6",
        "tick": "M5 12.5l4.5 4.5L19 7.5",
        "dots": "M6 12h.01M12 12h.01M18 12h.01",
        "tray": "M4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M12 4v10M8 10l4 4 4-4"
    })

    implicitWidth: root.size
    implicitHeight: root.size

    Shape {
        width: 24
        height: 24
        scale: root.size / 24
        transformOrigin: Item.TopLeft
        preferredRendererType: Shape.CurveRenderer

        ShapePath {
            strokeColor: root.color
            strokeWidth: root.line
            fillColor: "transparent"
            capStyle: ShapePath.RoundCap
            joinStyle: ShapePath.RoundJoin

            PathSvg { path: root.drawings[root.name] || "" }
        }
    }
}
