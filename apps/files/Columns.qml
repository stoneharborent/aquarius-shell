// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Columns: the folders on the way beside each other, as on a Mac
// =============================================================================
// A folder that is chosen opens in the next column, and what is in a file stands in
// the last one. When there isn't room for all of them, the first ones go out at the
// left, and two fingers bring them back.
// =============================================================================
import QtQuick

import Quickshell

import "../../miracle"
import ".."
import "plan.js" as Plan

Item {
    id: root

    required property var view

    readonly property int across: 1
    // The one that the keys belong to.
    function own(): var { return each.itemAt(root.view.line.indexOf(root.view.folder)); }
    function page(): int { return root.own()?.page() ?? 1; }
    function reveal(at: int): void { root.own()?.reveal(at); }
    function gone(): real { return root.own()?.gone() ?? 0; }
    function goTo(far: real): void { root.own()?.goTo(far); }
    readonly property var told: look.item?.rows ?? []

    // --- how wide they are --------------------------------------------------------------------
    readonly property int least: 130
    readonly property int most: 600
    property string pulled: ""              // the folder whose column is pulled wider right now, "*" for all
    property int pulledTo: 0
    function wideOf(folder: string, own: int): int { return root.pulled === "*" || root.pulled === folder ? root.pulledTo : own || Memory.wide; }
    function within(to: real): int { return Math.round(Math.max(root.least, Math.min(root.most, to))); }
    function pull(folder: string, to: real, all: bool): void {
        root.pulled = all ? "*" : folder;
        root.pulledTo = root.within(to);
    }
    function letGo(): void {
        if (root.pulled === "*")
            Memory.widen(root.pulledTo);
        else if (root.pulled !== "")
            root.widen(root.pulled, root.pulledTo);
        root.pulled = "";
    }
    function widen(folder: string, to: real): void { Memory.setView(folder, { wide: root.within(to) }); }
    function fitAll(): void {
        for (let at = 0; at < each.count; at++)
            each.itemAt(at).fit();
    }

    // --- a name that has no room ----------------------------------------------------------------
    // After a moment all of it stands over the row, beginning at the same place.
    property var cut: null                  // the row, a ColumnRow
    function spell(row: var): void {
        if (row && row.cut)
            root.cut = row;
        else if (!row || row === root.cut)
            root.cut = null;
    }

    // --- what can be seen of them ---------------------------------------------------------------
    // At the end stands what is chosen, and for the Trash also how to empty it.
    readonly property bool looks: Memory.details && root.width >= 2 * root.least && root.view.into === "" && !root.view.framing && (root.view.picked.length > 0 || root.view.bin && Worker.places.bin > 0)
    onLooksChanged: Qt.callLater(root.follow)
    onWidthChanged: Qt.callLater(root.follow)
    Connections {
        target: root.view
        function onLineChanged(): void { Qt.callLater(root.follow); }
        function onFolderChanged(): void { Qt.callLater(root.follow); }
        // Nothing may move under the mouse while it pulls a frame, also when that closes a column.
        function onFramingChanged(): void {
            flick.held = root.view.framing ? flick.contentX + flick.width : 0;
            Qt.callLater(root.follow);
        }
    }
    // The last one, and the one that somebody works in if there is room for both.
    function follow(): void {
        row.forceLayout();
        const own = root.own();
        if (!own || root.pulled !== "" || root.view.framing)
            return;
        slide.to = Plan.slid(flick.contentX, flick.width, flick.contentWidth, own.x, flick.contentWidth);
        if (slide.to !== flick.contentX)
            slide.restart();
    }
    NumberAnimation { id: slide; target: flick; property: "contentX"; duration: Look.fade; easing.type: Easing.OutCubic }

    Flickable {
        id: flick
        anchors.fill: parent
        property real held: 0
        contentWidth: Math.max(flick.held, row.width + (look.active ? look.width : 0))
        contentHeight: height
        flickableDirection: Flickable.HorizontalFlick
        boundsBehavior: Flickable.StopAtBounds
        acceptedButtons: Qt.NoButton
        clip: true
        onMovementStarted: slide.stop()

        // What is behind the last one belongs to it.
        MouseArea {
            id: rest
            x: row.width
            width: Math.max(0, flick.width - x)
            height: flick.height
            acceptedButtons: look.active ? Qt.NoButton : Qt.LeftButton | Qt.RightButton
            onPressed: event => {
                root.view.takeKeys();
                root.view.dive();
                if (event.button === Qt.RightButton)
                    root.view.window.frame.pop(root.view.folderMenu(), event.x, event.y, rest);
            }
            Landing { view: root.view; wide: true; folder: root.view.writes || root.view.bin ? root.view.where : "" }
        }

        // A column stays the same one while it shows another folder: so nothing blinks when
        // somebody walks past a row of folders.
        Row {
            id: row
            height: flick.height
            Repeater {
                id: each
                model: ScriptModel { values: root.view.line.map((_, at) => at) }
                FileColumn {
                    view: root.view
                    strip: root
                    height: row.height
                    z: -modelData               // the line at its end can be taken from both sides
                }
            }
        }
        Loader {
            id: look
            active: root.looks
            x: row.width
            width: Math.max(Memory.wide, flick.width - row.width)
            height: flick.height
            sourceComponent: Item {
                readonly property alias rows: facts.rows
                Details {
                    id: facts
                    x: Math.round((parent.width - width) / 2)
                    width: Math.min(420, parent.width - 32)
                    height: parent.height
                    view: root.view
                    whole: true
                }
            }
        }
    }
    AppScroll { list: flick; across: true }
    Drift { view: root.view; list: flick; across: true }

    Rectangle {
        id: full
        property point at
        visible: root.cut !== null && !waits.running
        x: Math.max(6, Math.min(root.width - width - 6, full.at.x - 10))
        y: full.at.y
        width: Math.min(root.width - 12, all.implicitWidth + 20)
        height: 30
        radius: 9
        color: Look.asking
        border { width: 1; color: Look.sheetEdge }
        Text {
            id: all
            anchors { fill: parent; leftMargin: 10; rightMargin: 10 }
            verticalAlignment: Text.AlignVCenter
            elide: Text.ElideMiddle
            textFormat: Text.PlainText
            color: Look.ink
            font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
        }
        Timer {
            id: waits
            interval: 600
            onTriggered: if (root.cut) {
                all.text = root.cut.word.text;
                full.at = root.mapFromItem(root.cut.word, 0, (root.cut.word.height - full.height) / 2);
            }
        }
    }
    onCutChanged: waits.restart()
}
