// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// HorizonScale: how far you are, along the edge of the world
// =============================================================================
// Put its own (0, 0) where the middle of the world is.
// =============================================================================
import QtQuick
import QtQuick.Shapes

Item {
    id: root

    property real unit: 1               // one point on the 1440 wide drawing
    property var names: []
    property int at: 0

    readonly property real radius: 1690 * root.unit
    readonly property real step: 4.3
    readonly property real start: -(root.names.length - 1) / 2 * root.step
    // Where the dot is, on its way to `at`.
    property real dot: root.at
    Behavior on dot { NumberAnimation { duration: Look.glide; easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve } } }

    Accessible.role: Accessible.ProgressBar
    Accessible.name: qsTr("Step %1 of %2: %3").arg(root.at + 1).arg(root.names.length).arg(root.names[root.at])

    component Tick: Item {
        id: tick
        property real turn
        property real from: 0
        property real length: 9
        property real thick: 1
        property color ink: Look.scaleInk
        rotation: tick.turn
        Rectangle {
            x: -width / 2
            y: -root.radius - tick.length
            width: tick.thick
            height: tick.length - tick.from
            radius: tick.thick > 1 ? width / 2 : 0
            color: tick.ink
            antialiasing: true
        }
    }
    component Edge: Shape {
        id: edge
        property real sweep
        property color ink
        property real thick: 1
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            strokeColor: edge.ink
            strokeWidth: edge.thick
            capStyle: ShapePath.RoundCap
            fillColor: "transparent"
            PathAngleArc {
                radiusX: root.radius
                radiusY: root.radius
                startAngle: root.start - 90
                sweepAngle: edge.sweep
            }
        }
    }

    Edge { sweep: -2 * root.start; ink: Look.scaleInk; opacity: 0.4 }
    Repeater {
        model: (root.names.length - 1) * 8 + 1
        Tick {
            required property int index
            turn: root.start + index * root.step / 8
            opacity: 0.5
        }
    }
    Edge { sweep: Math.max(0.01, root.dot * root.step); ink: Look.accentOnSky; thick: 3 }

    Repeater {
        model: root.names

        Item {
            id: stop
            required property string modelData
            required property int index
            readonly property bool past: stop.index <= root.at
            readonly property real angle: (root.start + stop.index * root.step) * Math.PI / 180

            Tick {
                turn: root.start + stop.index * root.step
                from: -6
                length: 22
                thick: stop.past ? 3 : 1.4
                ink: stop.past ? Look.accentOnSky : Look.scaleInk
            }
            Text {
                x: Math.sin(stop.angle) * (root.radius + 38) - width / 2
                y: -Math.cos(stop.angle) * (root.radius + 38) - baselineOffset
                text: stop.modelData
                color: stop.past ? Look.wallInk : Look.wallQuiet
                font { family: Look.words; pixelSize: 15; weight: stop.index === root.at ? Font.DemiBold : Font.Medium }
            }
        }
    }

    Item {
        rotation: root.start + root.dot * root.step
        Rectangle {
            x: -16
            y: -root.radius - 16
            width: 32
            height: 32
            radius: 16
            color: "transparent"
            border { width: 2; color: Qt.alpha(Look.knob, 0.35) }
        }
        Rectangle { x: -8; y: -root.radius - 8; width: 16; height: 16; radius: 8; color: Look.knob }
    }
}
