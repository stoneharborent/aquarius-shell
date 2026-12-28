// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FilePicture: what is in a file: a clip, a photo, the first page, or a drawing
// =============================================================================
// `file` is what folders.js makes of it. It asks for its picture and its length
// only while it can be seen.
// =============================================================================
import QtQuick

import "../../miracle"
import "plan.js" as Plan

Item {
    id: root

    required property var file
    property int radius: 9
    property int glyph: 30
    property bool lit: false
    // The length in its corner. Not in a list, that has a column for it.
    property bool badge: true

    readonly property var fact: root.file.writing ? Worker.nothing : Worker.fact(root.file.path)
    readonly property alias seen: picture.visible

    // Once for every version of the file.
    readonly property string which: [root.file.path, root.file.changed, root.file.writing].join("\n")
    property var asked: null
    onWhichChanged: root.ask()
    Component.onCompleted: root.ask()
    Component.onDestruction: if (root.asked) Worker.forget(root.asked)
    function ask(): void {
        const before = root.asked;
        root.asked = Worker.want(root.file);
        if (before)
            Worker.forget(before);
    }

    Rounded {
        anchors.fill: parent
        radius: root.radius
        Rectangle { anchors.fill: parent; color: root.lit ? Look.lit : Look.field }
        // While the picture is only being read there is nothing to see yet, and not the
        // sign: else every row that comes into view blinks.
        Timer { id: reads; interval: 200; running: picture.status === Image.Loading }
        Glyph {
            anchors.centerIn: parent
            visible: !picture.visible && !reads.running
            size: root.glyph
            line: 1.4
            name: Plan.glyphOf(root.file)
            color: root.file.folder ? Look.accent : Look.quiet
        }
        Image {
            id: picture
            anchors.fill: parent
            visible: status === Image.Ready
            source: root.file.writing ? "" : Worker.pictureOf(root.file.path)
            sourceSize.width: root.width * Screen.devicePixelRatio > 190 ? 512 : 256
            asynchronous: true
            fillMode: Image.PreserveAspectCrop
            // The first lines of a page say more than its middle.
            verticalAlignment: ["video", "image"].includes(root.file.kind) ? Image.AlignVCenter : Image.AlignTop
        }
    }
    Rectangle {
        visible: root.badge && root.fact.seconds > 0
        anchors { right: parent.right; bottom: parent.bottom; margins: 6 }
        width: length.implicitWidth + 16
        height: 20
        radius: 6
        color: Qt.alpha(Look.space, 0.62)
        Text {
            id: length
            anchors.centerIn: parent
            text: Plan.lengthText(root.fact.seconds)
            color: Look.wallInk
            font { family: Look.numbers; pixelSize: 12; weight: Font.Medium }
        }
    }
}
