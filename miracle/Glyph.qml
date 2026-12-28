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
        "drop": "M12 3.5c3.5 4 6 7 6 10.5a6 6 0 0 1-12 0c0-3.5 2.5-6.5 6-10.5z",
        "help": "M10.2 5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0M5 9c4.5 1.3 9.5 1.3 14 0M12 10v4.5M12 14.5l-3 5.5M12 14.5l3 5.5",
        "ear": "M7 10a5 5 0 0 1 10 0c0 3-3 4-3 7a2.8 2.8 0 0 1-5 1.7M10 10a2 2 0 0 1 4 0c0 1.5-1.5 1.8-1.5 3.2",
        "hand": "M8 13V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5a1.5 1.5 0 0 1 3 0V11m0-4a1.5 1.5 0 0 1 3 0v7c0 4-2 6-5.5 6-3 0-4.5-1.5-6-4.5L4.6 13a1.4 1.4 0 0 1 2.4-1.3L8 13",
        "info": "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 11v5.5M12 7.6h.01",
        "minus": "M6 17h12",
        "square": "M6 6h12v12H6z",
        "search": "M4.5 11a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M16 16l5 5",
        "wifi": "M3 9.5a13 13 0 0 1 18 0M6.5 13a8 8 0 0 1 11 0M10 16.5a3 3 0 0 1 4 0",
        "wifi-off": "M3 9.5a13 13 0 0 1 18 0M6.5 13a8 8 0 0 1 11 0M10 16.5a3 3 0 0 1 4 0M5 20L19 4",
        "sound": "M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6",
        "sound-off": "M4 10v4h3l5 4V6L7 10zM16 10l4 4M20 10l-4 4",
        "battery": "M4.5 8h12a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zM21 11v2",
        "bell": "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
        "moon": "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
        "sun": "M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4",
        "eye": "M2.5 12c5-7.5 14-7.5 19 0-5 7.5-14 7.5-19 0zM9.2 12a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0-5.6 0",
        "bluetooth": "M7 8l10 8-5 4.5v-17L17 8 7 16",
        "play": "M7 5l12 7-12 7z",
        "pause": "M8 5v14M16 5v14",
        "next": "M5 6l8 6-8 6zM17 6v12",
        "folder": "M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
        "page": "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
        "web": "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18",
        "power": "M12 3v9M7 6.5a8 8 0 1 0 10 0",
        "equals": "M6 9.5h12M6 14.5h12",
        "windows": "M4 5h16v14H4zM4 9h16",
        "projects": "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
        "cross": "M6 6l12 12M18 6L6 18",
        "plus": "M12 5v14M5 12h14",
        "down": "M6 9l6 6 6-6",
        "right": "M9 6l6 6-6 6",
        "lock": "M7.5 11h9a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
        "headphones": "M4 15v-2a8 8 0 0 1 16 0v2M4 15.5a1.5 1.5 0 0 1 1.5-1.5H7.5v6h-2A1.5 1.5 0 0 1 4 18.5zM20 15.5a1.5 1.5 0 0 0-1.5-1.5H16.5v6h2a1.5 1.5 0 0 0 1.5-1.5z",
        "keyboard": "M4 7h16a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 20 17H4a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 4 7zM6.5 10.5h.01M10 10.5h.01M14 10.5h.01M17.5 10.5h.01M8.5 13.8h7",
        "mouse": "M12 3.5a5.5 5.5 0 0 1 5.5 5.5v6a5.5 5.5 0 0 1-11 0V9A5.5 5.5 0 0 1 12 3.5zM12 7.5v3",
        "phone": "M9 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2",
        "controller": "M8 7.5h8a5 5 0 0 1 5 5.5c-.4 4-3.5 4.5-5 2l-.5-1h-7l-.5 1c-1.5 2.5-4.6 2-5-2a5 5 0 0 1 5-5.5zM8 10v2.5M6.75 11.25h2.5M15.5 11.25h.01",
        "speaker": "M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.7 14.5a3.3 3.3 0 1 0 6.6 0a3.3 3.3 0 1 0-6.6 0M12 7h.01",
        "screen": "M6 5h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM12 16v4M8.5 20h7",
        "window": "M6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9A2.5 2.5 0 0 1 6.5 5zM4 9.5h16",
        "part": "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4",
        "photo": "M5.5 6.5h13a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2zM8.6 12.7a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0",
        "video": "M5.5 7h7a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM14.5 10.5l6-3v9l-6-3",
        "you": "M8 8.5a4 4 0 1 0 8 0a4 4 0 1 0-8 0M4.5 20a7.5 7.5 0 0 1 15 0",
        "mic": "M12 3.5a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-5 0V6A2.5 2.5 0 0 1 12 3.5zM6 11a6 6 0 0 0 12 0M12 17v3.5",
        "drive": "M7 3h7l4 4v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 6v3M12 6v3M15 8v2",
        "back": "M15 6l-6 6 6 6",
        "tick": "M5 12.5l4.5 4.5L19 7.5",
        "dots": "M6 12h.01M12 12h.01M18 12h.01",
        "tray": "M4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M12 4v10M8 10l4 4 4-4",
        "film": "M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8 5v14M16 5v14M4 9.7h4M4 14.3h4M16 9.7h4M16 14.3h4",
        "home": "M4 11.5L12 5l8 6.5M6.5 10v9h11v-9",
        "get": "M12 5.5v12M6.8 12.5l5.2 5.2 5.2-5.2",
        "send": "M12 18.5v-12M6.8 11.5l5.2-5.2 5.2 5.2",
        "alert": "M12 5v8.5M12 18h.01",
        "book": "M12 6.5C10 5 7.5 4.5 4.5 4.5v13c3 0 5.5.5 7.5 2 2-1.5 4.5-2 7.5-2v-13c-3 0-5.5.5-7.5 2zM12 6.5v13",
        "download": "M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14",
        "card": "M7 4h7l4 4v12H7zM10 4v4M13 4v4",
        "stack": "M6 4h12a2 2 0 0 1 2 2v.6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM6 9.7h12a2 2 0 0 1 2 2v.6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-.6a2 2 0 0 1 2-2zM6 15.4h12a2 2 0 0 1 2 2v.6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-.6a2 2 0 0 1 2-2zM7.5 17.7h3",
        "disk": "M7 6h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM7.5 14.5h5M16.5 14.5h.01",
        "eject": "M6 15h12L12 7zM6 18.5h12",
        "box": "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8M8 6l8 4"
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
