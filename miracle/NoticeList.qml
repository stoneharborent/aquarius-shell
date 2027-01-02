// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// NoticeList: everything your apps told you, by project
// =============================================================================
// The open project comes first, and what is about the computer itself last.
// The arrow keys choose one, Return shows it and Delete puts it away.
// =============================================================================
import QtQuick

Sheet {
    id: root

    name: "notices"
    from: root.width
    wide: 370
    tall: root.height - Look.barHeight - 2 * Look.gap
    first: list

    property int at: -1
    readonly property var order: [].concat(...Notices.groups.map(group => group.items))
    onOrderChanged: root.at = Math.min(root.at, root.order.length - 1)

    Text {
        x: 24
        y: 22
        text: qsTr("Notifications")
        color: Look.ink
        font { family: Look.words; pixelSize: 19; weight: Font.DemiBold }
    }
    Text {
        id: clear
        visible: Notices.items.length > 0
        anchors.right: parent.right
        anchors.rightMargin: 24
        y: 27
        text: qsTr("Clear all")
        color: Look.ink
        font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
        Accessible.role: Accessible.Button
        Accessible.name: clear.text
        Accessible.onPressAction: Notices.clearAll()
        // Not a Tap: a Text lets the click through to what is behind it.
        MouseArea { anchors.fill: parent; anchors.margins: -10; onClicked: Notices.clearAll() }
    }

    Rectangle {
        x: 16
        y: 64
        width: parent.width - 32
        height: 46
        radius: 14
        color: Look.field

        Glyph { x: 14; anchors.verticalCenter: parent.verticalCenter; name: "moon"; size: 17 }
        Text {
            x: 44
            anchors.verticalCenter: parent.verticalCenter
            text: qsTr("Quiet")
            color: Look.ink
            font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
        }
        Switch {
            anchors.right: parent.right
            anchors.rightMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            on: Notices.quiet
            label: qsTr("Quiet")
            onUse: Notices.setQuiet(!Notices.quiet)
        }
    }

    Text {
        visible: Notices.items.length === 0
        anchors.horizontalCenter: parent.horizontalCenter
        y: 170
        text: qsTr("Nothing new")
        color: Look.quiet
        font { family: Look.words; pixelSize: Look.text }
    }

    Flickable {
        id: list

        x: 16
        y: 118
        width: parent.width - 32
        height: parent.height - 118 - 8
        clip: true
        contentHeight: column.height + 12
        boundsBehavior: Flickable.StopAtBounds

        Keys.onDownPressed: root.at = Math.min(root.order.length - 1, root.at + 1)
        Keys.onUpPressed: root.at = Math.max(0, root.at - 1)
        Keys.onReturnPressed: if (root.order[root.at]) Notices.show(root.order[root.at])
        Keys.onDeletePressed: if (root.order[root.at]) Notices.clear(root.order[root.at])

        Column {
            id: column
            width: parent.width

            Repeater {
                model: Notices.groups

                Column {
                    id: group

                    required property var modelData
                    width: column.width
                    spacing: 9

                    Item {
                        width: parent.width
                        height: 34
                        Rectangle {
                            x: 9
                            y: 17
                            width: 7
                            height: 7
                            radius: 3.5
                            color: group.modelData.open ? Look.accent : Look.quiet
                            opacity: group.modelData.open ? 1 : 0.7
                        }
                        Text {
                            x: 26
                            y: 11
                            width: parent.width - 40
                            elide: Text.ElideRight
                            text: group.modelData.key === "" ? qsTr("This computer") : group.modelData.name
                            color: Look.ink
                            font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
                        }
                    }
                    Repeater {
                        model: group.modelData.items
                        NoticeRow {
                            required property var modelData
                            width: group.width
                            item: modelData
                            chosen: root.order[root.at] === modelData
                            onChosenChanged: if (this.chosen) {
                                const top = this.mapToItem(column, 0, 0).y;
                                list.contentY = Math.max(0, Math.min(top - 40, Math.max(list.contentY, top + this.height + 12 - list.height)));
                            }
                        }
                    }
                }
            }
        }
    }
}
