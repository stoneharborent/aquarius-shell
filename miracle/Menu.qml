// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Menu: a list of things to do, on a pane of glass
// =============================================================================
// Every row is { text, hint, more, on, does }, or null for a line between two
// groups. `does` is what happens. `more` holds the rows of a second list, that
// takes the place of this one and has a way back. A tick stands before a row
// that is `on`.
//
// It lives inside a window that is already there. Whoever shows it catches the
// clicks elsewhere.
// =============================================================================
import QtQuick

FocusScope {
    id: root

    property var rows: []
    property int wide: 226
    // Inside a panel, that has a pane of glass already.
    property bool bare: false
    // Only as wide as its longest line. For short lists of words, without hints.
    property bool snug: false

    // The way down: the texts of the rows that were opened.
    property var path: []
    readonly property var list: {
        let rows = root.rows;
        const way = [];
        for (const text of root.path) {
            const next = rows.find(row => row && row.text === text && row.more);
            if (!next)
                break;
            way.push(text);
            rows = next.more;
        }
        return way.length === 0 ? rows : [{ text: way[way.length - 1], back: true }, null].concat(rows);
    }
    property int at: -1

    signal done()

    function use(row: var): void {
        if (!row)
            return;
        if (row.back) {
            root.path = root.path.slice(0, -1);
            root.at = -1;
        } else if (row.more) {
            root.path = root.path.concat([row.text]);
            root.at = -1;
        } else {
            if (!row.stays)
                root.done();
            row.does();
        }
    }
    function step(by: int): void {
        let to = root.at;
        do to += by; while (to >= 0 && to < root.list.length && !root.list[to]);
        if (to >= 0 && to < root.list.length)
            root.at = to;
    }

    FontMetrics { id: letters; font { family: Look.words; pixelSize: Look.text; weight: Font.Medium } }
    // 8 beside the rows and 12 inside them, on both sides.
    implicitWidth: !root.snug ? root.wide
        : 40 + Math.ceil(Math.max(0, ...root.list.map(row => row ? letters.advanceWidth(row.text) : 0)))
    implicitHeight: column.height + 16

    Accessible.role: Accessible.PopupMenu
    Accessible.name: qsTr("Menu")

    Keys.onDownPressed: root.step(1)
    Keys.onUpPressed: root.step(-1)
    Keys.onReturnPressed: root.use(root.list[root.at])
    Keys.onRightPressed: if (root.list[root.at] && root.list[root.at].more) root.use(root.list[root.at])
    Keys.onLeftPressed: if (root.path.length > 0) root.use(root.list[0])
    Keys.onEscapePressed: root.path.length > 0 ? root.use(root.list[0]) : root.done()
    Keys.onPressed: event => {
        const row = root.list.find(row => row && row.hint && row.hint.length === 1 && row.hint === event.text.toUpperCase());
        event.accepted = !!row;
        root.use(row);
    }

    Shadow { under: parent; visible: !root.bare }
    Rectangle {
        visible: !root.bare
        anchors.fill: parent
        radius: 18
        // It has no blur of its own, so what is behind it may not show through.
        color: Qt.alpha(Look.sheet, 0.985)
        border.width: 1
        border.color: Look.sheetEdge
    }
    MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons }

    Column {
        id: column
        x: 8
        y: 8
        width: root.width - 16

        Repeater {
            model: root.list

            Item {
                id: line

                required property var modelData
                required property int index
                readonly property bool chosen: line.modelData !== null && line.index === root.at
                readonly property color ink: line.chosen ? Look.chosenInk : Look.ink

                width: column.width
                height: line.modelData ? 34 : 13

                Accessible.role: line.modelData ? Accessible.MenuItem : Accessible.Separator
                Accessible.name: line.modelData ? line.modelData.text : ""
                Accessible.onPressAction: root.use(line.modelData)

                Rectangle {
                    visible: !line.modelData
                    x: 12
                    y: 6
                    width: parent.width - 24
                    height: 1
                    color: Look.line
                }
                Rectangle {
                    anchors.fill: parent
                    radius: 10
                    color: Look.chosen
                    visible: line.chosen
                }
                Glyph {
                    visible: !!line.modelData && (!!line.modelData.back || line.modelData.on === true)
                    x: 11
                    anchors.verticalCenter: parent.verticalCenter
                    size: 15
                    name: line.modelData && line.modelData.back ? "back" : "tick"
                    color: line.ink
                }
                Text {
                    x: line.modelData && (line.modelData.back || line.modelData.on !== undefined) ? 34 : 12
                    width: parent.width - x - (root.snug ? 11 : 40)
                    anchors.verticalCenter: parent.verticalCenter
                    elide: Text.ElideRight
                    text: line.modelData ? line.modelData.text : ""
                    color: line.ink
                    font { family: Look.words; pixelSize: Look.text; weight: line.modelData && line.modelData.back ? Font.DemiBold : Font.Medium }
                }
                Text {
                    anchors.right: parent.right
                    anchors.rightMargin: 12
                    anchors.verticalCenter: parent.verticalCenter
                    text: line.modelData && line.modelData.hint || ""
                    color: line.chosen ? line.ink : Look.quiet
                    font { family: Look.numbers; pixelSize: Look.small }
                }
                Glyph {
                    visible: !!line.modelData && !!line.modelData.more
                    anchors.right: parent.right
                    anchors.rightMargin: 12
                    anchors.verticalCenter: parent.verticalCenter
                    size: 15
                    name: "right"
                    color: line.chosen ? line.ink : Look.quiet
                }
                MouseArea {
                    anchors.fill: parent
                    hoverEnabled: true
                    enabled: !!line.modelData
                    onEntered: root.at = line.index
                    onClicked: root.use(line.modelData)
                }
            }
        }
    }
}
