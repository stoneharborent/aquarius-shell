// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// AppFrame: what every window of our own has: its bar, its edges and its menu
// =============================================================================
// The menu lies over the whole window, and an app can use it for a click with the
// right button too: frame.pop(rows, x, y).
// =============================================================================
import QtQuick

import "../miracle"

Item {
    id: root

    property string name: ""
    // It fills the screen, so it has no corners to round and none to pull on.
    property bool filling: false
    property var tabs: []
    property int tab: 0
    property var menu: null
    property string plus: ""
    default property alias inside: space.data

    signal moved()
    signal sized(int edges)
    signal hidden()
    signal filled()
    signal closed()
    signal turned(int tab)
    signal added(Item plus)

    // A menu anywhere in the window. `x` and `y` are inside `item`, or inside the
    // window without one.
    function pop(rows: var, x: real, y: real, item: Item): void {
        const at = item ? item.mapToItem(root, x, y) : Qt.point(x, y);
        list.show(rows, at.x, at.y);
    }
    // Under a button: in line with its left side, or with its right side if the button
    // is on the right of the window. The button stays lit.
    function popUnder(rows: var, item: Item): void {
        const at = item.mapToItem(root, 0, item.height + 6), right = at.x + item.width / 2 > root.width / 2;
        list.show(rows, right ? at.x + item.width : at.x, at.y, item, right);
    }
    // What the open menu says, for the checks.
    readonly property var menuTexts: list.rows.filter(row => row).map(row => row.text)
    function openMenu(): void {
        if (root.menu)
            root.popUnder(root.menu(), pill);
    }

    Rectangle {
        anchors.fill: parent
        radius: root.filling ? 0 : 14
        color: Look.ground
        border { width: root.filling ? 0 : 1; color: Look.sheetEdge }
    }

    Item {
        id: space
        anchors { fill: parent; topMargin: 52 }
    }

    // --- the bar of the window -----------------------------------------------------
    Item {
        width: parent.width
        height: 52

        MouseArea {
            anchors.fill: parent
            property point from
            onPressed: event => from = Qt.point(event.x, event.y)
            onPositionChanged: event => { if (Math.abs(event.x - from.x) + Math.abs(event.y - from.y) > 6) root.moved(); }
            onDoubleClicked: root.filled()
        }

        Row {
            x: 10
            anchors.verticalCenter: parent.verticalCenter
            Repeater {
                model: [["cross", qsTr("Close"), () => root.closed()], ["minus", qsTr("Put away"), () => root.hidden()], ["square", qsTr("Fill the screen"), () => root.filled()]]
                Rectangle {
                    id: button
                    required property var modelData
                    width: 25
                    height: 28
                    radius: 8
                    color: over.hovered ? Look.lit : "transparent"
                    Accessible.role: Accessible.Button
                    Accessible.name: button.modelData[1]
                    Accessible.onPressAction: button.modelData[2]()
                    Glyph { anchors.centerIn: parent; size: 16; name: button.modelData[0]; color: over.hovered ? Look.ink : Look.quiet }
                    HoverHandler { id: over }
                    Tap { onTapped: button.modelData[2]() }
                }
            }
        }

        // The name, with the menu under it.
        Rectangle {
            id: pill
            readonly property bool open: list.under === pill
            readonly property int room: (choice.visible ? choice.x : add.visible ? add.x : parent.width) - x - 12
            x: 85
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(room, Math.ceil(title.implicitWidth) + 12 + (root.menu ? 26 : 12))
            height: 32
            radius: 10
            color: pill.open ? Look.pill : pointer.hovered && root.menu ? Look.lit : "transparent"
            border { width: pill.open ? 1 : 0; color: Look.pillEdge }
            Accessible.role: root.menu ? Accessible.ButtonMenu : Accessible.StaticText
            Accessible.name: root.name
            Accessible.onPressAction: root.openMenu()

            Text {
                id: title
                x: 12
                width: parent.width - 12 - (root.menu ? 26 : 12)
                anchors.verticalCenter: parent.verticalCenter
                elide: Text.ElideRight
                textFormat: Text.PlainText
                text: root.name
                color: Look.ink
                font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
            }
            Glyph {
                visible: root.menu && (pill.open || pointer.hovered)
                anchors { right: parent.right; rightMargin: 9; verticalCenter: parent.verticalCenter }
                size: 13
                line: 2
                name: "down"
            }
            HoverHandler { id: pointer }
            Tap { enabled: root.menu !== null; onTapped: root.openMenu() }
        }

        Rectangle {
            id: choice
            visible: root.tabs.length > 0
            // In the middle. In a narrow window further to the right, or hardly anything is
            // left of the name.
            x: Math.round(Math.max((parent.width - width) / 2, Math.min((add.visible ? add.x : parent.width) - width - 12, 275)))
            anchors.verticalCenter: parent.verticalCenter
            width: each.width + 6
            height: 38
            radius: 12
            color: Look.field
            Row {
                id: each
                x: 3
                y: 3
                spacing: 4
                Repeater {
                    model: root.tabs
                    Rectangle {
                        id: one
                        required property string modelData
                        required property int index
                        readonly property bool on: root.tab === one.index
                        width: Math.ceil(word.implicitWidth) + 32
                        height: 32
                        radius: 9
                        color: one.on ? Look.chosen : above.hovered ? Look.lit : "transparent"
                        Accessible.role: Accessible.PageTab
                        Accessible.name: one.modelData
                        Accessible.selected: one.on
                        Accessible.onPressAction: root.turned(one.index)
                        Text {
                            id: word
                            anchors.centerIn: parent
                            text: one.modelData
                            color: one.on ? Look.chosenInk : Look.ink
                            font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                        }
                        HoverHandler { id: above }
                        Tap { onTapped: root.turned(one.index) }
                    }
                }
            }
        }

        Rectangle {
            id: add
            visible: root.plus !== ""
            anchors { right: parent.right; rightMargin: 16; verticalCenter: parent.verticalCenter }
            width: 34
            height: 34
            radius: 10
            color: near.hovered || list.under === add ? Look.lit : Look.pill
            Accessible.role: Accessible.Button
            Accessible.name: root.plus
            Accessible.onPressAction: root.added(add)
            Glyph { anchors.centerIn: parent; size: 17; name: "plus" }
            HoverHandler { id: near }
            Tap { onTapped: root.added(add) }
        }
    }

    // --- pulling on its edges ------------------------------------------------------------
    Repeater {
        model: root.filling ? [] : [Qt.LeftEdge, Qt.RightEdge, Qt.TopEdge, Qt.BottomEdge, Qt.LeftEdge | Qt.TopEdge, Qt.RightEdge | Qt.TopEdge, Qt.LeftEdge | Qt.BottomEdge, Qt.RightEdge | Qt.BottomEdge]
        MouseArea {
            required property int modelData
            readonly property bool beside: modelData & (Qt.LeftEdge | Qt.RightEdge)
            readonly property bool above: modelData & (Qt.TopEdge | Qt.BottomEdge)
            readonly property int thick: beside && above ? 12 : 5
            x: modelData & Qt.RightEdge ? root.width - width : 0
            y: modelData & Qt.BottomEdge ? root.height - height : 0
            width: beside ? thick : root.width
            height: above ? thick : root.height
            cursorShape: !above ? Qt.SizeHorCursor : !beside ? Qt.SizeVerCursor
                : modelData === (Qt.LeftEdge | Qt.TopEdge) || modelData === (Qt.RightEdge | Qt.BottomEdge) ? Qt.SizeFDiagCursor : Qt.SizeBDiagCursor
            onPressed: root.sized(modelData)
        }
    }

    AppMenu {
        id: list
        anchors.fill: parent
    }
}
