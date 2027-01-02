// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetBattery: the page "Battery"
// =============================================================================
import QtQuick

import Quickshell.Services.UPower

SettingPage {
    id: root

    readonly property var battery: UPower.displayDevice
    readonly property bool there: root.battery !== null && root.battery.ready && root.battery.isLaptopBattery
    readonly property real level: root.there ? root.battery.percentage : 0
    readonly property bool low: root.level <= 0.15 && UPower.onBattery
    readonly property real lasts: !root.there ? 0 : UPower.onBattery ? root.battery.timeToEmpty : root.battery.timeToFull
    // The real one knows how worn it is. The one on display is only a sum.
    readonly property var cell: UPower.devices.values.find(one => one.isLaptopBattery && one.healthSupported) || null

    function lasting(seconds: real): string {
        const minutes = Math.round(seconds / 60), hours = Math.floor(minutes / 60);
        return hours > 0 ? qsTr("%1 h %2 min").arg(hours).arg(minutes % 60) : qsTr("%1 min").arg(minutes);
    }

    title: !root.there ? qsTr("This computer has no battery") : qsTr("%1% left").arg(Math.round(root.level * 100))
    about: !root.there ? qsTr("It always runs on the power from the wall.")
        : root.lasts <= 0 ? (UPower.onBattery ? "" : root.level > 0.98 ? qsTr("It is full.") : qsTr("It is plugged in."))
        : UPower.onBattery ? qsTr("That is about %1 like this.").arg(root.lasting(root.lasts)) : qsTr("Full in about %1.").arg(root.lasting(root.lasts))
    picture: Item {
        Rectangle {
            id: shell
            anchors.centerIn: parent
            width: 190
            height: 92
            radius: 24
            color: "transparent"
            border { width: 4; color: Look.quiet }
            Rectangle { x: 10; y: 10; width: Math.max(28, 170 * (root.there ? root.level : 1)); height: 72; radius: 15; color: root.low ? Look.warning : root.there ? Look.chosen : Look.field }
            Rectangle { anchors { left: parent.right; leftMargin: 6; verticalCenter: parent.verticalCenter } width: 6; height: 32; radius: 3; color: Look.quiet }
            Glyph { visible: !root.there; anchors.centerIn: parent; size: 40; name: "power"; color: Look.quiet }
        }
    }

    SettingRow {
        first: true
        below: true
        title: qsTr("How it uses power")
        about: [qsTr("Lasts longest. Heavy work takes more time."), qsTr("Fast when it has to be, and calm when it can be."), qsTr("As fast as it goes. It gets warmer and lasts shorter.")][PowerProfiles.profile] || ""
        SettingParts {
            options: [[String(PowerProfile.PowerSaver), qsTr("Lasts longer")], [String(PowerProfile.Balanced), qsTr("In between")]].concat(PowerProfiles.hasPerformanceProfile ? [[String(PowerProfile.Performance), qsTr("Faster")]] : [])
            chosen: String(PowerProfiles.profile)
            onUse: key => PowerProfiles.profile = Number(key)
        }
    }
    SettingRow {
        visible: root.cell !== null
        title: qsTr("How much it still holds")
        about: qsTr("Every battery gets a little smaller over the years")
        Text { text: root.cell ? Math.round(root.cell.healthPercentage) + "%" : ""; color: Look.quiet; font { family: Look.numbers; pixelSize: 15 } }
    }
}
