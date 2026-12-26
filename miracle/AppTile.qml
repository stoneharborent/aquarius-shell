// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// AppTile: one app in the bar
// =============================================================================
// A dot means it is open. The one you are working in has an orange dot and a
// ring. Clicking opens the app, or brings its window to the front, or goes to
// its next window if it already is in front.
// =============================================================================
import QtQuick

Item {
    id: root

    required property var app

    readonly property bool open: root.app.windows.length > 0
    readonly property bool front: root.app.windows.some(w => w.activated)

    implicitWidth: Look.tile
    implicitHeight: Look.tile

    Accessible.role: Accessible.Button
    Accessible.name: root.app.name
    Accessible.onPressAction: root.use()

    function use(): void {
        const windows = root.app.windows;
        if (windows.length === 0) {
            if (root.app.entry)
                root.app.entry.execute();
            return;
        }
        const at = windows.findIndex(w => w.activated);
        windows[(at + 1) % windows.length].activate();
    }

    // The ring, just outside the icon.
    Rectangle {
        anchors.fill: parent
        anchors.margins: -2
        radius: Look.tileRadius + 2
        color: "transparent"
        border.width: 2
        border.color: Look.ring
        opacity: root.front ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: 160 } }
    }

    Image {
        anchors.fill: parent
        source: root.app.picture
        // Twice the size, or it is blurred on a Mac's screen.
        sourceSize: Qt.size(Look.tile * 2, Look.tile * 2)
        scale: tap.pressed ? 0.92 : 1
        Behavior on scale { NumberAnimation { duration: 120; easing.type: Easing.OutCubic } }
    }

    Rectangle {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: -5
        width: 4
        height: 4
        radius: 2
        color: root.front ? Look.orange : Look.quiet
        visible: root.open
    }

    TapHandler {
        id: tap
        gesturePolicy: TapHandler.ReleaseWithinBounds
        onTapped: root.use()
    }
}
