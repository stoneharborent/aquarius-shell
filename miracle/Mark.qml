// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Mark: the MiracleOS mark, a star in two halves
// =============================================================================
// The left half is the light, the right half the accent colour, so it changes
// when that is changed in Settings. This is the small, flat one for the bar,
// with the wider gap that belongs to small sizes. Never close the gap: in one
// piece it looks like somebody else's mark.
// =============================================================================
import QtQuick
import QtQuick.Shapes

Item {
    id: root

    property int size: 22
    property color ink: Look.ink
    property color accent: Look.accent

    implicitWidth: root.size
    implicitHeight: root.size

    Accessible.role: Accessible.Graphic
    Accessible.name: "MiracleOS"

    Shape {
        width: 100
        height: 100
        scale: root.size / 100
        transformOrigin: Item.TopLeft
        preferredRendererType: Shape.CurveRenderer

        ShapePath {
            strokeWidth: -1
            fillColor: root.ink
            PathSvg { path: "M47 4C40 31.6 33 40.8 12 50C33 59.2 40 68.4 47 96Z" }
        }
        ShapePath {
            strokeWidth: -1
            fillColor: root.accent
            PathSvg { path: "M53 4C60 31.6 67 40.8 88 50C67 59.2 60 68.4 53 96Z" }
        }
    }
}
