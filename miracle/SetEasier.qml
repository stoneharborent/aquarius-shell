// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetEasier: the page "Easier to use", for eyes, ears and hands
// =============================================================================
// "Words under every video" was drawn too. It needs something that listens to
// everything all the time and writes it down, and we don't have that yet.
// =============================================================================
import QtQuick

SettingPage {
    id: root

    title: qsTr("Easier to use")
    readonly property var values: Settings.values

    readonly property var parts: [
        { glyph: "eye", name: qsTr("Seeing"), all: [
            [qsTr("Bigger text in your apps"), root.values.text > 1.1, () => Settings.set("text", root.values.text > 1.1 ? 1 : 1.25)],
            [qsTr("Stronger contrast"), Desk.strong, () => { Desk.set("strong", !Desk.strong); Settings.set("strong", Desk.strong); }],
            [qsTr("Less movement"), Desk.calm, () => { Desk.set("calm", !Desk.calm); Settings.set("moves", !Desk.calm); }],
            [qsTr("Bigger pointer"), root.values.pointer > 24, () => Settings.set("pointer", root.values.pointer > 24 ? 24 : 48)]
        ].concat(Settings.computer.reader ? [[qsTr("Read the screen aloud"), root.values.aloud === true, () => Settings.set("aloud", !root.values.aloud)]] : []) },
        { glyph: "ear", name: qsTr("Hearing"), all: [
            [qsTr("Flash the bar for a sound"), Desk.saved.flash === true, () => { Desk.set("flash", Desk.saved.flash !== true); Settings.set("flash", Desk.saved.flash); }]
        ].concat("mono" in root.values ? [[qsTr("Same sound in both ears"), root.values.mono, () => Settings.set("mono", !root.values.mono)]] : []) },
        { glyph: "hand", name: qsTr("Hands"), all: [
            [qsTr("One key at a time"), root.values.sticky === true, () => Settings.set("sticky", !root.values.sticky)],
            [qsTr("Wait before a key repeats"), root.values.wait >= 1000, () => Settings.set("wait", root.values.wait >= 1000 ? 500 : 1200)],
            [qsTr("Click by holding still"), root.values.dwell === true, () => Settings.set("dwell", !root.values.dwell)]
        ] }
    ]

    Repeater {
        model: root.parts.length
        Column {
            id: part
            required property int index
            readonly property var about: root.parts[part.index]
            // Two next to each other, unless the window is narrow.
            readonly property int wide: root.room >= 540 ? 2 : 1
            width: parent.width
            bottomPadding: 22

            Item {
                width: parent.width
                height: 36
                Glyph { y: 4; size: 20; name: part.about.glyph }
                Text { x: 30; y: 3; text: part.about.name; color: Look.ink; font { family: Look.words; pixelSize: 16; weight: Font.DemiBold } }
            }
            Rectangle {
                width: parent.width
                height: Math.ceil(part.about.all.length / part.wide) * 48
                radius: 16
                color: Look.field
                Repeater {
                    model: part.about.all.length
                    Item {
                        id: one
                        required property int index
                        readonly property var what: part.about.all[one.index]
                        x: one.index % part.wide * width
                        y: Math.floor(one.index / part.wide) * 48
                        width: part.width / part.wide
                        height: 48
                        Rectangle { visible: one.index >= part.wide && one.index % part.wide === 0; x: 18; width: part.width - 36; height: 1; color: Look.line }
                        Text {
                            x: 18
                            width: parent.width - 86
                            anchors.verticalCenter: parent.verticalCenter
                            elide: Text.ElideRight
                            text: one.what[0]
                            color: Look.ink
                            font { family: Look.words; pixelSize: 15; weight: Font.Medium }
                        }
                        Switch { anchors { right: parent.right; rightMargin: 18; verticalCenter: parent.verticalCenter } on: one.what[1] === true; label: one.what[0]; onUse: one.what[2]() }
                    }
                }
            }
        }
    }
    Rectangle {
        width: parent.width
        height: 92
        radius: 12
        color: Look.day ? Look.field : Qt.alpha(Look.behind, 0.75)
        border { width: Look.strong ? 1 : 0; color: Look.sheetEdge }
        Text {
            x: 18
            width: parent.width - 36
            anchors.verticalCenter: parent.verticalCenter
            elide: Text.ElideRight
            text: qsTr("A small light comes on.")
            color: Look.ink
            font { family: Look.words; pixelSize: 22 * (root.values.text || 1); weight: Font.Medium }
        }
    }
}
