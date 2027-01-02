// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Choice: a few things next to each other, one of them chosen
// =============================================================================
// `options` is [[key, glyph, words]].
// =============================================================================
import QtQuick

Rectangle {
    id: root

    property var options: []
    property string chosen: ""

    signal use(key: string)

    width: row.width + 8
    height: 44
    radius: 15
    color: Look.field

    Row {
        id: row
        x: 4
        y: 4
        spacing: 4

        Repeater {
            model: root.options

            Rectangle {
                id: one

                required property var modelData
                readonly property bool on: root.chosen === one.modelData[0]

                width: inside.width + 24
                height: 36
                radius: 11
                color: one.on ? Look.chosen : hover.hovered ? Look.lit : "transparent"

                Accessible.role: Accessible.RadioButton
                Accessible.name: words.text
                Accessible.checked: one.on
                Accessible.onPressAction: root.use(one.modelData[0])

                Row {
                    id: inside
                    anchors.centerIn: parent
                    spacing: 8
                    Glyph { anchors.verticalCenter: parent.verticalCenter; size: 18; name: one.modelData[1]; color: words.color }
                    Text {
                        id: words
                        anchors.verticalCenter: parent.verticalCenter
                        text: one.modelData[2]
                        color: one.on ? Look.chosenInk : Look.ink
                        font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                    }
                }
                HoverHandler { id: hover }
                Tap { onTapped: root.use(one.modelData[0]) }
            }
        }
    }
}
