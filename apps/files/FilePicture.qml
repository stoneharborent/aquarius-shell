// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FilePicture: what is in a file: a clip, a photo, the first page, or a drawing
// =============================================================================
// `file` is what folders.js makes of it. It asks for its picture and its length
// only while it can be seen. What is only in Miracle Drive is less clear than what is on
// this computer, and a badge in its corner says so.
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
    // The drawing of something that has no picture.
    property color ink: root.file.folder ? Look.accent : Look.quiet
    // The length in its corner. Not in a list, that has a column for it.
    property bool badge: true
    // 1 for a place where somebody wants to see all of it.
    property real clear: Plan.seenOf(root.file, root.mark)
    readonly property var mark: Worker.markOf(root.file)
    readonly property var sign: root.badge ? Plan.signFor(root.mark) : null
    // The address of a sharp one, for a place that is wider than the small ones are.
    property string large: ""
    property string broken: ""

    readonly property var fact: root.file.writing ? Worker.nothing : Worker.fact(root.file.path)
    readonly property alias seen: picture.visible
    // How wide it is for its height. A drawing takes the room of a photo.
    property real shape: 1.6
    // The sharp one of the same picture is a hair narrower or wider: nothing moves for that.
    function shapeTo(shape: real): void {
        if (Math.abs(shape / root.shape - 1) > 0.01)
            root.shape = shape;
    }
    readonly property bool sharp: root.large !== "" && root.large !== root.broken
    // How wide it can become. That decides which one is read, before its shape is known.
    property real room: root.width
    readonly property real points: root.room * Screen.devicePixelRatio

    // Once for every version of the file.
    readonly property string which: [root.file.path, root.file.changed, root.file.writing, root.file.away].join("\n")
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
        Rectangle { anchors.fill: parent; color: root.lit ? Look.lit : Look.field; opacity: picture.visible ? root.clear : 1 }
        // While the picture is only being read there is nothing to see yet, and not the
        // sign: else every row that comes into view blinks.
        Timer { id: reads; interval: 200; running: picture.status === Image.Loading }
        Glyph {
            anchors.centerIn: parent
            visible: !picture.visible && !reads.running
            size: root.glyph
            line: 1.4
            name: Plan.glyphOf(root.file)
            color: root.ink
            opacity: root.clear
        }
        Image {
            id: picture
            opacity: root.clear
            anchors.fill: parent
            // The one before stays for a moment, when this place gets another file.
            retainWhileLoading: true
            visible: status === Image.Ready || reads.running && paintedHeight > 0
            onStatusChanged: {
                if (status === Image.Error && String(source) === root.large)
                    root.broken = root.large;
                else if (status !== Image.Loading)
                    root.shapeTo(status === Image.Ready && implicitHeight > 0 ? implicitWidth / implicitHeight : 1.6);
            }
            source: root.file.writing || root.room === 0 ? "" : root.sharp ? root.large : Worker.pictureOf(root.file.path)
            sourceSize.width: root.points > 560 ? 1024 : root.points > 190 ? 512 : 256
            asynchronous: true
            autoTransform: true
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
    Loader {
        active: root.sign !== null
        anchors { right: parent.right; top: parent.top; margins: 6 }
        sourceComponent: Rectangle {
            readonly property var sign: root.sign || { glyph: "", part: -1, warns: false }
            width: 26
            height: 26
            radius: 13
            color: Qt.alpha(Look.space, 0.76)
            Ring {
                visible: parent.sign.part >= 0
                size: 26
                line: 2.6
                radius: 10.8
                part: parent.sign.part
                track: Qt.alpha(Look.wallInk, 0.24)
            }
            Glyph { anchors.centerIn: parent; size: 16; line: 2.1; name: parent.sign.glyph; color: parent.sign.warns ? Look.recording : Look.wallInk }
        }
    }
}
