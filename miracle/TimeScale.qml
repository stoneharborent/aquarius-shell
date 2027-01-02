// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// TimeScale: the fine scale above the edge of the world, with now in the accent
// =============================================================================
// Its own middle is the centre of the world, so everything on it is turned to
// its place. A short line is a quarter of an hour, a long one an hour.
// =============================================================================
import QtQuick
import QtQuick.Shapes

Item {
    id: root

    required property real unit         // one point on the 1440 by 900 drawing
    required property real degrees      // where the sun is

    readonly property real radius: 1866 * root.unit

    // One line, standing on the scale at `turn` degrees from noon.
    component Tick: Item {
        id: tick
        property real turn
        property real length
        property real thick: 1
        property color ink: Look.scaleInk

        rotation: tick.turn

        Rectangle {
            x: -width / 2
            y: -root.radius - height
            width: tick.thick
            height: tick.length * root.unit
            radius: tick.thick > 1 ? width / 2 : 0
            color: tick.ink
            antialiasing: true
        }
    }

    Shape {
        preferredRendererType: Shape.CurveRenderer
        opacity: 0.30

        ShapePath {
            strokeColor: Look.scaleInk
            strokeWidth: 1
            fillColor: "transparent"
            PathAngleArc {
                radiusX: root.radius
                radiusY: root.radius
                startAngle: -116
                sweepAngle: 52
            }
        }
    }

    Repeater {
        model: 97

        Tick {
            required property int index
            turn: (index - 48) * 0.4875
            length: index % 4 === 0 ? 22 : 9
            opacity: 0.55
        }
    }

    Repeater {
        model: [[-9, "3 AM"], [-6, "6 AM"], [-3, "9 AM"], [0, qsTr("Noon")], [3, "3 PM"], [6, "6 PM"], [9, "9 PM"]]

        Text {
            required property var modelData
            readonly property real angle: modelData[0] * 1.95 * Math.PI / 180

            x: Math.sin(angle) * (root.radius + 46 * root.unit) - width / 2
            y: -Math.cos(angle) * (root.radius + 46 * root.unit) - baselineOffset
            text: modelData[1]
            color: Look.scaleText
            font { family: Look.numbers; pixelSize: Math.round(16 * root.unit) }
        }
    }

    Tick {
        turn: root.degrees
        length: 34
        thick: 3
        ink: Look.accentOnSky
    }
}
