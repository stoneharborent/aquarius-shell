// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// NotchPiece: the notch of a MacBook joins in
// =============================================================================
// While something runs or arrives, the black grows wider and shows it on both
// sides of the camera: a notification, a video of the screen that is being made,
// or something an app is busy with, like an export. When there is nothing to
// say it is as small as the notch itself, and you don't see it.
//
// On a screen without a notch, or when the bar is too full, `on` is false and the
// bar shows the first two the way it always does.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Io

import "notch.js" as Notch

Item {
    id: root

    property var screen: null
    // Where the things on the left of the bar end, and those on the right begin.
    property real from: 0
    property real to: 0

    // --- where it is --------------------------------------------------------------
    property string told: ""
    property string which: ""       // the name of the screen it belongs to
    readonly property var notch: root.screen && (root.which === "" || root.which === root.screen.name) ? Notch.read(root.told, root.screen.width) : null
    readonly property int room: root.notch ? Notch.room(root.notch, root.from, root.to, 14, 86) : 0
    readonly property bool on: root.room > 0

    // MIRACLE_NOTCH holds the same words as the file, to try it on another screen.
    Component.onCompleted: {
        const pretend = Quickshell.env("MIRACLE_NOTCH") || "";
        if (pretend !== "")
            root.told = pretend;
        else
            look.running = true;
    }
    Process {
        id: look
        command: ["sh", "-c", 'for f in /sys/class/drm/card*-eDP-*/panel_geometry; do [ -e "$f" ] || continue; d=${f%/*}; echo "${d#*card*-}"; cat "$f"; break; done']
        stdout: StdioCollector {
            onStreamFinished: {
                const lines = this.text.split("\n");
                root.which = lines.shift().trim();
                root.told = lines.join("\n");
            }
        }
    }
    // The strip beside the notch can be switched on and off while we run.
    Connections {
        target: root.screen
        ignoreUnknownSignals: true
        function onHeightChanged(): void { if (root.which !== "") look.running = true; }
    }

    // --- what it shows ------------------------------------------------------------
    readonly property var busy: Notices.items.filter(item => { const p = Notices.progressOf(item.n); return p >= 0 && p < 100; }).pop() || null
    readonly property string now: !root.on ? "" : Notices.shown ? "notice" : Shots.recording ? "record" : root.busy ? "busy" : ""
    // What it still shows while it shrinks.
    property string was: ""
    property var item: null
    onNowChanged: root.keep()
    onBusyChanged: root.keep()
    function keep(): void {
        if (root.now === "")
            return;
        root.was = root.now;
        root.item = root.now === "notice" ? Notices.shown : root.now === "busy" ? root.busy : null;
    }
    Connections {
        target: Notices
        function onShownChanged(): void { root.keep(); }
    }
    readonly property var n: root.item ? root.item.n : null
    readonly property int side: (piece.wide - (root.notch ? root.notch.width : 0)) / 2 - 16 - 8

    visible: root.notch !== null
    x: root.notch ? root.notch.x + root.notch.width / 2 : 0

    Rectangle {
        id: piece

        // As wide as the words need, but never past what stands in the bar.
        readonly property int wide: {
            const beside = Math.max(words.x + words.implicitWidth, root.was === "notice" ? more.implicitWidth + 16 : 0) + 14;
            return Math.min(root.room, Math.max(440, Math.ceil((root.notch ? root.notch.width : 0) + 2 * beside)));
        }

        x: -width / 2
        width: root.now !== "" ? piece.wide : root.notch ? root.notch.width : 0
        height: root.now !== "" ? 40 : root.notch ? Math.min(40, root.notch.height) : 0
        color: Look.notch
        bottomLeftRadius: 12
        bottomRightRadius: 12
        clip: true
        Behavior on width { NumberAnimation { duration: Look.glide; easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve } } }
        Behavior on height { NumberAnimation { duration: Look.glide; easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve } } }

        Accessible.role: root.now === "notice" ? Accessible.AlertMessage : Accessible.StatusBar
        Accessible.name: words.text

        HoverHandler { onHoveredChanged: if (root.now === "notice" || !hovered) Notices.held = hovered }
        Tap { enabled: root.now === "busy" || root.now === "notice"; onTapped: if (root.item) Notices.show(root.item) }

        Item {
            anchors { top: parent.top; horizontalCenter: parent.horizontalCenter }
            width: piece.wide
            height: 40
            opacity: root.now !== "" ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: Look.fade } }

            AppPicture {
                id: picture
                visible: root.was !== "record"
                x: 14
                anchors.verticalCenter: parent.verticalCenter
                width: 22
                height: 22
                source: root.item ? root.item.picture : ""
                name: root.item ? root.item.name : ""
                ink: Look.wallInk
            }
            Rectangle {
                visible: root.was === "record"
                x: 18
                anchors.verticalCenter: parent.verticalCenter
                width: 10
                height: 10
                radius: 5
                color: Look.recording
            }
            Text {
                id: words
                x: root.was === "record" ? 38 : 45
                width: root.side - x + 16
                anchors.verticalCenter: parent.verticalCenter
                elide: Text.ElideRight
                maximumLineCount: 1
                textFormat: Text.PlainText
                text: root.was === "record" ? (Shots.ending ? qsTr("Saving") : Shots.clock) : root.n ? Notices.words(root.n.summary) : ""
                color: Look.wallInk
                font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold; features: ({ "tnum": 1 }) }
            }

            // On the other side of the camera.
            Text {
                id: more
                visible: root.was === "notice"
                anchors { right: parent.right; rightMargin: 16; verticalCenter: parent.verticalCenter }
                width: root.side
                horizontalAlignment: Text.AlignRight
                elide: Text.ElideRight
                maximumLineCount: 1
                textFormat: Text.PlainText
                text: root.n ? Notices.words(root.n.body).replace(/\n/g, " ") : ""
                color: Look.wallQuiet
                font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
            }
            Row {
                id: progress
                readonly property int percent: root.n ? Math.max(0, Notices.progressOf(root.n)) : 0
                visible: root.was === "busy"
                anchors { right: parent.right; rightMargin: 16; verticalCenter: parent.verticalCenter }
                spacing: 9
                Ring { anchors.verticalCenter: parent.verticalCenter; part: progress.percent / 100 }
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: progress.percent + "%"
                    color: Look.wallInk
                    font { family: Look.numbers; pixelSize: Look.text; weight: Font.DemiBold; features: ({ "tnum": 1 }) }
                }
            }
            Rectangle {
                visible: root.was === "record"
                anchors { right: parent.right; rightMargin: 8; verticalCenter: parent.verticalCenter }
                width: stop.width + 26
                height: 26
                radius: 13
                color: Look.chosen
                opacity: Shots.ending ? 0.45 : 1
                Accessible.role: Accessible.Button
                Accessible.name: stop.text
                Accessible.onPressAction: Shots.stop()
                Text {
                    id: stop
                    anchors.centerIn: parent
                    text: qsTr("Stop")
                    color: Look.chosenInk
                    font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
                }
                Tap { enabled: root.now === "record"; onTapped: Shots.stop() }
            }
        }
    }
}
