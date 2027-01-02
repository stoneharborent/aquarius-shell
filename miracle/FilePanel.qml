// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FilePanel: opening and saving a file, beside your work
// =============================================================================
// It stands at the right and the windows make room: the engine gives the strip
// back as soon as it closes (session/gnome, beside.js, for those that float).
// Everything beside it stays usable, and files can be dragged straight into it.
//
// Return says yes, Escape goes back or leaves. The arrow keys walk through the
// files and the space bar chooses one.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Wayland

PanelWindow {
    id: root

    readonly property bool browsing: !FileAsk.saving || FileAsk.away
    readonly property int wide: Math.min(480, Math.max(372, Math.round(root.screen.width * 0.36)))
    readonly property int most: root.height - 2 * Look.gap
    readonly property int across: root.wide - 2 * 24
    // Room at the left for the shadow, or it would end in a hard line there. Only the
    // panel itself takes clicks, so whatever lies below this room stays usable.
    readonly property int faint: 110

    anchors {
        top: true
        bottom: true
        right: true
    }
    implicitWidth: root.faint + root.wide + Look.gap
    color: "transparent"
    mask: Region { item: FileAsk.open ? pane : null }

    exclusiveZone: FileAsk.open ? root.wide + Look.gap : 0
    WlrLayershell.namespace: "miracle-files"
    // A window that has the whole screen lies over the bar and all that is on a level with it.
    readonly property bool covered: ToplevelManager.toplevels.values.some(window => window.fullscreen && !window.minimized && Projects.windowOn(window, root.screen))
    readonly property string way: Quickshell.env("PANEL_WAY") || "new"
    WlrLayershell.layer: root.way === "over" || root.way === "new" && root.covered ? WlrLayer.Overlay : WlrLayer.Top
    onCoveredChanged: console.log("PANEL covered", root.covered, root.way, JSON.stringify(ToplevelManager.toplevels.values.map(w => [w.appId, w.title, w.fullscreen, w.minimized, w.maximized, w.screens.length])))
    onHeightChanged: console.log("PANEL height", root.height, root.width, root.covered)
    // It gets the keys when it opens, and once it has had them for a moment they go where
    // you click. Not after a fixed time: a slow start could take longer than that.
    property bool fresh: true
    WlrLayershell.keyboardFocus: !FileAsk.open ? WlrKeyboardFocus.None : root.fresh ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.OnDemand
    Timer { interval: 700; running: root.fresh && FileAsk.open && !Ask.open && field.Window.active; onTriggered: root.fresh = false }
    BackgroundEffect.blurRegion: Region { item: FileAsk.open ? pane : null; radius: Look.sheetRadius }

    function hands(): void {
        if (root.browsing)
            grid.forceActiveFocus();
        else
            field.forceActiveFocus();
    }
    onBrowsingChanged: Qt.callLater(root.hands)
    Component.onCompleted: root.begin()
    function begin(): void {
        Qt.callLater(root.hands);
        Qt.callLater(field.all);
    }
    // While it asks "Replace it?" the keys stay in this window and are passed on. The
    // engine wouldn't give them back: a window only gets them as it opens, or by a click.
    Connections {
        target: Ask
        function onOpenChanged(): void {
            if (!FileAsk.open)
                return;
            if (Ask.open)
                answers.forceActiveFocus();
            else
                root.begin();
        }
    }
    Item {
        id: answers
        Keys.onPressed: event => {
            event.accepted = true;
            if (event.isAutoRepeat)
                return;
            if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter)
                Ask.answer(true);
            else if (event.key === Qt.Key_Escape)
                Ask.answer(false);
        }
    }
    Connections {
        target: FileAsk
        // The next app that was waiting for its turn.
        function onAskChanged(): void { root.fresh = true; root.begin(); }
        function onFilesChanged(): void { grid.currentIndex = -1; Qt.callLater(root.see); }
        function onMoreChanged(): void { make.shown = false; }
        function onFolderChanged(): void { make.shown = false; }
    }

    // A picture and a length, for what can be seen and a bit more.
    function see(): void {
        const first = Math.max(0, Math.floor(grid.contentY / grid.cellHeight) * 3);
        const wanted = FileAsk.files.slice(first, first + 24).filter(file => !file.folder && !(file.path in FileAsk.facts)).map(file => file.path);
        if (wanted.length > 0)
            FileAsk.tell({ about: wanted });
    }
    Timer { id: calm; interval: 120; onTriggered: root.see() }

    function leave(): void {
        if (make.shown)
            make.shown = false;
        else if (FileAsk.away)
            FileAsk.away = false;
        else
            FileAsk.cancel();
    }

    Shadow { under: pane; opacity: pane.opacity }

    FocusScope {
        id: pane

        // Glides in from the edge of the screen, and out again.
        property real arrived: 0
        Component.onCompleted: arrived = Qt.binding(() => FileAsk.open ? 1 : 0)
        Behavior on arrived { NumberAnimation { duration: Look.glide; easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve } } }
        x: root.faint + Math.round((1 - pane.arrived) * 60)
        y: Look.gap
        width: root.wide
        height: Math.min(root.most, root.browsing ? Math.max(540, Math.min(root.most, 700)) : save.y + save.height)
        opacity: Math.min(1, pane.arrived * 1.6)
        Behavior on height { NumberAnimation { duration: Look.fade * 1.5; easing.type: Easing.OutCubic } }

        // Not when it is still held down from the question.
        Keys.onEscapePressed: event => { if (!event.isAutoRepeat) root.leave(); }
        Keys.onReturnPressed: root.go()
        Keys.onEnterPressed: root.go()

        Accessible.role: Accessible.Dialog
        Accessible.name: title.text

        MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons; onPressed: root.hands() }
        Rectangle {
            anchors.fill: parent
            z: -1
            radius: Look.sheetRadius
            color: Look.sheet
            border { width: 1; color: Look.sheetEdge }
        }

        Text {
            id: title
            x: 24
            y: 20
            width: root.across - (which.visible ? which.width + 14 : 0)
            elide: Text.ElideRight
            textFormat: Text.PlainText
            text: FileAsk.ask.title || (FileAsk.saving ? qsTr("Save it") : FileAsk.wantsFolder ? qsTr("Choose a folder") : qsTr("Open a file"))
            color: Look.ink
            font { family: Look.words; pixelSize: 18; weight: Font.DemiBold }
        }
        // Only when the app can use more than one kind.
        Text {
            id: which
            visible: FileAsk.ask.kind === "open" && FileAsk.ask.filters.length > 1
            anchors { right: parent.right; rightMargin: 24; baseline: title.baseline }
            width: Math.min(implicitWidth, 150)
            elide: Text.ElideRight
            textFormat: Text.PlainText
            text: FileAsk.ask.filters[FileAsk.filter] || ""
            color: Look.accent
            font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
            Accessible.role: Accessible.Button
            Accessible.name: qsTr("Show %1").arg(text)
            Accessible.onPressAction: FileAsk.other()
            MouseArea { anchors.fill: parent; anchors.margins: -8; cursorShape: Qt.PointingHandCursor; onClicked: FileAsk.other() }
        }

        // --- looking through folders -----------------------------------------------------
        Item {
            id: browse
            visible: root.browsing
            x: 24
            y: 56
            width: root.across
            height: buttons.y - y - 12 - (options.visible ? options.height + 8 : 0)

            Rectangle {
                id: tabs
                width: parent.width
                height: 40
                radius: 13
                color: Look.field
                readonly property int each: (width - 6) / (FileAsk.likely.length + 1)
                Repeater {
                    model: FileAsk.likely.concat([{ name: qsTr("More"), folder: "" }])
                    Rectangle {
                        id: tab
                        required property var modelData
                        required property int index
                        readonly property bool last: tab.modelData.folder === ""
                        readonly property bool on: tab.last ? FileAsk.more || FileAsk.at < 0 : !FileAsk.more && FileAsk.at === tab.index
                        x: 3 + tab.index * tabs.each
                        y: 3
                        width: tabs.each
                        height: 34
                        radius: 10
                        color: tab.on ? Look.chosen : over.hovered ? Look.lit : "transparent"
                        Accessible.role: Accessible.PageTab
                        Accessible.name: label.text
                        Accessible.selected: tab.on
                        Accessible.onPressAction: tab.go()
                        function go(): void {
                            if (tab.last)
                                FileAsk.more = true;
                            else
                                FileAsk.look(tab.modelData.folder);
                            root.hands();
                        }
                        Text {
                            id: label
                            anchors.centerIn: parent
                            width: Math.min(implicitWidth, parent.width - 12)
                            elide: Text.ElideRight
                            textFormat: Text.PlainText
                            text: tab.modelData.name || qsTr("Your own folder")
                            color: tab.on ? Look.chosenInk : Look.ink
                            font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                        }
                        HoverHandler { id: over }
                        Tap { onTapped: tab.go() }
                    }
                }
            }

            // Where you are, once you have left the three.
            Item {
                id: trail
                visible: !FileAsk.more && FileAsk.inside
                y: 48
                width: parent.width
                height: visible ? 34 : 0
                Accessible.role: Accessible.Button
                Accessible.name: qsTr("Back from %1").arg(FileAsk.folderName)
                Accessible.onPressAction: FileAsk.back()
                Glyph { anchors.verticalCenter: parent.verticalCenter; size: 17; name: "back"; color: Look.ink }
                Text {
                    x: 26
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - 26 - (create.visible ? create.width + 12 : 0)
                    elide: Text.ElideMiddle
                    textFormat: Text.PlainText
                    text: FileAsk.folderName || qsTr("Your own folder")
                    color: Look.ink
                    font { family: Look.words; pixelSize: 15; weight: Font.DemiBold }
                }
                Tap { onTapped: { FileAsk.back(); root.hands(); } }
            }
            Text {
                id: create
                visible: (FileAsk.saving || FileAsk.wantsFolder) && !FileAsk.more && !make.shown
                anchors.right: parent.right
                y: trail.y + (trail.visible ? 8 : 8)
                text: qsTr("New folder")
                color: Look.accent
                font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
                Accessible.role: Accessible.Button
                Accessible.name: text
                Accessible.onPressAction: make.shown = true
                MouseArea { anchors.fill: parent; anchors.margins: -8; cursorShape: Qt.PointingHandCursor; onClicked: make.shown = true }
            }
            AskField {
                id: make
                property bool shown: false
                visible: shown
                onShownChanged: {
                    clear();
                    if (shown)
                        forceActiveFocus();
                    else
                        root.hands();
                }
                y: 52 + trail.height
                width: parent.width
                hint: qsTr("What is the new folder called?")
                onAccepted: if (text.trim() !== "") FileAsk.tell({ make: text, in: FileAsk.folder })
            }

            GridView {
                id: grid
                visible: !FileAsk.more
                readonly property int start: make.visible ? make.y + make.height + 12 : trail.visible ? trail.y + trail.height + 6 : create.visible ? 82 : 54
                x: -7
                y: grid.start
                width: parent.width + 14
                height: parent.height - y
                clip: true
                focus: true
                topMargin: 4
                acceptedButtons: Qt.NoButton            // pulling is for taking a file along
                boundsBehavior: Flickable.StopAtBounds
                cellWidth: Math.floor(width / 3)
                cellHeight: Math.round((cellWidth - 14) * 88 / 137) + 38
                model: FileAsk.files
                currentIndex: -1
                highlightMoveDuration: 0
                keyNavigationEnabled: true
                onContentYChanged: calm.restart()
                Keys.onSpacePressed: if (grid.currentIndex >= 0) FileAsk.pick(FileAsk.files[grid.currentIndex])
                Keys.onPressed: event => {
                    if (event.key === Qt.Key_Backspace && (FileAsk.inside || event.modifiers & Qt.AltModifier)) {
                        FileAsk.back();
                        event.accepted = true;
                    }
                }
                delegate: Item {
                    id: cell
                    required property var modelData
                    required property int index
                    width: grid.cellWidth
                    height: grid.cellHeight
                    FileTile {
                        x: 7
                        width: parent.width - 14
                        high: grid.cellHeight - 38
                        file: cell.modelData
                        on: FileAsk.chosen.includes(cell.modelData.path)
                        here: grid.activeFocus && grid.currentIndex === cell.index
                        onUse: { FileAsk.pick(cell.modelData); root.hands(); }
                        onSure: { FileAsk.chosen = [cell.modelData.path]; FileAsk.answer(); }
                        onDraggedChanged: if (dragged) root.carry(cell.modelData)
                    }
                }
            }
            Text {
                visible: !FileAsk.more && FileAsk.listed && FileAsk.files.length === 0
                x: 20
                width: parent.width - 40
                y: grid.y + (grid.height - height) / 2
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
                text: FileAsk.slow ? qsTr("No answer yet. A drive may be waking up.") : FileAsk.wrong !== "" ? qsTr("This folder can't be opened")
                    : FileAsk.ask.kind !== "open" ? qsTr("There are no folders in here") : qsTr("Nothing in here that fits")
                color: Look.quiet
                font { family: Look.words; pixelSize: 15 }
            }

            // Every other place: your own folders, camera cards and drives.
            Flickable {
                visible: FileAsk.more
                y: 52
                width: parent.width
                height: parent.height - y
                clip: true
                contentHeight: places.height
                boundsBehavior: Flickable.StopAtBounds
                Column {
                    id: places
                    width: parent.width
                    Repeater {
                        model: FileAsk.ask.all
                        RadioRow {
                            required property var modelData
                            width: places.width
                            glyph: modelData.glyph
                            label: modelData.name || qsTr("Your own folder")
                            tail: "right"
                            onUse: { FileAsk.look(modelData.folder); root.hands(); }
                        }
                    }
                }
            }
        }

        // What the app wants to know besides.
        Column {
            id: options
            visible: root.browsing && !FileAsk.away && FileAsk.choices.length > 0
            x: 24
            y: buttons.y - height - 8
            width: root.across
            Repeater { model: options.visible ? FileAsk.choices : []; delegate: choice }
        }
        Component {
            id: choice
            Item {
                id: one
                required property var modelData
                readonly property bool yesNo: one.modelData.values.length === 0
                width: root.across
                height: 34
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - 150
                    elide: Text.ElideRight
                    textFormat: Text.PlainText
                    text: one.modelData.label
                    color: Look.ink
                    font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
                }
                Switch {
                    visible: one.yesNo
                    anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                    label: one.modelData.label
                    on: one.modelData.value === "true"
                    onUse: FileAsk.next(one.modelData)
                }
                Text {
                    visible: !one.yesNo
                    anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                    width: Math.min(implicitWidth, 140)
                    elide: Text.ElideRight
                    textFormat: Text.PlainText
                    text: (one.modelData.values.find(value => value[0] === one.modelData.value) || ["", ""])[1]
                    color: Look.accent
                    font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                    MouseArea { anchors.fill: parent; anchors.margins: -8; cursorShape: Qt.PointingHandCursor; onClicked: FileAsk.next(one.modelData) }
                }
            }
        }

        // --- the two answers -------------------------------------------------------------
        Item {
            id: buttons
            visible: root.browsing
            x: 24
            y: parent.height - 58
            width: root.across
            height: 40
            Text {
                visible: FileAsk.ask.kind === "open" && !FileAsk.more
                anchors.verticalCenter: parent.verticalCenter
                width: no.x - 12
                elide: Text.ElideRight
                text: FileAsk.unseen > 0 ? qsTr("%1 more are not shown").arg(FileAsk.unseen) : qsTr("Drag them in, or")
                color: Look.quiet
                font { family: Look.words; pixelSize: Look.text }
            }
            PushButton {
                id: no
                x: yes.x - width - 10
                width: Math.max(96, implicitWidth)
                height: 40
                label: FileAsk.away ? qsTr("Back") : qsTr("Close")
                onUse: root.leave()
            }
            PushButton {
                id: yes
                x: parent.width - width
                width: Math.max(128, implicitWidth)
                height: 40
                main: true
                ready: FileAsk.away || FileAsk.wantsFolder ? !FileAsk.more : FileAsk.ready
                label: {
                    if (FileAsk.away)
                        return qsTr("Save here");
                    const word = FileAsk.ask.accept || (FileAsk.wantsFolder ? qsTr("Choose") : qsTr("Open")), many = FileAsk.chosen.length;
                    return many < 2 ? word : FileAsk.pictures.every(file => file.kind === "video") ? qsTr("%1 %2 clips").arg(word).arg(many) : qsTr("%1 %2 files").arg(word).arg(many);
                }
                onUse: root.go()
            }
        }

        // --- saving -----------------------------------------------------------------------
        Item {
            id: save
            visible: !root.browsing
            x: 24
            y: 58
            width: root.across
            height: ends.y + ends.height + 20

            AskField {
                id: field
                glyph: ({ video: "video", image: "photo", audio: "sound" })[FileAsk.ask.of] || "page"
                tail: FileAsk.end.toUpperCase()
                width: parent.width
                height: 46
                hint: qsTr("What is it called?")
                text: FileAsk.name
                onTextChanged: FileAsk.name = text
                onAccepted: root.go()
                onUseTail: FileAsk.other()
            }
            Text {
                x: 2
                y: 60
                text: FileAsk.wrong !== "" ? FileAsk.wrong : FileAsk.slow ? qsTr("No answer yet. A drive may be waking up.") : qsTr("Where")
                color: FileAsk.wrong !== "" ? Look.warning : Look.quiet
                font { family: Look.words; pixelSize: Look.small; weight: Font.Medium }
            }
            Row {
                id: where
                y: 86
                spacing: 10
                Repeater {
                    model: FileAsk.likely
                    Rectangle {
                        id: spot
                        required property var modelData
                        required property int index
                        readonly property bool on: FileAsk.folder === spot.modelData.folder
                        width: (save.width - 10 * (FileAsk.likely.length - 1)) / FileAsk.likely.length
                        height: 44
                        radius: 13
                        color: spot.on ? Look.chosen : near.hovered ? Look.lit : Look.pill
                        Accessible.role: Accessible.RadioButton
                        Accessible.name: words.text
                        Accessible.checked: spot.on
                        Accessible.onPressAction: FileAsk.look(spot.modelData.folder)
                        Row {
                            anchors.centerIn: parent
                            spacing: 8
                            Glyph { anchors.verticalCenter: parent.verticalCenter; size: 17; name: spot.modelData.glyph; color: words.color }
                            Text {
                                id: words
                                anchors.verticalCenter: parent.verticalCenter
                                width: Math.min(implicitWidth, spot.width - 46)
                                elide: Text.ElideRight
                                textFormat: Text.PlainText
                                text: spot.modelData.name || qsTr("Your own folder")
                                color: spot.on ? Look.chosenInk : Look.ink
                                font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                            }
                        }
                        HoverHandler { id: near }
                        Tap { onTapped: { FileAsk.look(spot.modelData.folder); root.hands(); } }
                    }
                }
            }
            RadioRow {
                id: another
                x: -8
                y: 138
                width: parent.width + 16
                glyph: "folder"
                label: qsTr("Another place")
                tail: "right"
                onUse: {
                    FileAsk.away = true;
                    FileAsk.more = true;
                }
            }
            Column {
                id: extra
                y: 188
                Repeater { model: save.visible ? FileAsk.choices : []; delegate: choice }
            }
            Row {
                id: ends
                y: extra.y + extra.height + (extra.height > 0 ? 10 : 4)
                spacing: 10
                PushButton { width: (save.width - 10) / 2; height: 42; label: qsTr("Cancel"); onUse: FileAsk.cancel() }
                PushButton { width: (save.width - 10) / 2; height: 42; main: true; ready: FileAsk.ready; label: FileAsk.ask.accept || qsTr("Save"); onUse: root.go() }
            }
        }
    }

    function go(): void {
        if (make.shown)
            return;
        // With the arrow keys on a folder, Return goes in.
        const file = root.browsing && !FileAsk.more && grid.activeFocus ? FileAsk.files[grid.currentIndex] : undefined;
        if (file && file.folder)
            FileAsk.look(file.path);
        else if (FileAsk.away && !FileAsk.more)
            root.settle();
        else if (!FileAsk.away) {
            if (file && FileAsk.chosen.length === 0)
                FileAsk.chosen = [file.path];
            FileAsk.answer();
        }
    }
    // The place that was found takes the last of the three.
    function settle(): void {
        if (!FileAsk.likely.some(one => one.folder === FileAsk.folder))
            FileAsk.likely = FileAsk.likely.slice(0, 2).concat([{ name: FileAsk.folderName, folder: FileAsk.folder, glyph: "folder" }]);
        FileAsk.at = FileAsk.likely.findIndex(one => one.folder === FileAsk.folder);
        FileAsk.away = false;
    }

    // --- taking files along with the mouse -------------------------------------------------
    // Everything that is chosen, or only this one if it isn't.
    property var carried: []
    function carry(file: var): void {
        root.carried = FileAsk.chosen.includes(file.path) ? FileAsk.files.filter(one => FileAsk.chosen.includes(one.path)) : [file];
        stack.grabToImage(result => {
            load.Drag.imageSource = result.url;
            load.Drag.active = true;
        }, Qt.size(stack.width * root.devicePixelRatio, stack.height * root.devicePixelRatio));
    }
    Item {
        id: load
        Drag.dragType: Drag.Automatic
        Drag.supportedActions: Qt.CopyAction
        Drag.hotSpot: Qt.point(70, 44)
        Drag.mimeData: ({ "text/uri-list": root.carried.map(file => "file://" + file.path.split("/").map(encodeURIComponent).join("/")).join("\r\n") + "\r\n" })
        // It arrived somewhere, so nobody has to press a button any more. Many
        // apps listen to nothing while they wait for a file, so nobody took it
        // there. Letting go on such an app is the answer it waits for.
        Drag.onDragFinished: action => {
            Drag.active = false;
            if (action !== Qt.IgnoreAction)
                FileAsk.cancel();
            else
                FileAsk.drop(root.carried);
        }
    }
    // What hangs from the pointer: the first two next to each other, and how many.
    Item {
        id: stack
        y: root.height + 200                    // never seen itself
        width: 160
        height: 82
        Rounded {
            y: 12
            width: 148
            height: 68
            radius: 10
            Rectangle { anchors.fill: parent; color: Look.asking }
            Row {
                Repeater {
                    model: root.carried.slice(0, 2)
                    Item {
                        id: half
                        required property var modelData
                        width: 148 / Math.min(2, root.carried.length)
                        height: 68
                        clip: true
                        Glyph { anchors.centerIn: parent; size: 26; name: ({ video: "video", image: "photo", audio: "sound" })[half.modelData.kind] || "page"; color: Look.quiet }
                        Image {
                            anchors.fill: parent
                            fillMode: Image.PreserveAspectCrop
                            source: FileAsk.pictureOf(half.modelData.path)
                        }
                    }
                }
            }
        }
        Rectangle { y: 12; width: 148; height: 68; radius: 10; color: "transparent"; border { width: 2; color: Look.accent } }
        Rectangle {
            visible: root.carried.length > 1
            x: 134
            width: 26
            height: 26
            radius: 13
            color: Look.chosen
            Text { anchors.centerIn: parent; text: root.carried.length; color: Look.chosenInk; font { family: Look.numbers; pixelSize: 14; weight: Font.Medium } }
        }
    }
}
