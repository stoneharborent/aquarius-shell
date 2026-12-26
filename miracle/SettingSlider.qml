// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SettingSlider: a thin line with a knob on it
// =============================================================================
// `steps` makes it stop at that many places.
// =============================================================================
import QtQuick

Item {
    id: root

    property string label: ""
    property real level: 0
    property int steps: 0
    // What is heard or measured right now, drawn inside it. Less than 0 is nothing.
    property real live: -1

    signal moved(real level)

    readonly property real shown: Math.max(0, Math.min(1, root.level))
    readonly property int span: root.width - 22

    function move(x: real): void {
        const to = Math.max(0, Math.min(1, (x - 11) / root.span));
        root.moved(root.steps > 1 ? Math.round(to * (root.steps - 1)) / (root.steps - 1) : to);
    }

    width: parent ? parent.width : 0
    height: 26
    activeFocusOnTab: true
    Keys.onLeftPressed: root.move(11 + (root.shown - (root.steps > 1 ? 1 / (root.steps - 1) : 0.05)) * root.span)
    Keys.onRightPressed: root.move(11 + (root.shown + (root.steps > 1 ? 1 / (root.steps - 1) : 0.05)) * root.span)

    Accessible.role: Accessible.Slider
    Accessible.name: root.label
    Accessible.description: Math.round(root.shown * 100) + "%"
    Accessible.onIncreaseAction: root.move(11 + (root.shown + 0.05) * root.span)
    Accessible.onDecreaseAction: root.move(11 + (root.shown - 0.05) * root.span)

    Rectangle {
        anchors.verticalCenter: parent.verticalCenter
        width: parent.width
        height: 6
        radius: 3
        color: Qt.alpha(Look.ink, 0.16)
        Rectangle { width: knob.x + 11; height: 6; radius: 3; color: root.live < 0 ? Look.chosen : Qt.alpha(Look.chosen, 0.35) }
        Rectangle { visible: root.live >= 0; width: (knob.x + 11) * Math.min(1, root.live); height: 6; radius: 3; color: Look.chosen }
    }
    Repeater {
        model: root.steps
        Rectangle {
            required property int index
            x: 11 + root.span * index / (root.steps - 1) - 2
            anchors.verticalCenter: parent.verticalCenter
            width: 4
            height: 4
            radius: 2
            color: Qt.alpha(Look.ink, 0.45)
        }
    }
    Rectangle {
        id: knob
        x: root.span * root.shown
        anchors.verticalCenter: parent.verticalCenter
        width: 22
        height: 22
        radius: 11
        color: Look.knob
        border { width: root.activeFocus ? 2 : 1; color: root.activeFocus ? Look.accent : Qt.alpha(Look.chosenInk, 0.18) }
    }
    MouseArea {
        anchors.fill: parent
        preventStealing: true
        onPressed: event => root.move(event.x)
        onPositionChanged: event => root.move(event.x)
    }
}
