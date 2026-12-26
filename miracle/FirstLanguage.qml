// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FirstLanguage: the language, the keyboard and the time zone
// =============================================================================
// The three on the left, and on the right a list to look through for the one
// that is open. Just start typing. Another language brings its own keyboard.
// =============================================================================
import QtQuick

import Quickshell

import "first-plan.js" as Plan

FirstPage {
    id: root

    property int tallest: 300
    property int part: 0
    readonly property var parts: [
        { what: "language", name: qsTr("Language"), glyph: "page", hint: qsTr("Find a language") },
        { what: "keyboard", name: qsTr("Keyboard"), glyph: "keyboard", hint: qsTr("Find a keyboard") },
        { what: "zone", name: qsTr("Time zone"), glyph: "web", hint: qsTr("Find a city or a country") }
    ]
    readonly property string what: root.parts[root.part].what
    readonly property var found: Plan.fitting(First.lists[root.what], field.text, root.first)
    // The chosen one stands on top when the list opens, and stays put while you
    // click through it.
    property string first: ""
    function open(part: int): void {
        root.part = part;
        root.first = First.set[root.what];
        field.text = "";
        list.currentIndex = 0;
        list.positionViewAtBeginning();
        field.forceActiveFocus();
    }
    function take(one: var): void {
        if (one)
            First.choose(root.what, one.id);
    }

    title: qsTr("Hello")
    about: qsTr("Is this right? Click on what you want to change.")
    ready: First.set.language !== ""
    width: 680
    height: Math.min(330, root.tallest)

    Component.onCompleted: root.open(0)
    // The first answer comes a moment after we are on the screen.
    readonly property string set: First.set[root.what]
    onSetChanged: if (root.first === "") root.first = root.set

    Column {
        x: 16
        y: 16
        width: 236
        spacing: 6

        Repeater {
            model: root.parts

            Rectangle {
                id: one
                required property var modelData
                required property int index
                readonly property bool open: one.index === root.part

                width: parent.width
                height: 64
                radius: 16
                color: one.open ? Look.chosen : hover.hovered ? Look.lit : "transparent"
                Accessible.role: Accessible.PageTab
                Accessible.name: one.modelData.name
                Accessible.description: value.text
                Accessible.onPressAction: root.open(one.index)

                Glyph {
                    x: 16
                    anchors.verticalCenter: parent.verticalCenter
                    size: 22
                    name: one.modelData.glyph
                    color: one.open ? Look.chosenInk : Look.ink
                }
                Text {
                    x: 52
                    y: 12
                    text: one.modelData.name
                    color: one.open ? Qt.alpha(Look.chosenInk, 0.78) : Look.quiet
                    font { family: Look.words; pixelSize: Look.small; weight: Font.Medium }
                }
                Text {
                    id: value
                    x: 52
                    y: 31
                    width: parent.width - 64
                    elide: Text.ElideRight
                    textFormat: Text.PlainText
                    text: First.named(one.modelData.what)
                    color: one.open ? Look.chosenInk : Look.ink
                    font { family: Look.words; pixelSize: 15; weight: Font.DemiBold }
                }
                HoverHandler { id: hover }
                Tap { onTapped: root.open(one.index) }
            }
        }
    }
    Rectangle { x: 268; y: 16; width: 1; height: parent.height - 32; color: Look.line }

    AskField {
        id: field
        x: 285
        y: 16
        width: parent.width - 285 - 16
        glyph: "search"
        hint: root.parts[root.part].hint
        focus: true
        onTextChanged: list.currentIndex = 0
        // Return takes the one that is lit, if you were looking for one.
        onAccepted: {
            if (field.text === "") {
                root.use();
            } else if (root.found.length > 0) {
                root.take(root.found[list.currentIndex]);
                root.open(root.part);
            }
        }
        Keys.onDownPressed: { list.currentIndex = Math.min(list.count - 1, list.currentIndex + 1); if (field.text === "") root.take(root.found[list.currentIndex]); }
        Keys.onUpPressed: { list.currentIndex = Math.max(0, list.currentIndex - 1); if (field.text === "") root.take(root.found[list.currentIndex]); }
        Keys.onTabPressed: root.open((root.part + 1) % 3)
        Keys.onBacktabPressed: root.open((root.part + 2) % 3)
    }
    ListView {
        id: list
        x: field.x
        y: 66
        width: field.width
        height: parent.height - 66 - 12
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        model: ScriptModel { values: root.found; objectProp: "id" }
        delegate: RadioRow {
            required property var modelData
            required property int index
            width: list.width
            plain: true
            label: modelData.name
            doing: modelData.about
            on: modelData.id === First.set[root.what]
            chosen: field.text !== "" && index === list.currentIndex
            tail: on ? "tick" : ""
            onUse: {
                list.currentIndex = index;
                root.take(modelData);
                field.forceActiveFocus();
            }
        }
        Text {
            visible: list.count === 0 && First.lists[root.what].length > 0
            x: 14
            y: 14
            text: qsTr("Nothing found")
            color: Look.quiet
            font { family: Look.words; pixelSize: Look.text }
        }
    }
}
