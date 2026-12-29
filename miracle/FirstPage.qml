// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FirstPage: what every question of the first start has
// =============================================================================
import QtQuick

FocusScope {
    id: root

    property string title: ""
    property string about: ""
    // The word on the main button, and whether it can be pressed.
    property string go: qsTr("Next")
    property bool ready: true

    // What has to happen before `next`, if anything. It says `next` itself.
    property var does: null
    // What going back means here, if it isn't the question before.
    property var undo: null

    signal next()

    function use(): void {
        if (!root.ready || First.busy !== "")
            return;
        if (root.does)
            root.does();
        else
            root.next();
    }
    function back(): void {
        if (root.undo)
            root.undo();
        else
            First.back();
    }
    Keys.onReturnPressed: root.use()
    Keys.onEnterPressed: root.use()
}
