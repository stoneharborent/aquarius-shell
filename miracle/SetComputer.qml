// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetComputer: the page "This computer"
// =============================================================================
import QtQuick

import "settings-plan.js" as Plan

SettingPage {
    id: root

    readonly property var about_: Settings.computer
    readonly property real used: root.about_.disk > 0 ? 1 - root.about_.free / root.about_.disk : 0

    title: root.about_.name || ""
    about: root.about_.model || ""
    picture: Item {
        Rectangle {
            x: 62
            y: 30
            width: 196
            height: 126
            radius: 10
            color: Look.notch
            border { width: 2; color: Look.quiet }
            Mark { anchors.centerIn: parent; size: 54; ink: Look.wallInk; accent: Look.accentOnSky }
        }
        Rectangle { x: 38; y: 156; width: 244; height: 9; bottomLeftRadius: 8; bottomRightRadius: 8; color: Look.quiet; Rectangle { anchors.horizontalCenter: parent.horizontalCenter; width: 40; height: 3; bottomLeftRadius: 3; bottomRightRadius: 3; color: Look.ground } }
    }

    component Fact: SettingRow {
        property string fact: ""
        visible: fact !== ""
        height: 52
        Text { width: Math.min(implicitWidth, root.room * 0.62); elide: Text.ElideRight; textFormat: Text.PlainText; text: parent.parent.fact; color: Look.quiet; font { family: Look.words; pixelSize: 15 } }
    }

    SettingMore {
        id: naming
        first: true
        title: qsTr("Its name")
        about: qsTr("Other devices see it")
        value: root.about_.name || ""
        onOpenChanged: if (open) { name.text = root.about_.name || ""; name.forceActiveFocus(); name.all(); } else name.focus = false
        Row {
            spacing: 10
            AskField { id: name; width: root.room - 130; hint: qsTr("A name for this computer"); onAccepted: save.use() }
            PushButton { id: save; width: 120; height: 42; main: true; label: qsTr("Save"); ready: name.text.trim() !== ""; onUse: { if (ready) Settings.tell({ computerName: name.text.trim() }); naming.open = false; } }
        }
    }
    SettingRow {
        visible: root.about_.disk > 0
        title: qsTr("Storage")
        about: root.about_.disk > 0 ? qsTr("%1 free of %2").arg(Plan.big(root.about_.free, "disk")).arg(Plan.big(root.about_.disk, "disk")) : ""
        Rectangle {
            width: root.room * 0.5
            height: 14
            radius: 7
            color: Qt.alpha(Look.ink, 0.16)
            Rectangle { width: Math.max(14, parent.width * root.used); height: 14; radius: 7; color: root.used > 0.92 ? Look.warning : Look.chosen }
        }
    }
    Fact { title: qsTr("Memory"); fact: root.about_.memory > 0 ? Plan.big(root.about_.memory, "memory") : "" }
    Fact { title: qsTr("Processor"); fact: root.about_.chip || (root.about_.cores > 0 ? qsTr("%1 cores").arg(root.about_.cores) : "") }
    Fact { title: qsTr("System"); fact: [root.about_.system, root.about_.build].filter(part => part).join(", ") }
    Fact { title: qsTr("Kernel"); fact: root.about_.engine || "" }
}
