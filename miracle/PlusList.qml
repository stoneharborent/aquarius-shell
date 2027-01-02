// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// PlusList: the small list behind the plus, with every other app
// =============================================================================
// The four apps used lately on top, then all the others by name. Typing narrows
// it down, Return opens the first one, and the arrow keys walk through it.
//
// Dragging an app into the bar keeps it in the project. A line in the bar shows
// where it will land.
// =============================================================================
import QtQuick

import "../components/search/fuzzy.js" as Fuzzy
import "notch.js" as Notch

Sheet {
    id: root

    // Where the project's first icon stands in the bar.
    property real firstTile: 0
    property var skip: ({ at: 0, by: 0 })
    readonly property int apart: Look.tile + Look.tileGap

    readonly property int columns: 4
    readonly property int cell: 99
    readonly property int row: 94

    // Worked out once, as the list opens. An app that is installed meanwhile is
    // there the next time.
    property var every: []
    readonly property var others: root.every.filter(app => !ProjectApps.isOwn(app.key))
    readonly property var lately: Desk.used.map(key => root.others.find(app => app.key === key))
        .filter(app => app).slice(0, root.columns)
    readonly property string typed: typing.text.trim()

    // What is on the screen, in reading order.
    readonly property var upper: root.typed === "" ? root.lately : []
    readonly property var rest: root.typed === ""
        ? root.others.filter(app => !root.lately.includes(app))
        : root.every
            .map(app => ({ app: app, score: root.fit(app.entry) }))
            .filter(found => found.score >= 0)
            .sort((a, b) => b.score - a.score || a.app.name.localeCompare(b.app.name))
            .map(found => found.app)
    readonly property var all: root.upper.concat(root.rest)
    property int at: -1

    function fit(entry: var): int {
        return Fuzzy.bestScore([
            { text: entry.name, weight: 1 },
            { text: entry.genericName || "", weight: 0.7 },
            { text: entry.id, weight: 0.6 }
        ].concat((entry.keywords || []).map(word => ({ text: word, weight: 0.65 }))), root.typed);
    }

    function use(app: var): void {
        if (!app)
            return;
        Panels.close();
        Start.app(app.entry);
    }

    // Down from the four on top is the same column below, whatever is missing.
    function step(by: int): void {
        if (root.all.length === 0)
            return;
        const split = root.upper.length;
        let to = root.at < 0 ? 0 : root.at + by;
        if (root.at >= 0 && by === root.columns && root.at < split)
            to = split + root.at;
        if (root.at >= split && by === -root.columns && to < split)
            to = split > 0 ? Math.min(split - 1, root.at - split) : root.at;
        root.at = Math.max(0, Math.min(root.all.length - 1, to));
        const line = Math.floor((root.at - split) / root.columns);
        if (line >= 0)
            grid.contentY = Math.max(Math.min(grid.contentY, line * root.row),
                Math.min((line + 1) * root.row - grid.height, grid.contentHeight - grid.height), 0);
    }

    name: "plus"
    wide: 420
    tall: 476
    first: typing

    Component.onCompleted: root.every = ProjectApps.everyApp()
    onTypedChanged: {
        root.at = root.typed === "" ? -1 : 0;
        grid.contentY = 0;
    }
    leave: () => root.typed !== "" ? typing.clear() : Panels.close()

    // --- dragging into the bar -------------------------------------------------
    property var held: null
    property point hand
    readonly property int own: ProjectApps.items.filter(item => item.own && (!root.held || item.key !== root.held.key)).length
    readonly property bool overBar: root.held !== null && root.hand.y < Look.barHeight
    readonly property int slot: Notch.slotAt(root.hand.x + Look.tileGap / 2, root.own, root.firstTile, root.apart, root.skip)

    function drop(): void {
        const app = root.held, over = root.overBar, slot = root.slot;
        root.held = null;
        if (!over)
            return;
        const own = ProjectApps.items.filter(item => item.own && item.key !== app.key);
        Desk.keep(app.entry.id, slot < own.length ? own[slot].key : "", Projects.current.key);
        Panels.close();
    }

    above: [
        Rectangle {
            visible: root.overBar
            x: Math.round(Notch.placeOf(root.slot, root.firstTile, root.apart, root.skip) - Look.tileGap / 2 - 1)
            y: (Look.barHeight - height) / 2
            width: 2
            height: Look.tile
            radius: 1
            color: Look.accent
        },
        Image {
            visible: root.held !== null
            x: root.hand.x - width / 2
            // Over the bar it hangs a little lower, or it hides the line.
            y: root.overBar ? root.hand.y + 8 : root.hand.y - height / 2
            width: root.overBar ? Look.tile : 52
            height: width
            source: root.held ? root.held.picture : ""
            sourceSize: Qt.size(104, 104)
            Behavior on width { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }
        }
    ]

    component Heading: Text {
        x: 24
        color: Look.quiet
        font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
    }
    component Choice: AppChoice {
        id: choice
        required property var modelData
        required property int index
        property int before: 0

        app: choice.modelData
        chosen: choice.before + choice.index === root.at
        away: root.held !== null && root.held.key === choice.app.key
        onUse: root.use(choice.app)
        onPicked: at => {
            root.hand = at;
            root.held = choice.app;
        }
        onMoved: at => root.hand = at
        onDropped: root.drop()
        onCancelled: root.held = null
    }

    // --- what you see ----------------------------------------------------------
    Rectangle {
        x: 16
        y: 16
        width: 388
        height: 42
        radius: 13
        color: Look.field

        Glyph { x: 14; anchors.verticalCenter: parent.verticalCenter; name: "search"; color: Look.quiet }

        TextInput {
            id: typing

            anchors.left: parent.left
            anchors.right: parent.right
            anchors.leftMargin: 43
            anchors.rightMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            clip: true
            focus: true
            color: Look.ink
            selectionColor: Look.chosen
            selectedTextColor: Look.chosenInk
            font { family: Look.words; pixelSize: 15 }
            Accessible.role: Accessible.EditableText
            Accessible.name: hint.text

            Keys.onDownPressed: root.step(root.columns)
            Keys.onUpPressed: root.step(-root.columns)
            Keys.onTabPressed: root.step(1)
            Keys.onBacktabPressed: root.step(-1)
            Keys.onReturnPressed: root.use(root.all[root.at])
            Keys.onEnterPressed: root.use(root.all[root.at])
            Keys.onLeftPressed: event => {
                event.accepted = root.at >= 0 && root.typed === "";
                if (event.accepted)
                    root.step(-1);
            }
            Keys.onRightPressed: event => {
                event.accepted = root.at >= 0 && root.typed === "";
                if (event.accepted)
                    root.step(1);
            }

            Text {
                id: hint
                visible: typing.text === ""
                text: qsTr("Type to find an app")
                color: Look.quiet
                font: typing.font
            }
        }
    }

    Heading { y: 74; text: qsTr("Used lately"); visible: root.upper.length > 0 }
    Row {
        x: 12
        y: 102
        Repeater {
            model: root.upper
            Choice {}
        }
    }
    Rectangle { x: 20; y: 199; width: 380; height: 1; color: Look.line; visible: root.upper.length > 0 }

    Heading {
        id: title
        y: root.upper.length > 0 ? 212 : 74
        text: root.typed === "" ? qsTr("All your other apps")
            : root.rest.length > 0 ? qsTr("Found") : qsTr("No app is called that")
    }
    Flickable {
        id: grid

        x: 12
        y: title.y + 18
        width: 396
        height: 431 - y
        contentHeight: Math.ceil(root.rest.length / root.columns) * root.row + 10
        clip: true
        boundsBehavior: Flickable.StopAtBounds

        Repeater {
            model: root.rest
            Choice {
                before: root.upper.length
                x: index % root.columns * root.cell
                y: 10 + Math.floor(index / root.columns) * root.row
            }
        }
    }

    Rectangle { x: 1; y: 432; width: 418; height: 1; color: Look.line }
    Text {
        y: 433
        width: 420
        height: 42
        horizontalAlignment: Text.AlignHCenter
        verticalAlignment: Text.AlignVCenter
        text: root.overBar ? qsTr("Let go to keep it in this project") : qsTr("Drag an app into the bar to keep it in this project")
        color: Look.quiet
        font { family: Look.words; pixelSize: Look.small }
    }
}
