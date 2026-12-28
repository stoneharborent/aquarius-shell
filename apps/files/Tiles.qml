// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Tiles: the files as pictures, as many beside each other as there is room for
// =============================================================================
import QtQuick

import Quickshell

import "../../miracle"
import ".."
import "plan.js" as Plan

Item {
    id: root

    required property var view

    // As in the drawing: tiles of 138 by 106 with 14 between them, a bit wider if
    // there is room.
    readonly property int room: root.width - 19 - 10
    readonly property int across: Math.max(1, Math.floor((root.room + 14) / 152))
    readonly property int cell: Math.floor((root.room + 14) / root.across)
    readonly property int wide: root.cell - 14
    readonly property int high: Math.round(root.wide * 106 / 138)

    function page(): int { return Math.max(1, Math.floor(grid.height / grid.cellHeight)); }
    function reveal(at: int): void { Plan.bring(grid, at, root.across, GridView.Contain); }
    function gone(): real { return grid.contentY - grid.originY; }
    function goTo(far: real): void { grid.contentY = grid.originY + far; }

    Framing {
        anchors.fill: parent
        view: root.view
        list: grid
        touched: (x1, y1, x2, y2) => Plan.framed(x1 - 19, y1 - grid.originY, x2 - 19, y2 - grid.originY, root.across, root.cell, grid.cellHeight, root.wide, root.high + 28, grid.count)
    }
    GridView {
        id: grid
        // A bit wider than the tiles, or the ring round the first ones is cut off.
        x: 13
        leftMargin: 6
        width: root.across * root.cell + 6
        height: root.height
        clip: true
        topMargin: 20
        bottomMargin: 10
        cellWidth: root.cell
        cellHeight: root.high + 58
        cacheBuffer: 400
        boundsBehavior: Flickable.StopAtBounds
        // Pulling with the mouse is for files. Two fingers and the wheel still move it.
        acceptedButtons: Qt.NoButton
        keyNavigationEnabled: false
        currentIndex: -1                        // a "current" file would take the keys from a name
        model: ScriptModel { values: root.view.files; objectProp: "path" }
        delegate: Tile {
            required property var modelData
            view: root.view
            file: modelData
            width: root.wide
            height: root.high + 40
            high: root.high
        }
    }
    AppScroll { list: grid; anchors.right: root.right }
    Drift { view: root.view; list: grid }
}
