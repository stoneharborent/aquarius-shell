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

    readonly property alias over: landing.over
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
        onActiveChanged: if (pull.active) root.view.load.carry(root.file, pull)
    }
    Landing { id: landing; view: root.view; folder: root.file.folder && !root.view.bin ? root.file.path : ""; onHeld: root.view.unfold(root.file) }
}
