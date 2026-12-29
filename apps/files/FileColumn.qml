// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FileColumn: one folder among the columns
// =============================================================================
import QtQuick

import Quickshell

import "../../miracle"
import ".."
import "plan.js" as Plan

Item {
    id: root

    required property var view
    required property var strip
    required property int modelData         // which one it is, from the left

    readonly property string folder: root.view.line[root.modelData] || ""
    readonly property var listing: root.view.listings[root.folder] || root.view.nothing
    // The one that somebody works in. In those before it only the way goes on.
    readonly property bool own: root.folder === root.view.folder
    readonly property string next: root.own ? "" : root.view.line[root.modelData + 1] || ""

    readonly property int wide: root.strip.wideOf(root.folder, root.listing.look.wide || 0)
    width: root.wide + 1

    // The files of the folder before stay until the new ones have been read, unless that
    // takes so long that somebody would take them for the new ones.
    property var files: []
    property string shows: ""
    readonly property var read: root.listing.ready || root.listing.files.length > 0 ? root.listing.files : null
    onReadChanged: root.take()
    onFolderChanged: root.take()
    Component.onCompleted: root.take()
    function take(): void {
        if (!root.read)
            return;
        const other = root.shows !== root.folder;
        root.shows = root.folder;
        root.files = root.read;
        if (other)
            Qt.callLater(root.begin);
    }
    Timer { interval: 250; running: root.read === null; onTriggered: { root.shows = ""; root.files = []; } }
    // From its top, but the way that leads on has to be seen.
    function begin(): void {
        list.contentY = Plan.ends(list)[0];
        const at = root.files.findIndex(file => file.path === root.next || root.own && root.view.isChosen[file.path]);
        if (at >= 0)
            root.reveal(at);
    }

    function page(): int { return Math.max(1, Math.floor(list.height / root.high)); }
    function reveal(at: int): void { Plan.bring(list, at, 1, ListView.Contain); }
    function gone(): real { return list.contentY - list.originY; }
    function goTo(far: real): void { list.contentY = list.originY + far; }

    readonly property int high: 38

    Framing {
        anchors { fill: parent; rightMargin: 1 }
        view: root.view
        folder: root.folder
        list: list
        touched: (x1, y1, x2, y2) => Plan.rowsIn(y1 - list.originY, y2 - list.originY, root.high, list.count)
    }
    ListView {
        id: list
        anchors { fill: parent; leftMargin: 8; rightMargin: 9 }
        clip: true
        spacing: 2
        topMargin: 10
        bottomMargin: 10
        cacheBuffer: 400
        boundsBehavior: Flickable.StopAtBounds
        acceptedButtons: Qt.NoButton
        keyNavigationEnabled: false
        currentIndex: -1                        // a "current" file would take the keys from a name
        model: ScriptModel { values: root.files; objectProp: "path" }
        delegate: ColumnRow {
            required property var modelData
            width: list.width
            height: root.high - list.spacing
            view: root.view
            strip: root.strip
            file: modelData
            own: root.own
            passed: modelData.path === root.next
        }
    }
    Text {
        visible: root.files.length === 0 && (root.listing.ready || root.listing.wrong !== "")
        anchors { left: parent.left; right: parent.right; margins: 16; verticalCenter: parent.verticalCenter }
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        text: Words.nothingIn(root.listing.wrong, root.view.bin)
        color: Look.quiet
        font { family: Look.words; pixelSize: Look.text }
    }
    AppScroll { list: list; anchors.right: root.right }
    Drift { view: root.view; list: list }

    Landing { id: landing; view: root.view; wide: true; folder: root.listing.wrong === "" ? root.folder : "" }
    Rectangle {
        visible: landing.over
        anchors { fill: parent; margins: 4; rightMargin: 5 }
        radius: 12
        color: "transparent"
        border { width: 2; color: Look.accent }
    }

    // --- the line at its end ------------------------------------------------------------------
    // Pulled, it makes this column wider. A double click makes it just as wide as the longest
    // name in it. With Alt that goes for all of them.
    Rectangle { x: root.wide; width: 1; height: parent.height; color: Look.line }
    MouseArea {
        property real from: 0
        x: root.wide - 3
        width: 8
        height: parent.height
        cursorShape: Qt.SplitHCursor
        preventStealing: true
        onPressed: event => from = event.x
        onPositionChanged: event => {
            const to = mapToItem(root, event.x - from + 3, 0).x;
            if (pressed && (root.strip.pulled !== "" || Math.abs(to - root.wide) > 2))
                root.strip.pull(root.folder, to, !!(event.modifiers & Qt.AltModifier));
        }
        onReleased: root.strip.letGo()
        onCanceled: root.strip.letGo()
        onDoubleClicked: event => event.modifiers & Qt.AltModifier ? root.strip.fitAll() : root.fit()
    }
    FontMetrics { id: letters; font { family: Look.words; pixelSize: Look.text; weight: Font.Medium } }
    // Only the names with the most letters are measured. There can be thousands.
    function fit(): void {
        const names = root.files.map(file => ({ name: Plan.shortName(file), end: file.folder ? 28 : 12 })).sort((a, b) => b.name.length - a.name.length).slice(0, 60);
        root.strip.widen(root.folder, Math.ceil(Math.max(60, ...names.map(one => letters.advanceWidth(one.name) + one.end))) + 17 + 48);
    }
}
