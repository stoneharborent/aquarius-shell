// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetBluetooth: the page "Bluetooth"
// =============================================================================
import QtQuick

import Quickshell.Bluetooth

SettingPage {
    id: root

    readonly property var joined: Bluetooth.devices.values.filter(d => d.connected)

    title: root.joined.length === 0 ? qsTr("Nothing connected") : root.joined.length === 1 ? root.joined[0].name : qsTr("%1 devices").arg(root.joined.length)
    about: root.joined.length === 0 ? qsTr("Headphones, a mouse, a keyboard. Hold their button until they blink, and they appear below.") : qsTr("They connect by themselves from now on.")
    picture: Item {
        Repeater {
            model: 3
            Rectangle {
                required property int index
                anchors.centerIn: parent
                width: 76 + index * 58
                height: width
                radius: width / 2
                color: index === 0 && root.joined.length > 0 ? Look.chosen : "transparent"
                border { width: index === 0 ? 0 : 1.5; color: Qt.alpha(root.joined.length > 0 ? Look.accent : Look.quiet, 0.6 - index * 0.2) }
            }
        }
        Glyph { anchors.centerIn: parent; size: 40; name: "bluetooth"; color: root.joined.length > 0 ? Look.chosenInk : Look.quiet }
    }
    BluetoothPage {
        x: -20
        width: root.room + 38
        alone: true
        wantsKeys: false
        tallest: 100000
    }
}
