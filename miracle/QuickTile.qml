// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// QuickTile: something to switch on or off, and how it is doing
// =============================================================================
import QtQuick

Rectangle {
    id: root

    property string glyph: ""
    property string label: ""
    property string doing: ""
    property bool on: false
    // This Mac has it.
    property bool there: true
    // A click opens its page. Without this it is a switch.
    property bool more: false

    signal use()

    width: 172
    height: 64
    radius: 16
    color: root.on ? Look.chosen : Look.field
    opacity: root.there ? 1 : 0.55
    scale: tap.pressed ? 0.97 : 1
    Behavior on scale { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }

    Accessible.role: root.more ? Accessible.Button : Accessible.CheckBox
    Accessible.name: root.label
    Accessible.description: root.doing
    Accessible.checked: root.on
    Accessible.onPressAction: if (root.there) root.use()

    readonly property color ink: root.on ? Look.chosenInk : Look.ink

    Glyph { x: 14; anchors.verticalCenter: parent.verticalCenter; size: 22; name: root.glyph; color: root.ink }
    Text {
        x: 48
        y: 13
        text: root.label
        color: root.ink
        font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
    }
    Text {
        x: 48
        y: 33
        width: parent.width - 48 - (root.more ? 34 : 10)
        elide: Text.ElideRight
        textFormat: Text.PlainText
        text: root.doing
        color: root.on ? Qt.alpha(Look.chosenInk, 0.78) : Look.quiet
        font { family: Look.words; pixelSize: Look.small }
    }
    Glyph {
        visible: root.more
        anchors.right: parent.right
        anchors.rightMargin: 12
        anchors.verticalCenter: parent.verticalCenter
        size: 16
        name: "right"
        color: root.on ? Qt.alpha(Look.chosenInk, 0.78) : Look.quiet
    }
    Tap { id: tap; enabled: root.there; onTapped: root.use() }
}
