// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SettingRow: one line on a page, with what you change at its end
// =============================================================================
// Whatever is put in it stands at the right. With `below` it goes under the words
// instead, over the whole width.
// =============================================================================
import QtQuick

Item {
    id: root

    property string title: ""
    property string about: ""
    // The first one on a page, or right below something that isn't a row.
    property bool first: false
    property bool below: false
    default property alias inside: place.data

    width: parent ? parent.width : 0
    height: root.below ? 44 + words.height + place.childrenRect.height : Math.max(root.about !== "" ? 78 : 66, words.height + 28, place.childrenRect.height + 22)

    Rectangle { visible: !root.first; width: parent.width; height: 1; color: Look.line }
    Column {
        id: words
        y: root.below ? 18 : (parent.height - height) / 2
        width: root.below ? parent.width : parent.width - place.width - 20
        spacing: 2
        Text {
            width: parent.width
            wrapMode: Text.Wrap
            text: root.title
            color: Look.ink
            font { family: Look.words; pixelSize: 15; weight: Font.DemiBold }
        }
        Text {
            visible: text !== ""
            width: parent.width
            wrapMode: Text.Wrap
            textFormat: Text.PlainText
            text: root.about
            color: Look.quiet
            font { family: Look.words; pixelSize: Look.small }
        }
    }
    Item {
        id: place
        x: root.below ? 0 : parent.width - width
        y: root.below ? words.y + words.height + 12 : (parent.height - height) / 2
        width: root.below ? parent.width : childrenRect.width
        height: childrenRect.height
    }
}
