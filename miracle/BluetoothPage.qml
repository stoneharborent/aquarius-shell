// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// BluetoothPage: your headphones, mouse and keyboard, and what else is near
// =============================================================================
// Yours come first. Something new is paired and connected in one click, and
// connects by itself from then on.
//
// A few keyboards want a code typed on them. That still happens in the settings.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Bluetooth

RadioPage {
    id: root

    readonly property var adapter: Bluetooth.defaultAdapter

    title: qsTr("Bluetooth")
    there: root.adapter !== null
    on: root.there && root.adapter.enabled
    onUse: root.adapter.enabled = !root.adapter.enabled
    instead: !root.there ? qsTr("This computer has no Bluetooth")
        : !root.on ? qsTr("Bluetooth is off")
        : root.items.length === 0 ? qsTr("Looking for devices")
        : ""

    // --- which ones, and in what order ---------------------------------------------
    // Something new that doesn't say what it is called is only a row of numbers.
    readonly property var around: !root.on ? [] : root.adapter.devices.values.filter(d => d.paired || d.deviceName !== "")
    onAroundChanged: root.sort()
    function sort(): void {
        if (root.asked !== null) {
            const stay = root.items.filter(d => d === root.asked || root.around.includes(d));
            root.items = stay.concat(root.around.filter(d => !stay.includes(d)));
            return;
        }
        const worth = d => d.connected ? 2 : d.paired ? 1 : 0;
        root.items = root.around.slice().sort((a, b) => worth(b) - worth(a) || a.name.localeCompare(b.name));
    }

    Component.onCompleted: root.look(true)
    Component.onDestruction: root.look(false)
    onOnChanged: root.look(true)
    function look(on: bool): void {
        if (root.adapter !== null && root.adapter.discovering !== (on && root.on))
            root.adapter.discovering = on && root.on;
    }

    // --- connecting -----------------------------------------------------------------
    property var asked: null
    property var tried: null
    property var lost: null

    unfolded: root.asked !== null
    onFold: root.close()

    function close(): void {
        root.asked = null;
        root.sort();
        root.forceActiveFocus();
    }
    function failed(device: var): void {
        if (root.tried !== device)
            return;
        root.tried = null;
        root.lost = device;
        if (!device.paired)
            root.asked = device;
    }
    function drawing(icon: string): string {
        const all = { "audio-head": "headphones", "audio": "speaker", "input-key": "keyboard", "input-mouse": "mouse", "input-tab": "mouse", "input-gam": "controller", "phone": "phone" };
        return all[Object.keys(all).find(start => icon.startsWith(start))] || "bluetooth";
    }

    row: RadioRow {
        id: row

        required property var modelData
        required property int index
        readonly property var device: row.modelData

        width: parent ? parent.width : 0
        heading: !row.device.paired && row.index > 0 && root.items[row.index - 1].paired ? qsTr("Near you") : ""
        label: row.device.name
        glyph: root.drawing(row.device.icon)
        on: row.device.connected
        open: root.asked === row.device
        chosen: root.at === row.index
        doing: row.device.connected ? (row.device.batteryAvailable ? qsTr("%1% left").arg(Math.round(row.device.battery * 100)) : qsTr("Connected"))
            : row.device.state === BluetoothDeviceState.Disconnecting ? qsTr("Disconnecting")
            : row.device.pairing || row.device.state === BluetoothDeviceState.Connecting || root.tried === row.device ? qsTr("Connecting")
            : root.lost === row.device && !row.open ? qsTr("Didn't answer")
            : ""
        tail: row.device.connected ? "tick" : ""

        onUse: {
            if (row.open) {
                root.close();
            } else if (row.device.connected) {
                root.asked = row.device;
            } else if (root.tried !== row.device && !row.device.pairing) {
                root.asked = null;
                root.lost = null;
                root.tried = row.device;
                if (row.device.paired)
                    row.device.connect();
                else
                    row.device.pair();
            }
        }

        Connections {
            target: row.device
            function onPairedChanged(): void {
                if (row.device.paired && root.tried === row.device) {
                    // So that it may connect by itself next time.
                    row.device.trusted = true;
                    if (!row.device.connected)
                        row.device.connect();
                }
                root.sort();
            }
            function onPairingChanged(): void {
                if (!row.device.pairing)
                    gone.restart();
            }
            function onStateChanged(): void {
                if (row.device.state === BluetoothDeviceState.Disconnected)
                    gone.restart();
            }
            function onConnectedChanged(): void {
                if (row.device.connected && root.tried === row.device)
                    root.tried = null;
                root.sort();
            }
        }
        // The end of one step and the start of the next don't come in one piece.
        Timer {
            id: gone
            interval: 1500
            onTriggered: if (!row.device.connected && !row.device.pairing && row.device.state === BluetoothDeviceState.Disconnected) root.failed(row.device)
        }

        Column {
            width: parent.width
            spacing: 12

            Text {
                visible: !row.device.connected
                width: parent.width
                leftPadding: 2
                wrapMode: Text.Wrap
                text: qsTr("It didn't pair. Is it still waiting to be found? If it wants a code, pair it in the settings.")
                color: Look.quiet
                font { family: Look.words; pixelSize: Look.small }
            }
            Row {
                spacing: 10

                PushButton {
                    width: (row.width - 34) / 2
                    label: row.device.connected ? qsTr("Forget") : qsTr("Settings")
                    onUse: {
                        const device = row.device;
                        root.close();
                        if (device.connected) {
                            device.forget();
                        } else {
                            Start.command(["gnome-control-center", "bluetooth"], "app-org.gnome.Settings", "");
                            Panels.close();
                        }
                    }
                }
                PushButton {
                    width: (row.width - 34) / 2
                    main: !row.device.connected
                    label: row.device.connected ? qsTr("Disconnect") : qsTr("Try again")
                    onUse: {
                        const device = row.device;
                        root.close();
                        if (device.connected)
                            device.disconnect();
                        else
                            row.use();
                    }
                }
            }
        }
    }

    Item {
        width: parent.width
        height: root.instead === "" && !root.around.some(d => !d.paired) ? 40 : 0
        visible: height > 0
        Text {
            x: 14
            anchors.verticalCenter: parent.verticalCenter
            text: qsTr("Looking for more")
            color: Look.quiet
            font { family: Look.words; pixelSize: Look.small }
        }
    }
}
