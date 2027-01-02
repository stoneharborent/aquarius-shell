// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// CloudPage: Miracle Drive itself, and not one of its folders
// =============================================================================
// Here somebody signs in, and right after that says what stays on this computer. It stands
// where the files are otherwise, and the column on the left leads to it: "Sign in", "What
// stays here", or the word there that says what is wrong. The two halves of it are the same
// as in Settings, DriveDoor.qml and DriveRoom.qml.
// =============================================================================
import QtQuick

import "../../miracle"
import "plan.js" as Plan

Flickable {
    id: root

    required property var view

    // Everything that shows a folder can do this, and the view counts on it.
    readonly property int across: 1
    function page(): int { return 1; }
    function reveal(at: int): void {}
    function gone(): real { return 0; }
    function goTo(far: real): void {}

    Component.onCompleted: Drive.looks++
    Component.onDestruction: Drive.looks--

    // Until its helper has said something, the one of Files knows whether somebody is signed in.
    readonly property var now: Drive.now
    readonly property string standing: root.now.state === null ? ["out", "signIn", "none"].includes(Worker.cloud.state) ? Worker.cloud.state : "" : root.now.state
    readonly property bool isShut: ["out", "signIn"].includes(root.standing)
    readonly property bool isIn: root.now.state !== null && !root.isShut && !["none", "away", "moving"].includes(root.standing)

    // Whoever has signed in here, or had to choose, goes on to what is in it. But whoever only
    // came to look, or to make room, stays.
    readonly property bool isDue: root.isShut || root.now.mustChoose === true
    readonly property bool isDone: root.isIn && !root.isDue && root.standing !== "listing"
    property bool wasDue: false
    onIsDueChanged: if (root.isDue) root.wasDue = true
    // Later, because these are worked out one after the other.
    onIsDoneChanged: Qt.callLater(root.leave)
    function leave(): void {
        if (!root.wasDue || !root.isDone)
            return;
        root.view.go(Drive.place.path);
        if (Drive.items.length === 0)
            root.view.say(qsTr("What you put in here comes to all of your devices."), "", null);
    }

    contentHeight: Math.max(root.height, root.isIn ? room.y + room.height + 24 : pane.y + pane.height + 24)
    interactive: contentHeight > height
    boundsBehavior: Flickable.StopAtBounds
    clip: interactive

    // --- signing in, or what stands in the way --------------------------------------------------
    readonly property bool isStuck: root.now.door ? root.now.door.isStuck : false
    readonly property var words: root.standing === "away" ? [root.now.disk ? qsTr("“%1” is on “%2”").arg(Plan.nameOf(root.now.lost)).arg(root.now.disk) : qsTr("“%1” isn't where it was").arg(Plan.nameOf(root.now.lost)),
            root.now.disk ? qsTr("Plug that drive in, and everything goes on by itself. Until then nothing in your Drive is changed or deleted.") : qsTr("Put it back, and everything goes on by itself. Until then nothing in your Drive is changed or deleted.")]
        : root.standing === "moving" ? [qsTr("Your Drive is moving"), qsTr("Everything is back here in a moment.")]
        : root.standing === "none" ? root.isStuck ? [qsTr("Miracle Drive doesn't start"), qsTr("Restart this computer, and try once more. Your files are all still here.")] : [qsTr("One moment"), qsTr("Miracle Drive is just starting.")]
        : !door.item ? ["", ""]
        : door.item.at === "in" && !door.item.isBack ? [qsTr("Your Drive, here too"), qsTr("Sign in once, and your folders show up in this list.\nYou choose what stays on this computer.")]
        : door.item.at === "in" ? [door.item.title, qsTr("Your Drive has signed this computer out.\nThe files on it are still here.")]
        : [door.item.title, door.item.about]

    Column {
        id: pane
        visible: !root.isIn && root.words[0] !== ""
        width: Math.min(640, root.width - 48)
        anchors.horizontalCenter: parent.horizontalCenter
        // In the middle, and the sign stays in its place when there is less below it than at first.
        y: Math.max(24, Math.round((root.view.height - 44 - Math.max(height, 564)) / 2))

        Item {
            id: sign
            // Where there is little room, what has to be typed or read by a phone counts more.
            readonly property int size: root.view.height < (pane.width < 560 ? 780 : 624) ? 72 : 104
            width: parent.width
            height: size + 26
            // By day the ground is light, and that one would lie on it like dirt.
            Shadow { under: icon; opacity: Look.day ? 0.25 : 0.8 }
            Image {
                id: icon
                anchors.horizontalCenter: parent.horizontalCenter
                width: sign.size
                height: sign.size
                sourceSize: Qt.size(288, 288)
                mipmap: true
                source: "../../miracle/art/icons/drive.png"
            }
        }
        Text {
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            wrapMode: Text.Wrap
            textFormat: Text.PlainText
            text: root.words[0]
            color: Look.ink
            font { family: Look.words; pixelSize: 26; weight: Font.DemiBold }
        }
        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            width: Math.min(400, parent.width)
            topPadding: 8
            horizontalAlignment: Text.AlignHCenter
            wrapMode: Text.Wrap
            textFormat: Text.PlainText
            text: root.words[1]
            color: Look.quiet
            lineHeight: 1.25
            font { family: Look.words; pixelSize: 15 }
        }
        Item { visible: door.active; width: 1; height: 26 }
        Loader {
            id: door
            // Next to the code the fields are narrower too, and nothing has to be read across all of it.
            readonly property bool isNarrow: item !== null && ["new", "where"].includes(item.at)
            active: root.isShut
            visible: active
            anchors.horizontalCenter: parent.horizontalCenter
            width: Math.min(door.isNarrow ? 460 : 640, parent.width)
            sourceComponent: DriveDoor {}
        }
    }

    // --- what stays on this computer ---------------------------------------------------------------
    DriveRoom {
        id: room
        visible: root.isIn
        width: Math.min(680, root.width - 66)
        anchors.horizontalCenter: parent.horizontalCenter
        y: 24
    }
}
