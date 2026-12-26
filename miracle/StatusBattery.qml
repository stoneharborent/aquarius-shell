// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// StatusBattery: up to four bars. In the warning colour when it is nearly empty.
// =============================================================================
import QtQuick

import Quickshell.Services.UPower

Glyph {
    id: root

    readonly property var device: UPower.displayDevice
    readonly property bool present: root.device !== null && root.device.ready && root.device.isLaptopBattery
    readonly property real level: root.present ? root.device.percentage : 0
    readonly property bool low: root.level <= 0.15 && UPower.onBattery

    visible: root.present
    name: "battery"
    color: root.low ? Look.warning : Look.ink

    Accessible.role: Accessible.StaticText
    Accessible.name: qsTr("Battery %1%").arg(Math.round(root.level * 100))

    Repeater {
        model: Math.max(1, Math.ceil(root.level * 4))

        Rectangle {
            required property int index
            readonly property real grid: root.size / 24

            x: (4.7 + index * 3) * grid
            y: 10.2 * grid
            width: 1.6 * grid
            height: 3.6 * grid
            radius: width / 2
            color: root.color
        }
    }
}
