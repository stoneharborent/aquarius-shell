// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// OwnNotice: a notification from the desktop itself
// =============================================================================
// Has what Quickshell's Notification has, as far as Notices.qml looks at it.
// `opens` is what "Show it" opens.
// =============================================================================
import QtQuick

import Quickshell.Services.Notifications

QtObject {
    id: root

    property int id: 0
    property bool tracked: false
    property string appName: "MiracleOS"
    property string desktopEntry: ""
    property string appIcon: ""
    property string image: ""
    property string summary: ""
    property string body: ""
    property string opens: ""
    property var hints: ({})
    property int urgency: NotificationUrgency.Normal
    property bool resident: false
    property bool lastGeneration: false
    readonly property var actions: root.opens === "" ? [] : [{ identifier: "default", text: "", invoke: () => {
        Qt.openUrlExternally(root.opens);
        root.dismiss();
    } }]

    signal closed()
    function dismiss(): void {
        root.closed();
        root.destroy();
    }
}
