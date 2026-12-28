// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// AppMenuPane: one list of an app's menu. AppMenu.qml says what a row is.
// =============================================================================
import QtQuick

import "../miracle"

Item {
    id: root

    property var rows: []
    property int at: -1
    // How high it may get before it can be scrolled.
    property int room: 600

    signal used(var row)

    function step(by: int): void {
        let to = root.at;
        do to += by; while (to >= 0 && to < root.rows.length && (!root.rows[to] || root.rows[to].off));
        if (to >= 0 && to < root.rows.length)
            root.at = to;
    }
    function rowY(at: int): real {
        return 8 - list.contentY + root.rows.slice(0, Math.max(0, at)).reduce((sum, row) => sum + (row ? 34 : 13), 0);
    }

    FontMetrics { id: words; font { family: Look.words; pixelSize: Look.text; weight: Font.Medium } }
    FontMetrics { id: numbers; font { family: Look.numbers; pixelSize: Look.small } }
    readonly property bool ticks: root.rows.some(row => row && row.on !== undefined)
    width: Math.min(340, Math.max(200, 40 + (root.ticks ? 22 : 0) + Math.ceil(Math.max(0, ...root.rows.filter(row => row)
        .map(row => words.advanceWidth(row.text) + (row.hint ? numbers.advanceWidth(row.hint) + 28 : row.more ? 30 : 0))))))
    height: Math.min(root.room, column.height + 16)

    Shadow { under: parent }
    Rectangle {
        anchors.fill: parent
        radius: 18
        // It has no blur of its own, so what is behind it may not show through.
        color: Qt.alpha(Look.sheet, 0.985)
        border { width: 1; color: Look.sheetEdge }
    }
    MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons }

    Flickable {
        id: list
        anchors { fill: parent; margins: 8 }
        contentHeight: column.height
        interactive: contentHeight > height
        boundsBehavior: Flickable.StopAtBounds
        clip: interactive

        Column {
            id: column
            width: parent.width

            Repeater {
                model: root.rows

                Item {
                    id: line

                    required property var modelData
                    required property int index
                    readonly property bool lit: line.modelData !== null && line.index === root.at && !line.modelData.off
                    readonly property color ink: line.lit ? Look.chosenInk : line.modelData && line.modelData.off ? Qt.alpha(Look.ink, 0.4) : Look.ink

                    width: column.width
                    height: line.modelData ? 34 : 13

                    Accessible.role: line.modelData ? Accessible.MenuItem : Accessible.Separator
                    Accessible.name: line.modelData ? line.modelData.text : ""
                    Accessible.onPressAction: root.used(line.modelData)

                    Rectangle { visible: !line.modelData; x: 12; y: 6; width: parent.width - 24; height: 1; color: Look.line }
                    Rectangle { visible: line.lit; anchors.fill: parent; radius: 10; color: Look.chosen }
                    Glyph {
                        visible: !!line.modelData && line.modelData.on === true
                        x: 11
                        anchors.verticalCenter: parent.verticalCenter
                        size: 15
                        name: "tick"
                        color: line.ink
                    }
                    Text {
                        x: root.ticks ? 34 : 12
                        width: parent.width - x - 12 - (end.text !== "" ? end.width + 10 : line.modelData && line.modelData.more ? 24 : 0)
                        anchors.verticalCenter: parent.verticalCenter
                        elide: Text.ElideMiddle
                        textFormat: Text.PlainText
                        text: line.modelData ? line.modelData.text : ""
                        color: line.ink
                        font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
                    }
                    Text {
                        id: end
                        anchors { right: parent.right; rightMargin: 12; verticalCenter: parent.verticalCenter }
                        text: line.modelData && line.modelData.hint || ""
                        color: line.lit ? line.ink : Look.quiet
                        opacity: line.modelData && line.modelData.off ? 0.5 : 1
                        font { family: Look.numbers; pixelSize: Look.small }
                    }
                    Glyph {
                        visible: !!line.modelData && !!line.modelData.more
                        anchors { right: parent.right; rightMargin: 10; verticalCenter: parent.verticalCenter }
                        size: 15
                        name: "right"
                        color: line.lit ? line.ink : Look.quiet
                    }
                    MouseArea {
                        anchors.fill: parent
                        hoverEnabled: true
                        enabled: !!line.modelData
                        onEntered: root.at = line.index
                        onClicked: root.used(line.modelData)
                    }
                }
            }
        }
    }
}
