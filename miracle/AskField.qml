// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// AskField: one line to type in, for a password or a name
// =============================================================================
// A password shows as dots. The eye at the end shows what it says, until the
// field goes away. A new one is easier to type if it can be read meanwhile (`readable`),
// and becomes dots as soon as somebody goes on to something else.
// =============================================================================
import QtQuick

FocusScope {
    id: root

    property bool secret: false
    property bool readable: false
    property string hint: ""
    // A drawing in front of it, and a word at the end that can be pressed.
    property string glyph: ""
    property string tail: ""
    property color tailInk: Look.quiet
    property alias text: field.text
    // Whether the Tab key finds it by itself, among whatever else it finds.
    property alias tabs: field.activeFocusOnTab

    signal accepted()
    signal useTail()

    implicitHeight: 42

    function clear(): void {
        field.text = "";
        eye.open = false;
    }

    // So that typing replaces what is there.
    function all(): void {
        field.selectAll();
    }

    Rectangle {
        anchors.fill: parent
        radius: Math.min(14, height * 0.3)
        color: Look.field
        border.width: field.activeFocus ? 1.5 : 1
        border.color: field.activeFocus ? Look.accent : Look.sheetEdge
    }
    Glyph {
        id: lock
        visible: root.secret || root.glyph !== ""
        x: 14
        anchors.verticalCenter: parent.verticalCenter
        size: 17
        name: root.glyph || "lock"
        color: Look.quiet
    }
    TextInput {
        id: field
        anchors.fill: parent
        anchors.leftMargin: lock.visible ? 42 : 14
        anchors.rightMargin: end.visible ? end.width + 26 : root.secret ? 44 : 14
        verticalAlignment: TextInput.AlignVCenter
        focus: true
        clip: true
        maximumLength: 255
        echoMode: root.secret && !eye.open && !(root.readable && field.activeFocus) ? TextInput.Password : TextInput.Normal
        passwordCharacter: "\u2022"
        inputMethodHints: root.secret ? Qt.ImhSensitiveData | Qt.ImhNoPredictiveText | Qt.ImhNoAutoUppercase : Qt.ImhNone
        color: Look.ink
        selectionColor: Look.chosen
        selectedTextColor: Look.chosenInk
        font {
            family: Look.words
            pixelSize: field.echoMode === TextInput.Password ? 21 : 15
            letterSpacing: field.echoMode === TextInput.Password ? 4 : 0
            weight: Font.Medium
        }
        Accessible.role: Accessible.EditableText
        Accessible.name: root.hint
        Accessible.passwordEdit: root.secret
        Keys.onReturnPressed: root.accepted()
        Keys.onEnterPressed: root.accepted()

        cursorDelegate: Rectangle {
            width: 2
            color: Look.accent
            visible: field.cursorVisible
        }
        Text {
            anchors.fill: parent
            verticalAlignment: Text.AlignVCenter
            visible: field.text === ""
            text: root.hint
            color: Look.quiet
            font { family: Look.words; pixelSize: 15; weight: Font.Medium }
        }
    }
    Glyph {
        id: eye
        property bool open: false
        visible: root.secret && !root.readable && field.text !== ""
        anchors.right: parent.right
        anchors.rightMargin: 14
        anchors.verticalCenter: parent.verticalCenter
        size: 19
        name: "eye"
        color: eye.open ? Look.accent : Look.quiet
        Accessible.role: Accessible.CheckBox
        Accessible.name: qsTr("Show the password")
        Accessible.checked: eye.open
        Accessible.onPressAction: eye.open = !eye.open
        Tap { margin: 8; onTapped: eye.open = !eye.open }
    }
    Text {
        id: end
        visible: root.tail !== ""
        anchors { right: parent.right; rightMargin: 14; verticalCenter: parent.verticalCenter }
        text: root.tail
        color: root.tailInk
        font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
        MouseArea { anchors.fill: parent; anchors.margins: -8; onClicked: root.useTail() }
    }
}
