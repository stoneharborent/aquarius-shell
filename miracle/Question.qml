// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Question: one pane in the middle, and everything else dimmed, the bar too.
// =============================================================================
// Return gives the answer that has the color, mostly yes, and Escape says no. A click
// beside it does nothing, so that a question never disappears by accident. See Ask.qml.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Wayland

PanelWindow {
    id: root

    // Every screen is dimmed, but it is asked on one of them.
    readonly property bool here: Ask.screen === root.screen

    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "miracle-question"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: Ask.open && root.here && Ask.about.keys !== false ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None

    Rectangle {
        anchors.fill: parent
        color: Look.dim
        opacity: 0
        Component.onCompleted: opacity = Qt.binding(() => Ask.open ? 1 : 0)
        Behavior on opacity { NumberAnimation { duration: Look.fade } }
        MouseArea { anchors.fill: parent; hoverEnabled: true }
    }

    Rectangle {
        id: pane

        visible: root.here
        anchors.centerIn: parent
        width: 460
        height: what.height + 60
        radius: 26
        color: Look.asking
        border { width: 1; color: Look.sheetEdge }
        opacity: 0
        scale: 0.96
        Component.onCompleted: {
            opacity = Qt.binding(() => Ask.open ? 1 : 0);
            scale = Qt.binding(() => Ask.open ? 1 : 0.98);
            forceActiveFocus();
        }
        Behavior on opacity { NumberAnimation { duration: Look.fade } }
        Behavior on scale { NumberAnimation { duration: Look.fade * 1.5; easing.type: Easing.OutCubic } }

        focus: true
        Keys.onReturnPressed: Ask.answer(!Ask.about.stay)
        Keys.onEnterPressed: Ask.answer(!Ask.about.stay)
        Keys.onEscapePressed: Ask.answer(false)
        Keys.onSpacePressed: if (Ask.about.tick) Ask.ticked = !Ask.ticked

        Accessible.role: Accessible.AlertMessage
        Accessible.name: title.text
        Accessible.description: about.text

        Column {
            id: what

            x: 40
            y: 30
            width: parent.width - 80

            Rectangle {
                anchors.horizontalCenter: parent.horizontalCenter
                width: 60
                height: 60
                radius: 16
                color: Ask.about.picture ? "transparent" : Look.field
                Glyph { anchors.centerIn: parent; visible: !Ask.about.picture; size: 30; name: Ask.about.glyph || "power"; color: Look.ink }
                Image { anchors.fill: parent; source: Ask.about.picture || ""; sourceSize: Qt.size(120, 120); mipmap: true }
            }
            Item { width: 1; height: 18 }
            Text {
                id: title
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
                textFormat: Text.PlainText
                text: Ask.about.title || ""
                color: Look.ink
                font { family: Look.words; pixelSize: 21; weight: Font.DemiBold }
            }
            Item { width: 1; height: 8 }
            Text {
                id: about
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
                textFormat: Text.PlainText
                text: Ask.about.about || ""
                color: Look.quiet
                lineHeight: 22
                lineHeightMode: Text.FixedHeight
                font { family: Look.words; pixelSize: 15 }
            }
            Item { width: 1; height: 24 }
            Item {
                visible: !!Ask.about.tick
                width: parent.width
                height: 48
                Row {
                    anchors.horizontalCenter: parent.horizontalCenter
                    spacing: 10
                    Rectangle {
                        width: 20
                        height: 20
                        radius: 6
                        color: Ask.ticked ? Look.chosen : Look.field
                        border { width: Ask.ticked ? 0 : 1; color: Look.sheetEdge }
                        Glyph { anchors.centerIn: parent; visible: Ask.ticked; size: 14; line: 2.2; name: "tick"; color: Look.chosenInk }
                    }
                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        text: Ask.about.tick || ""
                        color: Look.ink
                        font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
                    }
                }
                Accessible.role: Accessible.CheckBox
                Accessible.name: Ask.about.tick || ""
                Accessible.checked: Ask.ticked
                Accessible.onPressAction: Ask.ticked = !Ask.ticked
                Tap { onTapped: Ask.ticked = !Ask.ticked }
            }
            Row {
                id: answers
                readonly property int count: 1 + (Ask.about.no !== "" ? 1 : 0) + (Ask.about.other ? 1 : 0)
                readonly property int wide: (what.width - 12 * (answers.count - 1)) / answers.count
                spacing: 12
                PushButton { visible: Ask.about.no !== ""; width: answers.wide; height: 46; main: !!Ask.about.stay; label: Ask.about.no || qsTr("Not now"); onUse: Ask.answer(false) }
                PushButton { visible: !!Ask.about.other; width: answers.wide; height: 46; label: Ask.about.other || ""; onUse: Ask.other() }
                PushButton { width: answers.wide; height: 46; main: !Ask.about.stay; label: Ask.about.yes || qsTr("Go ahead"); onUse: Ask.answer(true) }
            }
        }
    }
}
