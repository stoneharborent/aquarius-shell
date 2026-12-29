// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FirstDrive: signing in to Miracle Drive, and then what of it stays here
// =============================================================================
// Nobody has to. Whoever goes on without it finds the same page in Files and in Settings.
// Also whoever comes back here from a later question sees what stays, and can change it.
// =============================================================================
import QtQuick

FirstPage {
    id: root

    property real tallest: 0
    readonly property bool isIn: ![null, "none", "out", "signIn"].includes(Drive.now.state)
    // A new account has nothing in it yet.
    readonly property bool isEmpty: Drive.items.length === 0 && Drive.now.state !== "listing"

    title: !root.isIn ? door.title : root.isEmpty ? qsTr("Your Drive is here") : qsTr("What should stay here?")
    about: !root.isIn ? door.about : root.isEmpty ? qsTr("It's still empty. What you put into Miracle Drive in Files comes to all of your devices.") : room.about
    // What isn't chosen now is asked again in Files.
    go: !root.isIn ? door.go : Drive.now.mustChoose && Drive.now.state !== "" ? qsTr("Later") : qsTr("Next")
    ready: root.isIn || door.ready
    width: root.isIn ? 880 : door.implicitWidth
    height: !root.isIn ? door.implicitHeight : root.isEmpty ? 0 : room.height + 30

    does: !root.isIn ? () => door.use() : () => {
        if (Drive.now.mustChoose && Drive.now.state === "")
            Drive.tell({ choose: true });
        root.next();
    }
    undo: !root.isIn && door.canBack ? () => door.back() : null
    onIsInChanged: root.forceActiveFocus()

    DriveDoor {
        id: door
        visible: !root.isIn
        focus: !root.isIn
        framed: true
        width: implicitWidth
        onSkipped: root.next()
    }
    DriveRoom {
        id: room
        visible: root.isIn && !root.isEmpty
        x: 28
        y: 16
        width: parent.width - 56
        slim: true
        tallest: root.tallest - 30
    }
}
