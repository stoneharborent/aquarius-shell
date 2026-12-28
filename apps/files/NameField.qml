// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// NameField: a new name, typed in the place of the old one
// =============================================================================
import QtQuick

import "../../miracle"
import "plan.js" as Plan

Rectangle {
    id: root

    required property var view
    required property var file

    height: 28
    radius: 8
    color: Look.ground
    border { width: 1.5; color: Look.accent }

    TextInput {
        id: field
        // Letting go of the field is an answer too, but it only answers once.
        property bool over: false
        function end(name: string): void {
            if (over)
                return;
            over = true;
            over = root.view.renameTo(root.file, name);
            if (over)
                root.view.forceActiveFocus();
        }
        anchors { fill: parent; leftMargin: 8; rightMargin: 8 }
        verticalAlignment: TextInput.AlignVCenter
        clip: true
        maximumLength: 255
        text: root.file.name
        color: Look.ink
        selectionColor: Look.chosen
        selectedTextColor: Look.chosenInk
        font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
        Accessible.role: Accessible.EditableText
        Accessible.name: qsTr("New name")
        Component.onCompleted: {
            field.forceActiveFocus();
            field.select(0, Plan.wordsOf(root.file.name, root.file.folder));
        }
        Keys.onPressed: event => {
            event.accepted = [Qt.Key_Return, Qt.Key_Enter, Qt.Key_Escape].includes(event.key);
            if (event.accepted)
                field.end(event.key === Qt.Key_Escape ? root.file.name : field.text);
        }
        onActiveFocusChanged: if (!activeFocus && !over && !root.view.renameTo(root.file, field.text)) root.view.renaming = ""
    }
    MouseArea { anchors.fill: parent; z: -1; cursorShape: Qt.IBeamCursor }
}
