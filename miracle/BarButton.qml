// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// BarButton: something on the right of the bar that opens a panel
// =============================================================================
import QtQuick

Item {
    id: root

    required property string panel
    required property string label
    property var screen: null
    default property alias inside: row.data
    readonly property bool open: Panels.open === root.panel && Panels.screen === root.screen

    function use(): void {
        Panels.toggle(root.panel, root.screen);
    }

    implicitWidth: row.width
    implicitHeight: Look.tile

    Accessible.role: Accessible.Button
    Accessible.name: root.label
    Accessible.onPressAction: root.use()

    Rectangle {
        anchors.fill: parent
        anchors.leftMargin: -8
        anchors.rightMargin: -8
        radius: Look.tileRadius
        color: root.open ? Look.opened : "transparent"
        border.width: root.open ? 1 : 0
        border.color: Look.openedEdge
        TapHandler { gesturePolicy: TapHandler.ReleaseWithinBounds; onTapped: root.use() }
    }
    Row {
        id: row
        anchors.verticalCenter: parent.verticalCenter
        spacing: Look.glyphGap
    }
}
