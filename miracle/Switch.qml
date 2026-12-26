// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Switch: on or off
// =============================================================================
import QtQuick

Rectangle {
    id: root

    property bool on: false
    property string label: ""

    signal use()

    width: 42
    height: 24
    radius: 12
    color: root.on ? Look.chosen : Qt.alpha(Look.ink, 0.22)

    Accessible.role: Accessible.CheckBox
    Accessible.name: root.label
    Accessible.checked: root.on
    Accessible.onPressAction: root.use()

    Rectangle {
        x: root.on ? 21 : 3
        y: 3
        width: 18
        height: 18
        radius: 9
        color: root.on ? Look.chosenInk : Look.knob
        Behavior on x { NumberAnimation { duration: Look.fade } }
    }
    TapHandler { gesturePolicy: TapHandler.ReleaseWithinBounds; onTapped: root.use() }
}
