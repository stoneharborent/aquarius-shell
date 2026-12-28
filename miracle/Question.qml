// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Question: one pane in the middle, and everything else dimmed, the bar too.
// =============================================================================
// Return says yes, Escape says no. A click beside it does nothing, so that a
// question never disappears by accident. See Ask.qml.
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
        Keys.onReturnPressed: Ask.answer(true)
        Keys.onEnterPressed: Ask.answer(true)
        Keys.onEscapePressed: Ask.answer(false)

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
                color: Look.field
                Glyph { anchors.centerIn: parent; size: 30; name: Ask.about.glyph || "power"; color: Look.ink }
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
            Row {
                spacing: 12
                PushButton { width: (what.width - 12) / 2; height: 46; label: Ask.about.no || qsTr("Not now"); onUse: Ask.answer(false) }
                PushButton { width: (what.width - 12) / 2; height: 46; main: true; label: Ask.about.yes || qsTr("Go ahead"); onUse: Ask.answer(true) }
            }
        }
    }
}
