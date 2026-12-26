// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Rounded: cuts whatever is inside to a rectangle with soft corners
// =============================================================================
// Without a graphics card (only on the build machines) the corners stay square.
// =============================================================================
import QtQuick
import QtQuick.Effects

Item {
    id: root

    property real radius: 14
    default property alias inside: box.data
    readonly property bool canCut: GraphicsInfo.api !== GraphicsInfo.Software

    Item {
        id: box
        anchors.fill: parent
        clip: true
        layer.enabled: root.canCut
        layer.smooth: true
        layer.effect: MultiEffect {
            maskEnabled: true
            maskSource: shape
            maskThresholdMin: 0.5
            maskSpreadAtMin: 1
        }
    }

    Item {
        id: shape
        anchors.fill: parent
        visible: false
        layer.enabled: root.canCut
        layer.smooth: true
        Rectangle { anchors.fill: parent; radius: root.radius }
    }
}
