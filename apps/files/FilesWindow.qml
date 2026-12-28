// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FilesWindow: one window of Files
// =============================================================================
import QtQuick

import ".."
import "../../miracle"

AppWindow {
    id: root

    // Where it begins: a folder, or a file that has to be chosen in its folder.
    // "" is the first folder of the project that is open now.
    property string start: ""
    property string choose: ""
    readonly property alias view: view

    signal another(string folder)

    name: view.title
    readonly property var shapes: ["grid", "list", "columns"]
    tabs: [qsTr("Grid"), qsTr("List"), qsTr("Columns")]
    tab: root.shapes.indexOf(view.shape)
    menu: () => view.mainMenu()
    plus: qsTr("New")
    onTurned: tab => view.turn(root.shapes[tab])
    onAdded: plus => root.frame.popUnder(view.plusMenu(), plus)

    // The project that is open now stays the project of this window. Which one it
    // is stands in desktop.json, and how it looked last in files.json: reading those
    // takes a moment.
    property bool begun: false
    readonly property bool knows: Desk.known && Memory.known
    onKnowsChanged: root.begin()
    Component.onCompleted: root.begin()
    function begin(): void {
        if (!root.knows || root.begun)
            return;
        root.begun = true;
        view.project = String(Desk.saved.project || "");
        view.begin(root.start, root.choose);
    }

    FilesView {
        id: view
        anchors.fill: parent
        focus: true
        window: root
        onAnother: folder => root.another(folder)
    }
}
