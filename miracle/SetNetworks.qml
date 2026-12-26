// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetNetworks: the page "Networks"
// =============================================================================
import QtQuick

import Quickshell.Networking

SettingPage {
    id: root

    readonly property var wifi: Networking.devices.values.find(d => d.type === DeviceType.Wifi) || null
    readonly property var network: root.wifi ? root.wifi.networks.values.find(n => n.connected) || null : null
    readonly property bool cable: Networking.devices.values.some(d => d.type === DeviceType.Wired && d.connected)

    title: root.network ? root.network.name : root.cable ? qsTr("Connected by cable") : qsTr("Not connected")
    about: root.network && root.cable ? qsTr("And by cable, which goes first.") : root.network || root.cable ? qsTr("You are online with this.") : qsTr("Choose a network below.")
    picture: Item {
        Arcs { anchors.centerIn: parent; size: 150; strength: root.network ? root.network.signalStrength : 0; color: root.network ? Look.accent : Look.quiet }
    }
    WifiPage {
        x: -20
        width: root.room + 38
        alone: true
        wantsKeys: false
        tallest: 100000
    }
}
