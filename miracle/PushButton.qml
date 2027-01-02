// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// PushButton: a word to click on. `main` is the one Return stands for.
// =============================================================================
import QtQuick

Rectangle {
    id: root

    property string label: ""
    property bool main: false
    property bool ready: true

    signal use()

    implicitWidth: words.implicitWidth + 32
    height: 38
    radius: Math.min(14, height * 0.3)
    color: root.main ? Look.chosen : hover.hovered && root.ready ? Look.lit : Look.pill
    opacity: root.ready ? 1 : 0.45
    scale: press.pressed ? 0.97 : 1
    Behavior on scale { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }

    Accessible.role: Accessible.Button
    Accessible.name: root.label
    Accessible.onPressAction: if (root.ready) root.use()

    Text {
        id: words
        anchors.centerIn: parent
        width: Math.min(implicitWidth, parent.width - 16)
        elide: Text.ElideRight
        text: root.label
        color: root.main ? Look.chosenInk : Look.ink
        font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
    }
    HoverHandler { id: hover }
    Tap { id: press; enabled: root.ready; onTapped: root.use() }
}
