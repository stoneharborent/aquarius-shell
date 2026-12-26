// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SettingParts: a few things next to each other, one of them chosen
// =============================================================================
// They share the whole width. `options` is [[key, words]].
// =============================================================================
import QtQuick

Rectangle {
    id: root

    property var options: []
    property string chosen: ""

    signal use(string key)

    width: parent ? parent.width : 0
    height: 42
    radius: 13
    color: Look.field

    Row {
        x: 3
        y: 3
        Repeater {
            model: root.options
            Rectangle {
                id: one
                required property var modelData
                readonly property bool on: root.chosen === one.modelData[0]
                width: (root.width - 6) / root.options.length
                height: 36
                radius: 10
                color: one.on ? Look.chosen : hover.hovered ? Look.lit : "transparent"
                Accessible.role: Accessible.RadioButton
                Accessible.name: one.modelData[1]
                Accessible.checked: one.on
                Accessible.onPressAction: root.use(one.modelData[0])
                Text {
                    anchors.centerIn: parent
                    width: Math.min(implicitWidth, parent.width - 10)
                    elide: Text.ElideRight
                    text: one.modelData[1]
                    color: one.on ? Look.chosenInk : Look.ink
                    font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                }
                HoverHandler { id: hover }
                Tap { onTapped: root.use(one.modelData[0]) }
            }
        }
    }
}
