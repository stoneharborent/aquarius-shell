// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Tile: one file in the grid, with a picture of what is in it
// =============================================================================
import QtQuick

import "../../miracle"
import "plan.js" as Plan

Item {
    id: root

    required property var view
    required property var file
    property int high: 106

    readonly property bool on: !!root.view.isChosen[root.file.path]
    readonly property bool named: root.view.renaming === root.file.path

    Accessible.role: Accessible.ListItem
    Accessible.name: name.text
    Accessible.description: Words.stands(picture.mark, root.file.folder)
    Accessible.selected: root.on
    Accessible.onPressAction: root.view.pick(root.file.path, "only")

    // Cut files are half gone already.
    opacity: root.file.hidden || Memory.cut && Memory.copied.includes(root.file.path) ? 0.5 : 1

    FilePicture {
        id: picture
        width: parent.width
        height: root.high
        file: root.file
        lit: hands.near || hands.over
    }
    Rectangle {
        visible: root.on || hands.over
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: -3 }
        height: root.high + 6
        radius: 12
        color: "transparent"
        border { width: 3; color: Look.accent }
    }
    Text {
        id: name
        visible: !root.named
        x: 2
        y: root.high + 8
        width: parent.width - 4
        elide: Text.ElideMiddle
        textFormat: Text.PlainText
        text: Plan.shortName(root.file)
        color: root.file.away && !root.on ? Look.faint : Look.ink
        font { family: Look.words; pixelSize: Look.text; weight: root.on ? Font.DemiBold : Font.Normal }
    }
    Hands { id: hands; view: root.view; file: root.file; anchors.bottomMargin: 20 }
    Loader {
        active: root.named
        x: -4
        y: root.high + 3
        width: parent.width + 8
        sourceComponent: NameField { view: root.view; file: root.file }
    }
}
