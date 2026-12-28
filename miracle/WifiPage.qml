// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// WifiPage: the networks around you
// =============================================================================
// Click one to connect. If it has a lock and this computer doesn't know it yet,
// the row unfolds and asks for the password. A password that turns out to be
// wrong is asked for again, in the same place.
//
// Networks at work or at a school want a name, a certificate and more. Those
// open the settings, and so do the very old ones with a WEP key. In the first
// start there are no settings yet, so there they are left out.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Io
import Quickshell.Networking

RadioPage {
    id: root

    readonly property var device: Networking.devices.values.find(d => d.type === DeviceType.Wifi) || null

    title: qsTr("Wi-Fi")
    there: root.device !== null && Networking.wifiHardwareEnabled
    on: root.there && Networking.wifiEnabled
    onUse: Networking.wifiEnabled = !Networking.wifiEnabled
    instead: !root.there ? qsTr("This computer has no Wi-Fi, or it is switched off")
        : !root.on ? qsTr("Wi-Fi is off")
        : root.items.length === 0 ? qsTr("Looking for networks")
        : ""

    // --- which ones, and in what order -----------------------------------------------
    // A network that comes and goes must not move the others around under the
    // mouse, so how well they reach you only counts in steps, like the arcs.
    readonly property var around: !root.on ? [] : root.device.networks.values.filter(n => n.name !== "" && !(First.open && root.kind(n) === "more") && (n.signalStrength > 0 || n.connected || n.stateChanging))
    onAroundChanged: root.sort()
    function sort(): void {
        if (root.asked !== null) {
            const stay = root.items.filter(n => n === root.asked || root.around.includes(n));
            root.items = stay.concat(root.around.filter(n => !stay.includes(n)));
            return;
        }
        const worth = n => (n.connected ? 100 : n.known ? 50 : 0) + [0.3, 0.55, 0.8].filter(step => n.signalStrength >= step).length;
        root.items = root.around.slice().sort((a, b) => worth(b) - worth(a) || a.name.localeCompare(b.name));
    }

    // Looking for networks costs battery, so only while somebody is looking too.
    Component.onCompleted: root.look(true)
    Component.onDestruction: root.look(false)
    onOnChanged: root.look(true)
    function look(on: bool): void {
        if (root.device !== null)
            root.device.scannerEnabled = on && root.on;
    }

    // --- connecting --------------------------------------------------------------------
    // The network whose row is unfolded, and the one we are trying to reach.
    property var asked: null
    property var tried: null
    // A password was tried and was wrong. `fresh` is a network this computer did
    // not know before, so a wrong password should not make it a known one.
    property bool wrong: false
    property bool fresh: false
    property var lost: null

    unfolded: root.asked !== null || another.open
    onFold: root.close()

    function close(): void {
        if (root.asked !== null && root.wrong && root.fresh)
            root.asked.forget();
        root.asked = null;
        root.wrong = false;
        another.open = false;
        root.sort();
        root.forceActiveFocus();
    }
    function ask(network: var): void {
        another.open = false;
        root.asked = network;
    }
    function reach(network: var, password: string): void {
        root.fresh = root.wrong && root.fresh || !network.known;
        root.wrong = false;
        root.lost = null;
        root.tried = network;
        root.asked = null;
        root.forceActiveFocus();
        if (password === "")
            network.connect();
        else
            network.connectWithPsk(password);
    }
    function failed(network: var, password: bool): void {
        if (root.tried !== network)
            return;
        root.tried = null;
        if (password) {
            root.wrong = true;
            root.ask(network);
        } else {
            root.lost = network;
        }
    }
    function kind(network: var): string {
        switch (network.security) {
        case WifiSecurityType.Open:
        case WifiSecurityType.Owe:
            return "open";
        case WifiSecurityType.Sae:
        case WifiSecurityType.Wpa2Psk:
        case WifiSecurityType.WpaPsk:
            return "password";
        }
        return "more";
    }
    function settings(): void {
        Start.command(["gnome-control-center", "wifi"], "app-org.gnome.Settings", "");
        Panels.close();
    }

    row: RadioRow {
        id: row

        required property var modelData
        required property int index
        readonly property var network: row.modelData
        readonly property string kind: root.kind(row.network)
        readonly property bool signIn: row.network.connected && Networking.connectivity === NetworkConnectivity.Portal

        width: parent ? parent.width : 0
        label: row.network.name
        strength: row.network.signalStrength
        on: row.network.connected
        open: root.asked === row.network
        chosen: root.at === row.index
        doing: row.signIn ? qsTr("Wants you to sign in")
            : row.network.connected ? qsTr("Connected")
            : row.network.state === ConnectionState.Disconnecting ? qsTr("Disconnecting")
            : row.network.stateChanging || root.tried === row.network ? qsTr("Connecting")
            : root.lost === row.network ? qsTr("Didn't connect")
            : row.kind === "open" ? qsTr("Open to anyone")
            : ""
        tail: row.network.connected ? "tick" : row.kind === "open" ? "" : "lock"

        onUse: {
            if (row.open)
                root.close();
            else if (row.network.connected)
                root.ask(row.network);
            else if (row.network.stateChanging)
                return;
            else if (row.network.known || row.kind === "open")
                root.reach(row.network, "");
            else if (row.kind === "password")
                root.ask(row.network);
            else
                root.settings();
        }
        onOpenChanged: {
            if (!row.open)
                password.clear();
            else if (!row.network.connected)
                Qt.callLater(() => password.forceActiveFocus());    // it is only just appearing
        }

        Connections {
            target: row.network
            function onConnectionFailed(reason: int): void {
                root.failed(row.network, row.kind === "password" && reason !== ConnectionFailReason.WifiNetworkLost && reason !== ConnectionFailReason.Unknown);
            }
            function onConnectedChanged(): void {
                if (row.network.connected && root.tried === row.network)
                    root.tried = null;
                root.sort();
            }
            // Not every way to fail is told. The reason, if there is one, comes
            // at the same moment as this, so wait and see.
            function onStateChanged(): void {
                if (row.network.state === ConnectionState.Disconnected)
                    gone.restart();
            }
        }
        Timer {
            id: gone
            interval: 600
            onTriggered: if (!row.network.connected && !row.network.stateChanging) root.failed(row.network, false)
        }

        Column {
            width: parent.width
            spacing: 12

            Text {
                visible: root.wrong && !row.network.connected
                width: parent.width
                leftPadding: 2
                wrapMode: Text.Wrap
                text: qsTr("That password didn't work. Try it once more.")
                color: Look.warning
                font { family: Look.words; pixelSize: Look.small; weight: Font.Medium }
            }
            AskField {
                id: password
                visible: !row.network.connected
                width: parent.width
                secret: true
                hint: qsTr("Password")
                onAccepted: if (go.ready) root.reach(row.network, password.text)
            }
            Row {
                spacing: 10
                readonly property int each: row.signIn ? (parent.width - 20) / 3 : (parent.width - 10) / 2

                PushButton {
                    width: parent.each
                    label: row.network.connected ? qsTr("Forget") : qsTr("Not now")
                    onUse: {
                        const network = row.network;
                        const forget = network.connected;
                        root.close();
                        if (forget)
                            network.forget();
                    }
                }
                PushButton {
                    visible: row.network.connected
                    width: parent.each
                    label: qsTr("Disconnect")
                    onUse: {
                        const network = row.network;
                        root.close();
                        network.disconnect();
                    }
                }
                PushButton {
                    visible: row.signIn
                    main: true
                    width: parent.each
                    label: qsTr("Sign in")
                    onUse: {
                        // Any page that isn't encrypted is turned into theirs.
                        Qt.openUrlExternally("http://nmcheck.gnome.org/");
                        Panels.close();
                    }
                }
                PushButton {
                    id: go
                    visible: !row.network.connected
                    main: true
                    width: parent.each
                    label: qsTr("Connect")
                    ready: password.text.length >= 8
                    onUse: root.reach(row.network, password.text)
                }
            }
        }
    }

    // --- one that hides its name ----------------------------------------------------------
    Column {
        visible: root.on
        width: parent.width
        height: visible ? implicitHeight : 0
        topPadding: 9

        Rectangle {
            x: 4
            width: parent.width - 8
            height: 1
            color: Look.line
        }
        Item { width: 1; height: 5 }
        RadioRow {
            id: another

            width: parent.width
            plain: true
            label: qsTr("Another network")
            doing: join.running ? qsTr("Connecting") : ""
            tail: "right"
            onUse: {
                if (another.open) {
                    root.close();
                } else if (!join.running) {
                    root.asked = null;
                    root.wrong = false;
                    trouble.text = "";
                    another.open = true;
                    Qt.callLater(() => ssid.forceActiveFocus());
                }
            }
            onOpenChanged: if (!another.open) key.clear()

            Column {
                width: parent.width
                spacing: 12

                Text {
                    id: trouble
                    visible: text !== ""
                    width: parent.width
                    leftPadding: 2
                    wrapMode: Text.Wrap
                    color: Look.warning
                    font { family: Look.words; pixelSize: Look.small; weight: Font.Medium }
                }
                AskField {
                    id: ssid
                    width: parent.width
                    hint: qsTr("Its name, exactly as it is written")
                    KeyNavigation.tab: key
                    onAccepted: key.forceActiveFocus()
                }
                AskField {
                    id: key
                    width: parent.width
                    secret: true
                    hint: qsTr("Password, if it has one")
                    KeyNavigation.backtab: ssid
                    onAccepted: if (enter.ready) enter.use()
                }
                Row {
                    spacing: 10
                    PushButton {
                        width: (key.width - 10) / 2
                        label: qsTr("Not now")
                        onUse: root.close()
                    }
                    PushButton {
                        id: enter
                        main: true
                        width: (key.width - 10) / 2
                        label: qsTr("Connect")
                        ready: ssid.text !== "" && (key.text === "" || key.text.length >= 8)
                        onUse: {
                            join.words = JSON.stringify({ name: ssid.text, password: key.text });
                            join.running = true;
                            root.close();
                        }
                    }
                }
            }
        }
    }
    Process {
        id: join
        // Through its front door, because anybody can read the words behind a
        // command that is running.
        property string words: ""
        command: ["gjs", "-m", decodeURIComponent(String(Qt.resolvedUrl("join-hidden.js")).replace("file://", ""))]
        stdinEnabled: true
        onStarted: {
            join.write(join.words + "\n");
            join.words = "";
        }
        onExited: code => {
            if (code === 0) {
                ssid.text = "";
                return;
            }
            trouble.text = code === 3 ? qsTr("That password didn't work. Try it once more.") : qsTr("There is no network with this name here.");
            root.asked = null;
            another.open = true;
            Qt.callLater(() => (code === 3 ? key : ssid).forceActiveFocus());
        }
    }
}
