// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SettingPage: one page in Settings, with a picture first
// =============================================================================
// `picture` is drawn on 320 by 200, with a few words beside it. A page without one
// has its name on top instead, or begins right away if it has no name either.
// =============================================================================
import QtQuick

Flickable {
    id: root

    property Component picture: null
    property string title: ""
    property string about: ""
    property string note: ""
    default property alias rows: column.data

    readonly property int room: column.width

    contentHeight: column.y + column.height + 32
    boundsBehavior: Flickable.StopAtBounds
    interactive: contentHeight > height
    clip: true

    // Something on it has unfolded, and all of that is to be seen, or as much as there is room for.
    function bring(one: Item): void {
        const top = one.mapToItem(root.contentItem, 0, 0).y;
        root.contentY = Math.max(0, Math.min(top, Math.max(root.contentY, top + one.height + 12 - root.height)));
    }

    // How far down it goes, when there is more.
    Rectangle {
        parent: root
        visible: root.interactive
        anchors.right: parent.right
        anchors.rightMargin: 5
        y: 8 + (root.height - 16 - height) * root.contentY / Math.max(1, root.contentHeight - root.height)
        width: 4
        height: Math.max(40, (root.height - 16) * root.height / Math.max(1, root.contentHeight))
        radius: 2
        color: Qt.alpha(Look.ink, root.moving ? 0.35 : 0.16)
    }

    Item {
        id: head
        x: 33
        y: height > 0 ? 20 : 14
        width: column.width
        height: root.picture !== null ? frame.height + 32 : root.title !== "" ? 42 : 0

        Text {
            visible: root.picture === null
            text: root.title
            color: Look.ink
            font { family: Look.words; pixelSize: 24; weight: Font.DemiBold }
        }
        Item {
            id: frame
            visible: root.picture !== null
            width: Math.min(320, Math.round(parent.width * 0.53))
            height: Math.round(width / 1.6)

            Rounded {
                anchors.fill: parent
                radius: 14
                Rectangle { anchors.fill: parent; color: Look.field }
                Loader {
                    sourceComponent: root.picture
                    width: 320
                    height: 200
                    scale: frame.width / 320
                    transformOrigin: Item.TopLeft
                }
            }
            Rectangle { anchors.fill: parent; radius: 14; color: "transparent"; border { width: 1; color: Look.sheetEdge } }
        }
        Column {
            visible: root.picture !== null
            x: frame.width + 24
            y: 8
            width: parent.width - x
            Text {
                width: parent.width
                wrapMode: Text.Wrap
                textFormat: Text.PlainText
                text: root.title
                color: Look.ink
                font { family: Look.words; pixelSize: 16; weight: Font.DemiBold }
            }
            Text {
                width: parent.width
                topPadding: 2
                wrapMode: Text.Wrap
                textFormat: Text.PlainText
                text: root.about
                color: Look.quiet
                lineHeight: 1.15
                font { family: Look.words; pixelSize: Look.text }
            }
            Text {
                visible: text !== ""
                width: parent.width
                topPadding: 16
                wrapMode: Text.Wrap
                text: root.note
                color: Look.quiet
                lineHeight: 1.15
                font { family: Look.words; pixelSize: Look.text }
            }
        }
    }
    Column {
        id: column
        x: 33
        y: head.y + head.height
        width: Math.min(680, root.width - 66)
    }
}
