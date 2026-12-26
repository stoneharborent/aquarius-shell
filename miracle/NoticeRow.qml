// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// NoticeRow: one notification in the list
// =============================================================================
// A click does what the app wants to happen. Under the mouse, the time makes
// room for a cross that puts it away.
// =============================================================================
import QtQuick

Rectangle {
    id: root

    required property var item
    property bool chosen: false
    readonly property var n: root.item.n
    readonly property int percent: Notices.progressOf(root.n)
    readonly property var wishes: root.n.actions.filter(action => action.identifier !== "default" && action.text !== "").slice(0, 3)

    height: Math.max(64, words.height + 24)
    radius: 14
    color: root.chosen || hover.hovered ? Look.lit : Look.field

    Accessible.role: Accessible.ListItem
    Accessible.name: title.text + ". " + body.text
    Accessible.onPressAction: Notices.show(root.item)

    HoverHandler { id: hover }
    TapHandler { gesturePolicy: TapHandler.ReleaseWithinBounds; onTapped: Notices.show(root.item) }

    AppPicture {
        x: 13
        y: 14
        width: 36
        height: 36
        source: root.item.picture
        name: root.item.name
    }

    Column {
        id: words
        x: 62
        y: 12
        width: parent.width - 62 - 14
        spacing: 3

        Text {
            id: title
            width: parent.width - 62
            elide: Text.ElideRight
            maximumLineCount: 1
            textFormat: Text.PlainText
            text: Notices.words(root.n.summary)
            color: Look.ink
            font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
        }
        Text {
            id: body
            visible: body.text !== ""
            width: parent.width
            wrapMode: Text.Wrap
            elide: Text.ElideRight
            maximumLineCount: 3
            textFormat: Text.PlainText
            text: Notices.words(root.n.body)
            color: Look.quiet
            font { family: Look.words; pixelSize: Look.small }
        }
        Item {
            visible: root.percent >= 0
            width: parent.width
            height: 10
            Rectangle {
                y: 6
                width: parent.width
                height: 3
                radius: 1.5
                color: Look.line
                Rectangle { width: parent.width * Math.max(0, root.percent) / 100; height: 3; radius: 1.5; color: Look.accent }
            }
        }
        Row {
            visible: root.wishes.length > 0
            topPadding: 6
            spacing: 8
            Repeater {
                model: root.wishes
                Rectangle {
                    id: wish
                    required property var modelData
                    width: Math.min(wishText.implicitWidth + 24, 180)
                    height: 28
                    radius: 14
                    color: Look.pill
                    Accessible.role: Accessible.Button
                    Accessible.name: wishText.text
                    Accessible.onPressAction: wish.modelData.invoke()
                    Text {
                        id: wishText
                        anchors.centerIn: parent
                        width: Math.min(implicitWidth, 156)
                        elide: Text.ElideRight
                        textFormat: Text.PlainText
                        text: Notices.words(wish.modelData.text)
                        color: Look.ink
                        font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
                    }
                    MouseArea { anchors.fill: parent; onClicked: wish.modelData.invoke() }
                }
            }
        }
    }

    Text {
        visible: !hover.hovered
        anchors.right: parent.right
        anchors.rightMargin: 14
        y: 13
        text: Notices.when(root.item)
        color: Look.quiet
        font { family: Look.numbers; pixelSize: Look.small }
    }
    Item {
        visible: hover.hovered
        anchors.right: parent.right
        anchors.rightMargin: 6
        y: 4
        width: 32
        height: 32
        Accessible.role: Accessible.Button
        Accessible.name: qsTr("Put this away")
        Accessible.onPressAction: Notices.clear(root.item)
        Glyph { anchors.centerIn: parent; name: "cross"; size: 15; color: Look.quiet }
        MouseArea { anchors.fill: parent; onClicked: Notices.clear(root.item) }
    }
}
