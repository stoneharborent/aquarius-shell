// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Ring: how far something is, as a circle that fills up
// =============================================================================
import QtQuick
import QtQuick.Shapes

Shape {
    id: root

    property real part: 0
    property int size: 19
    property real line: 3
    property real radius: root.size / 2 - 2
    property color ink: Look.accentOnSky
    property color track: Look.cardEdge

    implicitWidth: root.size
    implicitHeight: root.size
    preferredRendererType: Shape.CurveRenderer

    component Round: ShapePath {
        property real sweep: 360
        strokeWidth: root.line
        fillColor: "transparent"
        capStyle: ShapePath.RoundCap
        PathAngleArc {
            centerX: root.size / 2
            centerY: root.size / 2
            radiusX: root.radius
            radiusY: root.radius
            startAngle: -90
            sweepAngle: sweep
        }
    }
    Round { strokeColor: root.track }
    Round { strokeColor: root.ink; sweep: Math.max(1, root.part * 360) }
}
