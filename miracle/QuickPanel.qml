// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// QuickPanel: what you change often, as tiles and sliders
// =============================================================================
// The last row is only there while something plays. Wi-Fi and Bluetooth have a
// page of their own, that takes the place of all this and has a way back.
// =============================================================================
import QtQuick

import Quickshell.Bluetooth
import Quickshell.Networking
import Quickshell.Services.Mpris

Sheet {
    id: root

    name: "quick"
    from: root.width
    wide: 396
    tall: page.item ? page.item.height : stack.height + 40
    leave: () => page.item ? page.item.leave() : Panels.close()

    Component.onCompleted: {
        Levels.read();
        root.part = Panels.part;
    }

    // "wifi", "bluetooth" or nothing. It stays as it is while the panel fades
    // away, and by then Panels.part is already empty.
    property string part: ""
    Connections {
        target: Panels
        function onPartChanged(): void {
            if (root.open)
                root.part = Panels.part;
        }
    }
    Behavior on tall {
        enabled: root.moves
        NumberAnimation { duration: Look.fade; easing.type: Easing.OutCubic }
    }
    property bool moves: false
    onPartChanged: root.moves = true
    Loader {
        id: page
        focus: true
        active: root.part !== ""
        sourceComponent: root.part === "wifi" ? wifiPage : bluetoothPage
        onStatusChanged: if (page.status === Loader.Null) root.first.forceActiveFocus()
    }
    Component {
        id: wifiPage
        WifiPage { tallest: root.height - Look.barHeight - 2 * Look.gap; onBack: Panels.part = "" }
    }
    Component {
        id: bluetoothPage
        BluetoothPage { tallest: root.height - Look.barHeight - 2 * Look.gap; onBack: Panels.part = "" }
    }

    // --- Wi-Fi and Bluetooth -------------------------------------------------------
    readonly property var wifi: Networking.devices.values.find(d => d.type === DeviceType.Wifi) || null
    readonly property var network: root.wifi ? root.wifi.networks.values.find(n => n.connected) || null : null
    readonly property var bluetooth: Bluetooth.defaultAdapter
    readonly property var paired: Bluetooth.devices.values.filter(d => d.connected)

    // The one that plays, or else the one that could.
    readonly property var player: Mpris.players.values.find(p => p.isPlaying) || Mpris.players.values.find(p => p.canPlay && p.trackTitle) || null

    Column {
        id: stack
        visible: root.part === ""
        x: 20
        y: 20
        width: 356
        spacing: 10

        Grid {
            columns: 2
            spacing: 10
            columnSpacing: 12
            bottomPadding: 6

            QuickTile {
                glyph: Networking.wifiEnabled ? "wifi" : "wifi-off"
                label: qsTr("Wi-Fi")
                there: root.wifi !== null && Networking.wifiHardwareEnabled
                on: this.there && Networking.wifiEnabled
                doing: root.wifi === null ? qsTr("Not found")
                    : !Networking.wifiEnabled ? qsTr("Off")
                    : root.network ? root.network.name : qsTr("Not connected")
                more: true
                onUse: Panels.part = "wifi"
            }
            QuickTile {
                glyph: "bluetooth"
                label: qsTr("Bluetooth")
                there: root.bluetooth !== null
                on: this.there && root.bluetooth.enabled
                doing: root.bluetooth === null ? qsTr("Not found")
                    : !root.bluetooth.enabled ? qsTr("Off")
                    : root.paired.length === 0 ? qsTr("On")
                    : root.paired.length === 1 ? root.paired[0].name : qsTr("%1 devices").arg(root.paired.length)
                more: true
                onUse: Panels.part = "bluetooth"
            }
            QuickTile {
                glyph: "moon"
                label: qsTr("Quiet")
                on: Notices.quiet
                doing: this.on ? qsTr("On") : qsTr("Off")
                onUse: Notices.setQuiet(!Notices.quiet)
            }
            QuickTile {
                glyph: "eye"
                label: qsTr("Night light")
                on: Levels.night
                doing: this.on ? qsTr("From sunset") : qsTr("Off")
                onUse: Levels.setNight(!Levels.night)
            }
        }

        Slider {
            visible: Levels.hasSound
            width: parent.width
            glyph: this.level > 0 ? "sound" : "sound-off"
            label: qsTr("Volume")
            level: Levels.sound
            onMoved: level => Levels.setSound(level)
        }
        Slider {
            visible: Levels.hasLight
            width: parent.width
            glyph: "sun"
            label: qsTr("Brightness")
            level: Levels.light
            onMoved: level => Levels.setLight(level)
        }

        Item {
            visible: root.player !== null
            width: parent.width
            height: 82

            Rectangle {
                y: 6
                width: parent.width
                height: 76
                radius: 16
                color: Look.field

                Rounded {
                    x: 12
                    y: 12
                    width: 52
                    height: 52
                    radius: 10
                    AppPicture {
                        anchors.fill: parent
                        source: root.player ? root.player.trackArtUrl : ""
                        name: root.player ? root.player.identity : ""
                        whole: false
                    }
                }
                Text {
                    x: 78
                    y: 17
                    width: parent.width - 78 - 96
                    elide: Text.ElideRight
                    textFormat: Text.PlainText
                    text: root.player ? root.player.trackTitle || root.player.identity : ""
                    color: Look.ink
                    font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                }
                Text {
                    x: 78
                    y: 38
                    width: parent.width - 78 - 96
                    elide: Text.ElideRight
                    textFormat: Text.PlainText
                    text: root.player ? root.player.trackArtist || root.player.identity : ""
                    color: Look.quiet
                    font { family: Look.words; pixelSize: Look.small }
                }
                Row {
                    anchors.right: parent.right
                    anchors.rightMargin: 14
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 18
                    Glyph {
                        size: 22
                        name: root.player && root.player.isPlaying ? "pause" : "play"
                        Accessible.role: Accessible.Button
                        Accessible.name: root.player && root.player.isPlaying ? qsTr("Pause") : qsTr("Play")
                        Accessible.onPressAction: root.player.togglePlaying()
                        Tap { margin: 8; onTapped: root.player.togglePlaying() }
                    }
                    Glyph {
                        size: 22
                        opacity: root.player && root.player.canGoNext ? 1 : 0.4
                        name: "next"
                        Accessible.role: Accessible.Button
                        Accessible.name: qsTr("Next")
                        Accessible.onPressAction: root.player.next()
                        Tap { margin: 8; onTapped: if (root.player.canGoNext) root.player.next() }
                    }
                }
            }
        }
    }
}
