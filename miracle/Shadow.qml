// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Shadow: the soft shadow under a panel, a menu or a card
// =============================================================================
// `under` is the pane it belongs to. The graphics chip works it out, for any size.
//
// Without a graphics chip (only on the build machines) it is a picture whose
// corners are kept and whose middle is stretched. On a low pane the corners get
// shorter, or they would run into each other and leave a hard strip below it.
// =============================================================================
import QtQuick
import QtQuick.Effects

Item {
    id: root

    required property Item under
    readonly property bool drawn: GraphicsInfo.api === GraphicsInfo.Software

    anchors.fill: root.under

    RectangularShadow {
        anchors.fill: parent
        visible: !root.drawn
        radius: Look.sheetRadius
        offset.y: 30
        blur: 80
        color: Look.shadow
    }

    // The same numbers as in art/source/draw-shadow.py.
    BorderImage {
        readonly property int across: 110 + Math.min(90, Math.floor(root.width / 2))
        readonly property int down: 110 + Math.min(90, Math.floor(root.height / 2))
        anchors.fill: parent
        anchors.margins: -110
        visible: root.drawn
        source: root.drawn ? "art/shadow.png" : ""
        border { left: across; right: across; top: down; bottom: down }
    }
}
