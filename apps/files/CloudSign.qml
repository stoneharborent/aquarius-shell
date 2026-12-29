// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Mark: where a file of Miracle Drive stands, as a small sign at the end of its row
// =============================================================================
// An arrow for what is only in Miracle Drive, a ring that fills while it comes. `mark` is
// what cloud.js tells, or null, and `on` says that the row is chosen. On a picture the
// same is said by a badge, see FilePicture.
// =============================================================================
import QtQuick

import "../../miracle"
import "plan.js" as Plan

Item {
    id: root

    property var mark: null
    property bool on: false

    readonly property var sign: Plan.signFor(root.mark)
    readonly property color ink: root.on ? Look.chosenInk : root.sign && root.sign.warns ? Look.warning : Look.quiet
    readonly property bool fills: root.sign !== null && root.sign.part >= 0 && root.mark.state === "coming"

    visible: root.sign !== null
    width: 18
    height: 18

    Glyph {
        visible: !root.fills
        anchors.centerIn: parent
        size: 16
        line: 1.8
        name: root.sign ? root.sign.glyph : ""
        color: root.ink
    }
    Loader {
        active: root.fills
        sourceComponent: Ring {
            size: 18
            line: 2.6
            radius: 7.4
            part: root.sign ? root.sign.part : 0
            ink: root.on ? Look.chosenInk : Look.accent
            track: Qt.alpha(root.on ? Look.chosenInk : Look.ink, root.on ? 0.28 : 0.24)
        }
    }
}
