// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// StarMenu: Restart and Shut down, behind the star in the corner
// =============================================================================
// Both ask first (Ask.qml).
// =============================================================================
import QtQuick

Sheet {
    id: root

    name: "star"
    from: Look.gap
    wide: menu.implicitWidth
    tall: menu.implicitHeight
    first: menu

    Menu {
        id: menu
        bare: true
        snug: true
        width: parent.width
        rows: [
            { text: qsTr("Restart"), does: () => Ask.restart(root.screen) },
            { text: qsTr("Shut down"), does: () => Ask.shutDown(root.screen) }
        ]
        onDone: Panels.close()
    }
}
