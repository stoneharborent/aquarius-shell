// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// AppMenu: everything an app can do, in one list, with a second one beside it
// =============================================================================
// Every row is { text, hint, more, on, off, does }, or null for a line between two
// groups. `does` is what happens, `more` holds the rows of the list beside it, a
// tick stands before a row that is `on`, and one that is `off` can't be used now.
//
// It lies over the whole window and catches the clicks beside it. The panes stay
// inside the window: when it is small they turn around or can be scrolled.
// =============================================================================
import QtQuick

import "../miracle"

FocusScope {
    id: root

    property var rows: []
    // The button it hangs from, so that it can stay lit.
    property Item under: null
    property real startX: 0
    property real startY: 0
    // Whether `startX` is where it ends, and not where it begins.
    property bool ends: false
    readonly property bool open: root.rows.length > 0
    property Item before: null

    function show(rows: var, x: real, y: real, under: Item, ends: bool): void {
        if (!root.open)
            root.before = root.Window.activeFocusItem;
        root.startX = x;
        root.startY = y;
        root.under = under || null;
        root.ends = ends === true;
        root.rows = root.tidy(rows);
        first.at = -1;
        root.forceActiveFocus();
    }
    // Rows that aren't there drop out, and a line next to another line or at an end
    // is one too many.
    function tidy(rows: var): var {
        const there = rows.filter(row => row !== undefined), list = there.filter((row, at) => row || there[at - 1]);
        if (list.length > 0 && !list[list.length - 1])
            list.pop();
        return list;
    }
    function hide(): void {
        if (!root.open)
            return;
        root.rows = [];
        root.under = null;
        root.focus = false;
        if (root.before)
            root.before.forceActiveFocus();
        root.before = null;
    }
    function use(row: var): void {
        if (!row || row.off || row.more)
            return;
        root.hide();
        row.does();
    }

    visible: root.open
    z: 10
    Accessible.role: Accessible.PopupMenu
    Accessible.name: qsTr("Menu")

    // The second list has the keys while a row in it is lit.
    readonly property Item now: second.at >= 0 ? second : first
    Keys.onPressed: event => {
        const row = root.now.rows[root.now.at];
        event.accepted = true;
        if (event.key === Qt.Key_Down || event.key === Qt.Key_Up) {
            root.now.step(event.key === Qt.Key_Down ? 1 : -1);
        } else if (event.key === Qt.Key_Right && root.now === first && row && row.more) {
            second.step(1);
        } else if (event.key === Qt.Key_Left && root.now === second || event.key === Qt.Key_Escape && root.now === second) {
            second.at = -1;
        } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) {
            if (row && row.more)
                second.step(1);
            else
                root.use(row);
        } else if (event.key === Qt.Key_Escape) {
            root.hide();
        }
    }

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        hoverEnabled: true
        onPressed: root.hide()
        onWheel: event => event.accepted = true
    }
    AppMenuPane {
        id: first
        rows: root.rows
        room: root.height - 16
        x: Math.max(8, Math.min(root.width - width - 8, root.startX - (root.ends ? width : 0)))
        y: Math.max(8, Math.min(root.height - height - 8, root.startY))
        onAtChanged: second.at = -1
        onUsed: row => root.use(row)
    }
    AppMenuPane {
        id: second
        readonly property var parentRow: first.rows[first.at]
        rows: parentRow && parentRow.more && !parentRow.off ? root.tidy(typeof parentRow.more === "function" ? parentRow.more() : parentRow.more) : []
        visible: rows.length > 0
        room: root.height - 16
        x: first.x + first.width + 6 + width <= root.width - 8 ? first.x + first.width + 6 : Math.max(8, first.x - width - 6)
        y: Math.max(8, Math.min(root.height - height - 8, first.y + first.rowY(first.at) - 8))
        onUsed: row => root.use(row)
    }
}
