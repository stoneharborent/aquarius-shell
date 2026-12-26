// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetKeys: the page "Keyboard and trackpad"
// =============================================================================
import QtQuick

SettingPage {
    id: root

    readonly property var values: Settings.values
    readonly property var keyboard: Settings.lists.keyboard.find(one => one.id === Settings.chosen.keyboard)
    Component.onCompleted: Settings.wantsPerson = true
    Component.onDestruction: Settings.wantsPerson = false

    title: root.keyboard ? root.keyboard.name : qsTr("Your keyboard")
    about: qsTr("Try your trackpad on this page. Every change counts at once.")
    picture: Item {
        // The keyboard and the trackpad of a MacBook, seen from above.
        Column {
            anchors { horizontalCenter: parent.horizontalCenter; top: parent.top; topMargin: 20 }
            spacing: 4
            Repeater {
                model: [14, 13, 12, 0]
                Row {
                    id: keys
                    required property int modelData
                    spacing: 4
                    Repeater {
                        model: keys.modelData > 0 ? Array(keys.modelData).fill(1) : [1, 1, 1, 1.2, 6, 1.2, 1, 1]
                        Rectangle {
                            required property real modelData
                            required property int index
                            readonly property real unit: 14
                            width: modelData === 1 && keys.modelData > 0 && (index === 0 || index === keys.modelData - 1) ? (14 * unit + 52 - (keys.modelData - 2) * unit - (keys.modelData - 1) * 4) / 2 : modelData * unit + (modelData > 5 ? 14 * unit + 52 - 13.4 * unit - 28 : 0)
                            height: 15
                            radius: 4
                            color: Qt.alpha(Look.ink, 0.2)
                        }
                    }
                }
            }
        }
        Rectangle {
            anchors { horizontalCenter: parent.horizontalCenter; bottom: parent.bottom; bottomMargin: 16 }
            width: 118
            height: 76
            radius: 9
            color: Qt.alpha(Look.ink, 0.1)
            border { width: 1.5; color: Qt.alpha(Look.ink, 0.35) }
            Row { anchors.centerIn: parent; spacing: 12; Repeater { model: 2; Rectangle { width: 13; height: 13; radius: 7; color: Look.chosen } } }
        }
    }

    SettingMore {
        first: true
        title: qsTr("Letters on your keyboard")
        value: root.keyboard ? root.keyboard.name : ""
        options: Settings.lists.keyboard
        chosen: Settings.chosen.keyboard
        onUse: id => { Settings.choose("keyboard", id); open = false; }
    }
    SettingRow {
        title: qsTr("Before a key repeats")
        about: qsTr("How long you hold it")
        SettingSlider { width: root.room * 0.5; steps: 7; label: qsTr("Before a key repeats"); level: ((root.values.wait || 500) - 200) / 1200; onMoved: level => Settings.setSoon("wait", Math.round(200 + level * 1200)) }
    }
    SettingRow {
        title: qsTr("How fast it repeats")
        // The setting is the time between two letters, so less is faster.
        SettingSlider { width: root.room * 0.5; steps: 7; label: qsTr("How fast it repeats"); level: (110 - (root.values.every || 30)) / 100; onMoved: level => Settings.setSoon("every", Math.round(110 - level * 100)) }
    }
    SettingWords { text: qsTr("Trackpad"); bottomPadding: 4 }
    SettingRow {
        first: true
        title: qsTr("Speed of the pointer")
        SettingSlider { width: root.room * 0.5; steps: 11; label: qsTr("Speed of the pointer"); level: ((root.values.fast || 0) + 1) / 2; onMoved: level => Settings.setSoon("fast", Math.round((level * 2 - 1) * 10) / 10) }
    }
    SettingSwitch {
        title: qsTr("Tap to click")
        about: qsTr("Two fingers for the menu of something")
        on: root.values.tap === true
        onUse: Settings.set("tap", !on)
    }
    SettingSwitch {
        title: qsTr("Pages follow your fingers")
        about: qsTr("Like paper on a table. Off, they go the other way.")
        on: root.values.paper === true
        onUse: Settings.set("paper", !on)
    }
    SettingWords { text: qsTr("Mouse"); bottomPadding: 4 }
    SettingRow {
        first: true
        title: qsTr("Speed of the pointer")
        SettingSlider { width: root.room * 0.5; steps: 11; label: qsTr("Speed of the mouse"); level: ((root.values.mouse || 0) + 1) / 2; onMoved: level => Settings.setSoon("mouse", Math.round((level * 2 - 1) * 10) / 10) }
    }
}
