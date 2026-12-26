// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Arcs: how well a Wi-Fi network reaches you. The arcs that do are bright.
// =============================================================================
import QtQuick
import QtQuick.Shapes

Item {
    id: root

    // 0 is nothing at all, 1 is right next to it.
    property real strength: 0
    property int size: 21
    property color color: Look.ink

    implicitWidth: root.size
    implicitHeight: root.size

    component Arc: ShapePath {
        id: arc
        property string way
        property real from
        strokeColor: Qt.alpha(root.color, root.strength >= arc.from ? 1 : 0.28)
        strokeWidth: 1.8
        fillColor: "transparent"
        capStyle: ShapePath.RoundCap
        PathSvg { path: arc.way }
    }

    Shape {
        width: 24
        height: 24
        scale: root.size / 24
        transformOrigin: Item.TopLeft
        preferredRendererType: Shape.CurveRenderer

        Arc { from: 0; way: "M12 18.5h.01" }
        Arc { from: 0.3; way: "M9 15.2a4.3 4.3 0 0 1 6 0" }
        Arc { from: 0.55; way: "M6 12a8.5 8.5 0 0 1 12 0" }
        Arc { from: 0.8; way: "M3 8.8a12.8 12.8 0 0 1 18 0" }
    }
}
