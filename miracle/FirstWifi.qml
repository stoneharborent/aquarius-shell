// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FirstWifi: the same list of networks as in quick controls
// =============================================================================
import QtQuick

import Quickshell.Networking

FirstPage {
    id: root

    property alias tallest: page.tallest
    readonly property bool online: Networking.devices.values.some(d => d.connected)

    title: qsTr("Connect to Wi-Fi")
    about: root.online ? qsTr("You're connected.") : qsTr("For updates, and for everything that lives on the web.")
    go: root.online ? qsTr("Next") : qsTr("Not now")
    width: 440
    height: page.height

    WifiPage {
        id: page
        width: parent.width
        alone: true
        focus: true
    }
}
