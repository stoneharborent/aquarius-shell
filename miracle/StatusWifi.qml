// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// StatusWifi: connected, not connected, or no Wi-Fi in this machine at all
// =============================================================================
import QtQuick

import Quickshell.Networking

Glyph {
    id: root

    readonly property var device: Networking.devices.values.find(d => d.type === DeviceType.Wifi) || null
    readonly property bool connected: root.device !== null && root.device.connected

    visible: root.device !== null
    name: root.connected ? "wifi" : "wifi-off"
    color: root.connected ? Look.ink : Look.quiet

    Accessible.role: Accessible.StaticText
    Accessible.name: root.connected ? qsTr("Wi-Fi is on") : qsTr("Wi-Fi is not connected")
}
