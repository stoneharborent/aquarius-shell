// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Hands: what the mouse does with one file: click it, pull it, let go on it
// =============================================================================
import QtQuick

import "../../miracle"

Item {
    id: root

    required property var view
    required property var file

    // Something hangs over this folder that can go in.
    readonly property bool over: drop.containsDrag && drop.fits
    readonly property alias near: hover.hovered

    anchors.fill: parent

    HoverHandler { id: hover }
    Tap {
        id: left
        enabled: !pull.active
        onTapped: root.view.tapped(root.file, left.tapCount, left.point.modifiers)
    }
    Tap {
        acceptedButtons: Qt.RightButton
        onTapped: event => root.view.popFile(root.file, root, event.position.x, event.position.y)
    }
    // Pulled along, with everything else that is chosen.
    DragHandler {
        id: pull
        target: null
        onActiveChanged: if (pull.active) root.view.load.carry(root.file)
    }
    DropArea {
        id: drop
        property bool fits: false
        anchors.fill: parent
        enabled: root.file.folder && !root.view.bin
        onEntered: drag => {
            fits = root.view.load.enter(drag, root.file.path);
            open.restart();
        }
        onPositionChanged: drag => fits = root.view.load.enter(drag, root.file.path)
        onDropped: event => root.view.load.letGo(event, root.file.path)
        onExited: open.stop()
    }
    // Held over a folder for a while, it opens.
    Timer { id: open; interval: 900; onTriggered: if (root.over) root.view.go(root.file.path) }
}
