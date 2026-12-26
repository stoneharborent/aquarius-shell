// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Mark: the MiracleOS mark, two peaks that cross and make an M
// =============================================================================
// A PLACEHOLDER: the final symbol is still being drawn. One part of it will be
// in the accent colour too.
// The small, flat version for the bar. The glass one is for start-up.
// =============================================================================
import QtQuick
import QtQuick.Shapes

Item {
    id: root

    property int size: 22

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
            strokeColor: Look.ink
            strokeWidth: 17
            fillColor: "transparent"
            capStyle: ShapePath.RoundCap
            joinStyle: ShapePath.RoundJoin
            PathSvg { path: "M12 80L34 24L56 80" }
        }
        ShapePath {
            strokeColor: Look.accent
            strokeWidth: 17
            fillColor: "transparent"
            capStyle: ShapePath.RoundCap
            joinStyle: ShapePath.RoundJoin
            PathSvg { path: "M44 80L66 24L88 80" }
        }
    }
}
