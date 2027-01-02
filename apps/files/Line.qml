// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Line: one file in the list
// =============================================================================
import QtQuick

import "../../miracle"
import "plan.js" as Plan

Item {
    id: root

    required property var view
    required property var file
    // Where the columns end, counted from the right. 0 is a column there is no room for.
    required property var columns

    readonly property bool on: !!root.view.isChosen[root.file.path]
    readonly property bool named: root.view.renaming === root.file.path
    readonly property color ink: root.on ? Look.chosenInk : Look.ink
    readonly property color quiet: root.on ? Look.chosenInk : Look.quiet

    height: 46
    opacity: root.file.hidden || Memory.cut && Memory.copied.includes(root.file.path) ? 0.5 : 1

    Accessible.role: Accessible.ListItem
    Accessible.name: root.file.name
    Accessible.description: Words.stands(picture.mark, root.file.folder)
    Accessible.selected: root.on
    Accessible.onPressAction: root.view.pick(root.file.path, "only")

    Rectangle {
        anchors.fill: parent
        radius: 14
        color: root.on ? Look.chosen : hands.near ? Look.lit : "transparent"
        border { width: hands.over ? 2 : 0; color: Look.accent }
    }
    FilePicture {
        id: picture
        x: 12
        anchors.verticalCenter: parent.verticalCenter
        width: 46
        height: 32
        radius: 7
        glyph: 18
        badge: false
        file: root.file
        ink: root.on ? Look.chosenInk : root.file.folder ? Look.accent : Look.quiet
    }
    Text {
        visible: !root.named
        x: 70
        width: parent.width - x - root.columns.name - 14 - (mark.visible ? 26 : 0)
        anchors.verticalCenter: parent.verticalCenter
        elide: Text.ElideMiddle
        textFormat: Text.PlainText
        text: Plan.shortName(root.file)
        color: root.file.away && !root.on ? Look.faint : root.ink
        font { family: Look.words; pixelSize: Look.text; weight: root.on ? Font.DemiBold : Font.Medium }
    }
    CloudSign { id: mark; x: parent.width - root.columns.name - 14 - width; anchors.verticalCenter: parent.verticalCenter; mark: picture.mark; on: root.on; opacity: root.named ? 0 : 1 }
    Repeater {
        model: [["length", picture.fact.seconds > 0 ? Plan.lengthText(picture.fact.seconds) : ""], ["size", root.file.folder ? "" : Plan.sizeText(root.file.size)], ["new", Words.day(root.file.changed, false)]]
        Text {
            required property var modelData
            visible: root.columns[modelData[0]] > 0
            anchors { right: parent.right; rightMargin: root.columns[modelData[0]]; verticalCenter: parent.verticalCenter }
            text: modelData[1]
            color: root.quiet
            font { family: Look.numbers; pixelSize: Look.text }
        }
    }
    Hands { id: hands; view: root.view; file: root.file }
    Loader {
        active: root.named
        x: 61
        anchors.verticalCenter: parent.verticalCenter
        width: parent.width - x - root.columns.name
        sourceComponent: NameField { view: root.view; file: root.file }
    }
}
