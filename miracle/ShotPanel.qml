// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// ShotPanel: choose what to take a picture or a video of
// =============================================================================
// Everything that will not be in it is dimmed. The small bar below has the
// choices. Return does it, Escape leaves. See Shots.qml.
//
// With the camera on, VideoPanel.qml shows the finished video. It needs a picture
// of the screen without all of this on it, so for a moment this is not there.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Services.Pipewire
import Quickshell.Wayland

PanelWindow {
    id: root

    readonly property bool open: Panels.open === "shot"

    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "miracle-shot"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: root.open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    BackgroundEffect.blurRegion: Region {
        item: root.open && !root.away ? tools : null
        radius: tools.radius
        Region { item: root.open && !root.away && finished.visible ? finished : null; radius: finished.radius }
    }

    Component.onCompleted: {
        Shots.look();
        root.fit();
        Qt.callLater(() => all.forceActiveFocus());
        root.see();
    }

    // --- the finished video ----------------------------------------------------------
    readonly property bool camera: root.open && Shots.withCamera
    onCameraChanged: root.see()
    Binding { target: Shots; property: "watching"; value: root.camera }
    Component.onDestruction: Shots.forget()
    // Not on the screen, while a picture of it is made.
    property bool away: false
    function see(): void {
        if (!root.camera || root.away)
            return;
        // Out from under the panel, if there is room for it.
        const part = Shots.part, room = root.width - finished.width - 2 * Look.gap;
        if (part.x + part.width > room && part.width <= room)
            Shots.part = Qt.rect(Math.round(room - part.width), part.y, part.width, part.height);
        root.away = true;
        clear.restart();
        late.restart();
    }
    Timer { id: clear; interval: 80; onTriggered: Shots.snap(root.screen, 0) }
    Timer { id: late; interval: 4000; onTriggered: root.away = false }
    Connections {
        target: Shots
        function onSnapped(): void { root.away = false; root.one(); }
        function onWindowChanged(): void { root.one(); }
        function onWhatChanged(): void { if (Shots.stillOf !== 0) root.see(); }
    }
    // One window by itself, also when others lie on top of it.
    function one(): void {
        if (root.camera && Shots.what === "window" && Shots.window && Shots.stillOf !== Shots.window.id)
            Shots.snap(root.screen, Shots.window.id);
    }
    // The strip that a tall or a side by side video shows, as parts of the hole.
    readonly property var strip: {
        const plan = Shots.planOf(Math.max(2, root.hole.width), Math.max(2, root.hole.height));
        if (!plan.camera || plan.camera.border || plan.screen.width < 1)
            return null;
        const seen = Shots.layout === "beside" ? plan.camera.x : plan.canvas.width;
        const wide = seen / plan.screen.width;
        return wide < 0.995 ? { start: -plan.screen.x / plan.screen.width, wide: wide } : null;
    }
    // The first time, or on a smaller screen than before. A window only knows
    // how large it is a moment after it was made.
    onWidthChanged: root.fit()
    onHeightChanged: root.fit()
    function fit(): void {
        const old = Shots.part;
        if (root.width < 200 || root.height < 200)
            return;
        if (old.width < 20 || old.x + old.width > root.width || old.y + old.height > root.height)
            Shots.part = Qt.rect(Math.round(root.width * 0.2), Math.round(root.height * 0.18), Math.round(root.width * 0.6 / 2) * 2, Math.round(root.height * 0.5 / 2) * 2);
    }

    // --- what will be in it --------------------------------------------------------
    property var pointed: null
    readonly property var window: Shots.window || root.pointed
    function windowAt(x: real, y: real): var {
        const left = root.screen ? root.screen.x : 0, up = root.screen ? root.screen.y : 0;
        return Shots.windows.find(w => x + left >= w.x && x + left < w.x + w.width && y + up >= w.y && y + up < w.y + w.height) || null;
    }
    readonly property rect hole: {
        if (Shots.what === "screen")
            return Qt.rect(0, 0, root.width, root.height);
        if (Shots.what === "part")
            return Shots.part;
        const w = root.window;
        return w ? Qt.rect(w.x - (root.screen ? root.screen.x : 0), w.y - (root.screen ? root.screen.y : 0), w.width, w.height) : Qt.rect(0, 0, 0, 0);
    }
    readonly property bool ready: root.hole.width >= 20 && root.hole.height >= 20 && !(Shots.video && Shots.recording) && !(Shots.withCamera && Shots.lens === "")
    function go(): void {
        if (!root.open || !root.ready)
            return;
        // Return, with the mouse on a window that wasn't clicked on.
        if (Shots.what === "window")
            Shots.window = root.window;
        Shots.go(root.screen, root.hole);
    }

    FocusScope {
        id: all

        anchors.fill: parent
        opacity: 0
        Component.onCompleted: opacity = Qt.binding(() => root.open && !root.away ? 1 : 0)
        Behavior on opacity { enabled: !root.away; NumberAnimation { duration: Look.fade } }

        Keys.onEscapePressed: Panels.close()
        Keys.onReturnPressed: root.go()
        Keys.onEnterPressed: root.go()

        Item {
            id: dimmed
            anchors.fill: parent
            component Shade: Rectangle { color: Look.dim }
            Shade { width: parent.width; height: root.hole.y }
            Shade { y: root.hole.y; width: root.hole.x; height: root.hole.height }
            Shade { x: root.hole.x + root.hole.width; y: root.hole.y; width: parent.width - x; height: root.hole.height }
            Shade { y: root.hole.y + root.hole.height; width: parent.width; height: parent.height - y }
        }
        Rectangle {
            id: edge
            readonly property int out: Shots.what === "part" ? 2 : Shots.what === "window" ? 1 : 0
            visible: root.hole.width > 0
            x: root.hole.x - out
            y: root.hole.y - out
            width: root.hole.width + 2 * out
            height: root.hole.height + 2 * out
            radius: Shots.what === "window" ? 14 : 0
            color: "transparent"
            border { width: 2; color: Look.chosen }
        }
        // Dashes, because this is not the edge of what you chose.
        Repeater {
            model: root.strip ? [root.strip.start, root.strip.start + root.strip.wide] : []
            Column {
                id: dashes
                required property real modelData
                x: root.hole.x + dashes.modelData * root.hole.width - 1
                y: root.hole.y + 4
                spacing: 6
                Repeater {
                    model: Math.max(0, Math.floor((root.hole.height - 8) / 14))
                    Rectangle { width: 2; height: 8; color: Look.chosen }
                }
            }
        }

        MouseArea {
            id: mouse

            // Which sides are being moved: -1, 0 or 1 each. Both 0 moves it all.
            property int across: 0
            property int down: 0
            property string doing: ""
            property point from
            property rect was
            property real panned: 0

            function side(at: real, start: real, length: real): int {
                return Math.abs(at - start) < 12 ? -1 : Math.abs(at - start - length) < 12 ? 1 : 0;
            }
            function near(x: real, y: real): bool {
                const p = Shots.part;
                return x > p.x - 12 && x < p.x + p.width + 12 && y > p.y - 12 && y < p.y + p.height + 12;
            }
            // In the strip, and not on an edge of the part around it.
            function inStrip(x: real, y: real): bool {
                const h = root.hole, s = root.strip;
                return s !== null && y > h.y + 12 && y < h.y + h.height - 12 && x > h.x + s.start * h.width && x < h.x + (s.start + s.wide) * h.width
                    && x > h.x + 12 && x < h.x + h.width - 12;
            }
            function shape(x: real, y: real): int {
                if (mouse.inStrip(x, y))
                    return Qt.SizeHorCursor;
                if (Shots.what !== "part")
                    return Qt.ArrowCursor;
                const p = Shots.part;
                const a = mouse.side(x, p.x, p.width), d = mouse.side(y, p.y, p.height);
                return !mouse.near(x, y) ? Qt.CrossCursor : a && d ? (a === d ? Qt.SizeFDiagCursor : Qt.SizeBDiagCursor)
                    : a ? Qt.SizeHorCursor : d ? Qt.SizeVerCursor : Qt.SizeAllCursor;
            }

            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.ArrowCursor
            onPressed: event => {
                mouse.from = Qt.point(event.x, event.y);
                mouse.was = Shots.part;
                mouse.panned = Shots.pan;
                if (mouse.inStrip(event.x, event.y) && (Shots.what !== "window" || Shots.window && root.windowAt(event.x, event.y) === Shots.window)) {
                    mouse.doing = "pan";
                } else if (Shots.what === "window") {
                    Shots.window = root.windowAt(event.x, event.y);
                } else if (Shots.what === "part") {
                    mouse.doing = mouse.near(event.x, event.y) ? "change" : "new";
                    mouse.across = mouse.side(event.x, mouse.was.x, mouse.was.width);
                    mouse.down = mouse.side(event.y, mouse.was.y, mouse.was.height);
                }
            }
            onReleased: mouse.doing = ""
            onPositionChanged: event => {
                const x = Math.max(0, Math.min(root.width, event.x)), y = Math.max(0, Math.min(root.height, event.y));
                if (Shots.what === "window")
                    root.pointed = root.windowAt(x, y);
                if (mouse.doing === "") {
                    mouse.cursorShape = mouse.shape(x, y);
                    return;
                }
                if (mouse.doing === "pan") {
                    if (root.strip)
                        Shots.pan = Math.max(0, Math.min(1, mouse.panned + (x - mouse.from.x) / root.hole.width / (1 - root.strip.wide)));
                    return;
                }
                let { x: left, y: up } = mouse.was;
                let right = left + mouse.was.width, low = up + mouse.was.height;
                if (mouse.doing === "new") {
                    // A click that slips a little is not a new part.
                    if (Math.abs(x - mouse.from.x) < 6 && Math.abs(y - mouse.from.y) < 6)
                        return;
                    left = Math.min(x, mouse.from.x); right = Math.max(x, mouse.from.x);
                    up = Math.min(y, mouse.from.y); low = Math.max(y, mouse.from.y);
                } else if (mouse.across === 0 && mouse.down === 0) {
                    const dx = Math.max(-left, Math.min(root.width - right, x - mouse.from.x));
                    const dy = Math.max(-up, Math.min(root.height - low, y - mouse.from.y));
                    left += dx; right += dx; up += dy; low += dy;
                } else {
                    if (mouse.across < 0) left = Math.min(x, right - 40);
                    if (mouse.across > 0) right = Math.max(x, left + 40);
                    if (mouse.down < 0) up = Math.min(y, low - 40);
                    if (mouse.down > 0) low = Math.max(y, up + 40);
                }
                // A video needs an even number of pixels.
                Shots.part = Qt.rect(Math.round(left), Math.round(up), Math.round((right - left) / 2) * 2, Math.round((low - up) / 2) * 2);
            }
        }

        // The handles are only a sign. What they do is in the MouseArea.
        Repeater {
            model: Shots.what === "part" ? [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]] : []
            Rectangle {
                required property var modelData
                x: root.hole.x + modelData[0] * root.hole.width / 2 - 6
                y: root.hole.y + modelData[1] * root.hole.height / 2 - 6
                width: 12
                height: 12
                radius: 6
                color: Look.knob
                border { width: 2; color: Look.chosen }
            }
        }
        Rectangle {
            readonly property real under: root.hole.y + root.hole.height + 16
            visible: Shots.what === "part"
            x: Math.max(8, Math.min(root.width - width - 8, root.hole.x + (root.hole.width - width) / 2))
            // Inside, where there is no room below.
            y: under + height > tools.y - 8 ? root.hole.y + root.hole.height - height - 16 - Math.max(0, root.hole.y + root.hole.height - tools.y) : under
            width: size.width + 26
            height: 28
            radius: 9
            color: Look.asking
            Text {
                id: size
                readonly property real scale_: root.screen ? root.screen.devicePixelRatio : 1
                anchors.centerIn: parent
                text: Math.round(root.hole.width * scale_) + " x " + Math.round(root.hole.height * scale_)
                color: Look.ink
                font { family: Look.words; pixelSize: Look.text; weight: Font.Medium; features: ({ "tnum": 1 }) }
            }
        }
        Rectangle {
            visible: Shots.what === "window" && !root.window
            anchors.centerIn: parent
            width: hint.width + 36
            height: 44
            radius: 15
            color: Look.asking
            Text {
                id: hint
                anchors.centerIn: parent
                text: Shots.windows.length > 0 ? qsTr("Click on a window") : qsTr("There is no window open")
                color: Look.ink
                font { family: Look.words; pixelSize: 15; weight: Font.DemiBold }
            }
        }

        // --- the finished video ----------------------------------------------------------
        BorderImage {
            visible: finished.visible
            anchors.fill: finished
            anchors.margins: -110
            source: "art/shadow.png"
            border { left: 200; right: 200; top: 200; bottom: 200 }
        }
        VideoPanel {
            id: finished
            visible: Shots.withCamera
            x: root.width - width - Look.gap
            y: Look.barHeight + Look.gap
            room: tools.y - y - 12
            hole: root.hole
            whole: Qt.size(root.width, root.height)
        }

        // --- the small bar -----------------------------------------------------------
        BorderImage {
            anchors.fill: tools
            anchors.margins: -110
            source: "art/shadow.png"
            border { left: 200; right: 200; top: 200; bottom: 200 }
        }
        Rectangle {
            id: tools

            anchors.horizontalCenter: parent.horizontalCenter
            y: root.height - height - 26
            width: row.width + 28
            height: 68
            radius: 24
            color: Look.sheet
            border { width: 1; color: Look.sheetEdge }
            Behavior on width { NumberAnimation { duration: Look.fade; easing.type: Easing.OutCubic } }

            MouseArea { anchors.fill: parent; hoverEnabled: true }

            Row {
                id: row
                anchors.centerIn: parent
                spacing: 12

                Choice {
                    options: [["screen", "screen", qsTr("Everything")], ["window", "window", qsTr("A window")], ["part", "part", qsTr("A part")]]
                    chosen: Shots.what
                    onUse: key => {
                        Shots.what = key;
                        Shots.window = null;
                        root.pointed = null;
                    }
                }
                Choice {
                    options: [["photo", "photo", qsTr("Picture")], ["video", "video", qsTr("Video")]]
                    chosen: Shots.video ? "video" : "photo"
                    onUse: key => Shots.video = key === "video"
                }
                Rectangle {
                    id: camera

                    visible: Shots.video
                    width: lens.width + 30
                    height: 44
                    radius: 15
                    color: Shots.camera ? Look.chosen : over.hovered ? Look.lit : Look.field

                    Accessible.role: Accessible.CheckBox
                    Accessible.name: who.text
                    Accessible.checked: Shots.camera
                    Accessible.onPressAction: Shots.camera = !Shots.camera

                    Row {
                        id: lens
                        anchors.centerIn: parent
                        spacing: 10
                        Glyph { anchors.verticalCenter: parent.verticalCenter; size: 18; name: "you"; color: who.color }
                        Text {
                            id: who
                            anchors.verticalCenter: parent.verticalCenter
                            text: qsTr("Camera")
                            color: Shots.camera ? Look.chosenInk : Look.ink
                            font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                        }
                    }
                    HoverHandler { id: over }
                    Tap { onTapped: Shots.camera = !Shots.camera }
                }
                // Moves with your voice, so you know that it hears you.
                Rectangle {
                    id: microphone

                    readonly property bool on: Shots.microphone && Shots.canHear
                    visible: Shots.video
                    width: heard.width + 28
                    height: 44
                    radius: 15
                    color: hover.hovered && Shots.canHear ? Look.lit : Look.field
                    opacity: Shots.canHear ? 1 : 0.5

                    Accessible.role: Accessible.CheckBox
                    Accessible.name: qsTr("Microphone")
                    Accessible.checked: microphone.on
                    Accessible.onPressAction: Shots.microphone = !Shots.microphone

                    Row {
                        id: heard
                        anchors.centerIn: parent
                        spacing: 10
                        Glyph { anchors.verticalCenter: parent.verticalCenter; size: 18; name: "mic"; color: name_.color }
                        Text {
                            id: name_
                            visible: !Shots.canHear
                            anchors.verticalCenter: parent.verticalCenter
                            text: qsTr("No microphone")
                            color: microphone.on ? Look.ink : Look.quiet
                            font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                        }
                        Row {
                            visible: Shots.canHear
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 3
                            Repeater {
                                model: 14
                                Rectangle {
                                    required property int index
                                    width: 3
                                    height: 14
                                    radius: 1.5
                                    color: microphone.on && Math.sqrt(level.peak) * 14 > index ? Look.chosen : Qt.alpha(Look.ink, 0.22)
                                }
                            }
                        }
                    }
                    PwNodePeakMonitor { id: level; node: Shots.ear; enabled: microphone.visible && microphone.on && root.open }
                    HoverHandler { id: hover }
                    Tap { enabled: Shots.canHear; onTapped: Shots.microphone = !Shots.microphone }
                }
                PushButton {
                    width: 104
                    height: 44
                    main: true
                    ready: root.ready
                    label: Shots.video ? qsTr("Record") : qsTr("Take it")
                    onUse: root.go()
                }
            }
        }
    }
}
