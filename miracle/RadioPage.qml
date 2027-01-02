// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// RadioPage: what the Wi-Fi page and the Bluetooth page have in common
// =============================================================================
// A way back, a name, a switch, and a list that is as long as it needs to be.
// The rows stay the same ones while the list changes around them, or a
// password would be gone every time a neighbor's network comes or goes.
//
// The arrow keys choose a row and Return uses it. Escape first closes what is
// unfolded, and then goes back.
// =============================================================================
import QtQuick

import Quickshell

FocusScope {
    id: root

    property string title: ""
    property bool on: false
    property bool there: true
    // There is nothing to go back to.
    property bool alone: false
    // The keys go to it as soon as it is there.
    property bool wantsKeys: true
    // Shown in place of the list.
    property string instead: ""
    property var items: []
    property Component row
    property int tallest: 600
    // Goes under the list.
    default property alias foot: feet.data

    property int at: -1
    // Something is unfolded, and this closes it.
    property bool unfolded: false
    signal fold()

    signal back()
    signal use()

    function leave(): void {
        if (root.unfolded) {
            root.fold();
            root.forceActiveFocus();
        } else {
            root.back();
        }
    }
    function step(by: int): void {
        root.at = Math.max(0, Math.min(rows.count - 1, root.at + by));
        const row = rows.itemAt(root.at);
        if (row)
            flick.contentY = Math.max(0, Math.min(flick.contentHeight - flick.height, Math.max(row.y + row.height - flick.height, Math.min(row.y, flick.contentY))));
    }

    width: 396
    height: 70 + flick.height + (feet.childrenRect.height > 0 ? feet.childrenRect.height : 0) + 16
    focus: true

    Component.onCompleted: if (root.wantsKeys) root.forceActiveFocus()
    Keys.onDownPressed: if (!root.unfolded) root.step(1)
    Keys.onUpPressed: if (!root.unfolded) root.step(-1)
    Keys.onReturnPressed: event => {
        const row = rows.itemAt(root.at);
        event.accepted = row !== null;
        if (row)
            row.use();
    }
    Keys.onLeftPressed: if (!root.unfolded) root.back()

    Rectangle {
        visible: !root.alone
        x: 12
        y: 14
        width: 40
        height: 40
        radius: 12
        color: away.hovered ? Look.lit : "transparent"
        Accessible.role: Accessible.Button
        Accessible.name: qsTr("Back")
        Accessible.onPressAction: root.back()
        Glyph { anchors.centerIn: parent; name: "back"; size: 20 }
        HoverHandler { id: away }
        Tap { onTapped: root.back() }
    }
    Text {
        x: root.alone ? 24 : 54
        y: 23
        text: root.title
        color: Look.ink
        font { family: Look.words; pixelSize: 19; weight: Font.DemiBold }
    }
    Switch {
        visible: root.there
        anchors.right: parent.right
        anchors.rightMargin: 22
        y: 22
        on: root.on
        label: root.title
        onUse: root.use()
    }

    Text {
        visible: root.instead !== ""
        x: 24
        y: 72
        width: parent.width - 48
        height: 46
        verticalAlignment: Text.AlignVCenter
        text: root.instead
        color: Look.quiet
        font { family: Look.words; pixelSize: Look.text }
    }

    Flickable {
        id: flick
        x: 16
        y: 70
        width: parent.width - 32
        height: root.instead !== "" ? 46 : Math.max(0, Math.min(column.height, root.tallest - 86 - feet.childrenRect.height))
        contentHeight: column.height
        boundsBehavior: Flickable.StopAtBounds
        interactive: contentHeight > height
        clip: true

        Column {
            id: column
            width: parent.width
            spacing: 4
            move: Transition { NumberAnimation { property: "y"; duration: Look.fade; easing.type: Easing.OutCubic } }

            Repeater {
                id: rows
                model: ScriptModel { values: root.instead === "" ? root.items : [] }
                delegate: root.row
            }
        }
    }
    Item {
        id: feet
        x: 16
        y: flick.y + flick.height
        width: parent.width - 32
        height: childrenRect.height
    }
}
