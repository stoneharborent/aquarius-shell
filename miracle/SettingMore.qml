// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SettingMore: a line on a page that unfolds
// =============================================================================
// With `options`, [{ id, name, about, picture, glyph, find }], it is a list to choose
// one from, with a search when it is long. Without them, whatever is put in it. The page
// moves along, so that nothing unfolds where nobody can see it.
// =============================================================================
import QtQuick

Item {
    id: root

    property string title: ""
    property string about: ""
    property string value: ""
    property bool first: false
    property bool open: false
    property var options: []
    property string chosen: ""
    default property alias inside: extra.data

    signal use(string id)
    onOpenChanged: {
        if (root.open && root.long_)
            field.forceActiveFocus();
        else if (!root.open) {
            field.focus = false;
            field.clear();
        }
    }

    readonly property bool long_: root.options.length > 12
    readonly property var fitting: {
        const words = field.text.toLowerCase().split(/\s+/).filter(word => word !== "");
        return !root.long_ ? root.options : root.options.filter(one => words.every(word => (one.name + " " + (one.about || "") + " " + (one.find || "")).toLowerCase().includes(word)));
    }

    width: parent ? parent.width : 0
    height: row.height + (root.open ? body.height + 14 : 0)
    clip: true
    Behavior on height { NumberAnimation { duration: Look.fade; easing.type: Easing.OutCubic } }

    readonly property Item page: {
        let one = root.parent;
        while (one && !(one instanceof SettingPage))
            one = one.parent;
        return one;
    }
    onHeightChanged: if (root.open && root.page) root.page.bring(root)

    Accessible.role: Accessible.Button
    Accessible.name: root.title
    Accessible.description: root.value
    Accessible.onPressAction: root.open = !root.open

    SettingRow {
        id: row
        title: root.title
        about: root.about
        first: root.first

        Row {
            spacing: 10
            Text {
                width: Math.min(implicitWidth, root.width * 0.5)
                elide: Text.ElideRight
                textFormat: Text.PlainText
                text: root.value
                color: hover.hovered ? Look.ink : Look.quiet
                font { family: Look.words; pixelSize: 15 }
            }
            Glyph { anchors.verticalCenter: parent.verticalCenter; size: 14; name: "right"; color: Look.quiet; rotation: root.open ? 90 : 0; Behavior on rotation { NumberAnimation { duration: Look.fade } } }
        }
    }
    MouseArea { width: root.width; height: row.height; onClicked: root.open = !root.open }
    HoverHandler { id: hover }

    Column {
        id: body
        y: row.height
        width: parent.width
        visible: root.open
        spacing: 8

        Column { id: extra; width: parent.width }
        AskField {
            id: field
            visible: root.long_
            width: parent.width
            glyph: "search"
            hint: qsTr("Search")
            onAccepted: if (root.fitting.length > 0) root.use(root.fitting[0].id)
        }
        Rectangle {
            visible: root.options.length > 0
            width: parent.width
            height: list.height
            radius: 14
            color: Look.field

            ListView {
                id: list
                width: parent.width
                height: Math.min(contentHeight + 12, 6 * 42 + 22)
                topMargin: 6
                bottomMargin: 6
                boundsBehavior: Flickable.StopAtBounds
                clip: true
                // Only the few that are seen are made, however many there are.
                model: root.open ? root.fitting : []
                delegate: Item {
                    id: one
                    required property var modelData
                    readonly property bool on: one.modelData.id === root.chosen
                    width: list.width
                    height: 42
                    Accessible.role: Accessible.RadioButton
                    Accessible.name: one.modelData.name
                    Accessible.checked: one.on
                    Accessible.onPressAction: root.use(one.modelData.id)

                    Rectangle { x: 6; width: parent.width - 12; height: parent.height; radius: 10; color: over.hovered ? Look.lit : "transparent" }
                    AppPicture { visible: "picture" in one.modelData; x: 10; anchors.verticalCenter: parent.verticalCenter; width: 26; height: 26; source: one.modelData.picture || ""; name: one.modelData.name }
                    Text {
                        id: name
                        x: "picture" in one.modelData ? 48 : 14
                        width: Math.min(implicitWidth, parent.width - x - 50)
                        anchors.verticalCenter: parent.verticalCenter
                        elide: Text.ElideRight
                        textFormat: Text.PlainText
                        text: one.modelData.name
                        color: Look.ink
                        font { family: Look.words; pixelSize: Look.text; weight: one.on ? Font.DemiBold : Font.Medium }
                    }
                    Text {
                        x: name.x + name.width + 10
                        width: Math.max(0, parent.width - x - 50)
                        anchors.verticalCenter: parent.verticalCenter
                        elide: Text.ElideRight
                        textFormat: Text.PlainText
                        text: one.modelData.about || ""
                        color: Look.quiet
                        font { family: Look.words; pixelSize: Look.small }
                    }
                    Glyph { visible: one.on; anchors { right: parent.right; rightMargin: 18; verticalCenter: parent.verticalCenter } size: 17; name: "tick"; color: Look.accent }
                    HoverHandler { id: over }
                    Tap { onTapped: root.use(one.modelData.id) }
                }
            }
        }
    }
}
