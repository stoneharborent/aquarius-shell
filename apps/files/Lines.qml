// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Lines: the files as a list, with their length, size and day
// =============================================================================
// A click on what stands above a column puts the files in that order, and one more
// turns it round.
// =============================================================================
import QtQuick

import Quickshell

import "../../miracle"
import ".."

Item {
    id: root

    required property var view

    readonly property int across: 1
    // How far from the right each column ends, 0 for one that isn't there. With no
    // room for all of them, clips show how long they are and other files how big.
    readonly property bool plays: root.view.files.some(file => file.kind === "video" || file.kind === "audio")
    readonly property var columns: root.width <= 420 ? { "new": root.plays ? 0 : 14, size: 0, length: root.plays ? 14 : 0, name: 104 }
        : !root.plays ? { "new": 14, size: 116, length: 0, name: 196 }
        : root.width <= 520 ? { "new": 14, size: 0, length: 116, name: 184 }
        : { "new": 14, size: 116, length: 200, name: 262 }

    function page(): int { return Math.max(1, Math.floor(list.height / 50)); }
    function reveal(at: int): void { list.positionViewAtIndex(at, ListView.Contain); }
    function gone(): real { return list.contentY - list.originY; }
    function goTo(far: real): void { list.contentY = list.originY + far; }

    Item {
        id: head
        x: 13
        y: 10
        width: parent.width - 26
        height: 30
        Repeater {
            model: [["name", qsTr("Name"), "name"], ["length", qsTr("Length"), "length"], ["size", qsTr("Size"), "size"], ["new", qsTr("Changed"), "new"]]
            Item {
                id: one
                required property var modelData
                readonly property bool first: one.modelData[0] === "name"
                readonly property bool on: root.view.look.by === one.modelData[2]
                visible: one.first || root.columns[one.modelData[0]] > 0
                x: one.first ? 12 : head.width - root.columns[one.modelData[0]] - width
                width: word.implicitWidth
                height: 30
                Accessible.role: Accessible.ColumnHeader
                Accessible.name: one.modelData[1]
                Accessible.onPressAction: one.use()
                function use(): void { root.view.change({ by: one.modelData[2], turned: one.on && !root.view.look.turned }); }
                Text {
                    id: word
                    anchors.verticalCenter: parent.verticalCenter
                    text: one.modelData[1]
                    color: one.on ? Look.ink : Look.quiet
                    font { family: Look.words; pixelSize: Look.small; weight: one.on ? Font.DemiBold : Font.Medium }
                }
                Glyph {
                    visible: one.on
                    x: one.first ? word.width + 4 : -16
                    anchors.verticalCenter: parent.verticalCenter
                    size: 12
                    line: 2
                    name: "down"
                    rotation: root.view.look.turned ? 180 : 0
                }
                Tap { margin: 6; onTapped: one.use() }
            }
        }
    }
    Framing {
        anchors { fill: parent; topMargin: 42 }
        view: root.view
        list: list
        touched: (x1, y1, x2, y2) => {
            const from = Math.max(0, Math.floor((Math.min(y1, y2) - list.originY) / 50)), to = Math.min(list.count - 1, Math.floor((Math.max(y1, y2) - list.originY) / 50)), out = [];
            for (let at = from; at <= to; at++)
                out.push(at);
            return out;
        }
    }
    ListView {
        id: list
        anchors { fill: parent; topMargin: 42; leftMargin: 13; rightMargin: 13 }
        clip: true
        spacing: 4
        topMargin: 2
        bottomMargin: 10
        cacheBuffer: 400
        boundsBehavior: Flickable.StopAtBounds
        acceptedButtons: Qt.NoButton
        keyNavigationEnabled: false
        currentIndex: -1                        // a "current" file would take the keys from a name
        model: ScriptModel { values: root.view.files; objectProp: "path" }
        delegate: Line {
            required property var modelData
            width: list.width
            view: root.view
            file: modelData
            columns: root.columns
        }
    }
    AppScroll { list: list; anchors.right: root.right }
}
