// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FileTile: one file or folder, with a picture of what is in it
// =============================================================================
import QtQuick

Item {
    id: root

    required property var file          // { path, name, folder, kind }
    property int high: 88
    property bool on: false
    property bool here: false           // where the arrow keys are

    readonly property var fact: FileAsk.facts[root.file.path] || ({ picture: "", seconds: 0 })
    readonly property alias dragged: drag.active

    signal use()
    signal sure()

    height: root.high + 28

    Accessible.role: Accessible.ListItem
    Accessible.name: name.text
    Accessible.selected: root.on
    Accessible.onPressAction: root.use()

    Rounded {
        width: parent.width
        height: root.high
        radius: 9
        Rectangle { anchors.fill: parent; color: hover.hovered ? Look.lit : Look.field }
        Glyph {
            anchors.centerIn: parent
            visible: picture.status !== Image.Ready
            size: 30
            name: ({ folder: "folder", video: "video", image: "photo", audio: "sound" })[root.file.kind] || "page"
            color: root.file.folder ? Look.accent : Look.quiet
        }
        Image {
            id: picture
            anchors.fill: parent
            source: root.fact.picture ? "file://" + root.fact.picture.split("/").map(encodeURIComponent).join("/") : ""
            sourceSize.width: 320
            asynchronous: true
            fillMode: Image.PreserveAspectCrop
            // The first lines of a page say more than its middle.
            verticalAlignment: root.file.kind === "other" ? Image.AlignTop : Image.AlignVCenter
        }
    }
    Rectangle {
        visible: root.on || root.here
        anchors { fill: parent; margins: -3; bottomMargin: 25 }
        radius: 12
        color: "transparent"
        border { width: root.on ? 3 : 2; color: root.on ? Look.accent : Look.ring }
    }
    Rectangle {
        visible: root.fact.seconds > 0
        anchors { right: parent.right; rightMargin: 6; bottom: name.top; bottomMargin: 13 }
        width: length.implicitWidth + 16
        height: 20
        radius: 6
        color: Qt.alpha(Look.space, 0.62)
        Text {
            id: length
            anchors.centerIn: parent
            readonly property int all: root.fact.seconds
            text: (all >= 3600 ? Math.floor(all / 3600) + ":" + String(Math.floor(all / 60) % 60).padStart(2, "0") : Math.floor(all / 60)) + ":" + String(all % 60).padStart(2, "0")
            color: Look.wallInk
            font { family: Look.numbers; pixelSize: 12; weight: Font.Medium }
        }
    }
    Text {
        id: name
        x: 2
        y: root.high + 7
        width: parent.width - 4
        elide: Text.ElideMiddle
        textFormat: Text.PlainText
        // Its picture and its length say what it is already.
        text: root.file.folder || root.file.kind === "other" ? root.file.name : root.file.name.replace(/(.)[.][A-Za-z0-9]{1,5}$/, "$1")
        color: Look.ink
        font { family: Look.words; pixelSize: Look.small; weight: root.on ? Font.DemiBold : Font.Medium }
    }
    HoverHandler { id: hover }
    Tap {
        enabled: !drag.active
        onTapped: (point, button) => {
            if (tapCount === 2 && !root.file.folder)
                root.sure();
            else if (tapCount === 1)
                root.use();
        }
    }
    // Pulled out, it goes wherever it is let go. What else is chosen comes along.
    DragHandler { id: drag; target: null; enabled: !root.file.folder }
}
