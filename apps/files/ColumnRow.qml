// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// ColumnRow: one file in a column
// =============================================================================
import QtQuick

import "../../miracle"
import "plan.js" as Plan

Item {
    id: root

    required property var view
    required property var strip
    required property var file
    // Whether somebody works in its column, and whether the way goes on through it.
    required property bool own
    required property bool passed

    // The mouse rests on a name that has no room here. The strip shows all of it.
    readonly property bool cut: hands.near && name.visible && name.truncated && !root.view.load.hanging
    readonly property alias word: name
    onCutChanged: root.strip.spell(root)
    Component.onDestruction: if (root.cut) root.strip.spell(null)

    readonly property bool on: root.own && !!root.view.isChosen[root.file.path]
    readonly property bool named: root.view.renaming === root.file.path
    readonly property color ink: root.on ? Look.chosenInk : Look.ink

    opacity: root.file.hidden || Memory.cut && Memory.copied.includes(root.file.path) ? 0.5 : 1

    Accessible.role: Accessible.ListItem
    Accessible.name: root.file.name
    Accessible.description: Words.stands(sign.mark, root.file.folder)
    Accessible.selected: root.on || root.passed
    Accessible.onPressAction: root.view.tapped(root.file, 1, 0)

    Rectangle {
        anchors.fill: parent
        radius: 11
        color: root.on ? Look.chosen : root.passed ? Look.pill : hands.near ? Look.lit : "transparent"
        border { width: hands.over ? 2 : 0; color: Look.accent }
    }
    Glyph {
        visible: root.file.folder
        x: 14
        anchors.verticalCenter: parent.verticalCenter
        size: 19
        name: Plan.glyphOf(root.file)
        color: root.on ? root.ink : Look.accent
        opacity: Plan.seenOf(root.file, sign.mark)
    }
    Loader {
        active: !root.file.folder
        x: 8
        anchors.verticalCenter: parent.verticalCenter
        width: 31
        height: 22
        sourceComponent: FilePicture { radius: 5; glyph: 15; badge: false; file: root.file; ink: root.on ? root.ink : Look.quiet }
    }
    Text {
        id: name
        visible: !root.named
        x: 48
        width: parent.width - x - (root.file.folder ? 28 : 12) - (sign.visible ? 24 : 0)
        anchors.verticalCenter: parent.verticalCenter
        elide: Text.ElideMiddle
        textFormat: Text.PlainText
        text: Plan.shortName(root.file)
        color: root.file.away && !root.on ? Look.faint : root.ink
        font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
    }
    CloudSign { id: sign; anchors { right: parent.right; rightMargin: root.file.folder ? 28 : 10; verticalCenter: parent.verticalCenter } mark: Worker.markOf(root.file); on: root.on; opacity: root.named ? 0 : 1 }
    Glyph {
        // A folder in the Trash has to come back before it opens.
        visible: root.file.folder && !root.named && !root.view.bin
        anchors { right: parent.right; rightMargin: 9; verticalCenter: parent.verticalCenter }
        size: 13
        line: 1.8
        name: "right"
        color: root.on ? root.ink : Look.quiet
    }
    Hands { id: hands; view: root.view; file: root.file }
    Loader {
        active: root.named
        x: 39
        anchors.verticalCenter: parent.verticalCenter
        width: parent.width - x - 4
        sourceComponent: NameField { view: root.view; file: root.file }
    }
}
