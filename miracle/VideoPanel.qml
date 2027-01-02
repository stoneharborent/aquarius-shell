// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// VideoPanel: the finished video, before it is made
// =============================================================================
// Shows exactly what will be in the file, with the layouts below it. Belongs to
// ShotPanel.qml. The layouts are those of Record, see record-plan.js.
// =============================================================================
import QtQuick

Rectangle {
    id: root

    property rect hole
    property size whole                 // the screen that `still` is a picture of
    property int room: 700              // how tall it may be

    readonly property var plan: Shots.planOf(Math.max(2, root.hole.width), Math.max(2, root.hole.height))
    readonly property var layouts: Shots.isTall
        ? [["split", qsTr("Split")], ["whole", qsTr("Whole")]]
        : [["classic", qsTr("Classic")], ["corner", qsTr("Corner left")], ["bubble", qsTr("Bubble")], ["bubble-top", qsTr("Bubble top")],
           ["big", qsTr("Big react")], ["square", qsTr("Square top")], ["beside", qsTr("Side by side")]]

    width: 396
    height: list.y + list.height + 16 + 66
    radius: Look.sheetRadius
    color: Look.asking                  // the edge of what you chose may run behind it
    border { width: 1; color: Look.sheetEdge }

    MouseArea { anchors.fill: parent; hoverEnabled: true }

    Text {
        id: title
        x: 22
        y: 16
        text: qsTr("Your video")
        color: Look.ink
        font { family: Look.words; pixelSize: 18; weight: Font.DemiBold }
    }
    // Only with more than one camera there is something to choose.
    Text {
        id: which
        visible: Shots.cameras.length > 1
        anchors { right: parent.right; rightMargin: 22; baseline: title.baseline }
        width: Math.min(implicitWidth, 200)
        elide: Text.ElideRight
        text: (Shots.cameras.find(one => one.name === Shots.lens) || { title: "" }).title
        color: Look.accent
        font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold }
        MouseArea { anchors.fill: parent; anchors.margins: -8; cursorShape: Qt.PointingHandCursor; onClicked: Shots.other() }
    }

    Rectangle {
        id: shape
        x: 20
        y: 52
        width: parent.width - 40
        height: 36
        radius: 13
        color: Look.field
        Repeater {
            model: [[false, qsTr("Wide, for YouTube")], [true, qsTr("Tall, for shorts")]]
            Rectangle {
                id: kind
                required property var modelData
                required property int index
                readonly property bool on: Shots.isTall === kind.modelData[0]
                x: 3 + kind.index * (shape.width - 6) / 2
                y: 3
                width: (shape.width - 6) / 2
                height: 30
                radius: 10
                color: kind.on ? Look.chosen : over.hovered ? Look.lit : "transparent"
                Accessible.role: Accessible.RadioButton
                Accessible.name: kind.modelData[1]
                Accessible.checked: kind.on
                Accessible.onPressAction: Shots.layout = kind.modelData[0] ? Shots.tall : Shots.wide
                Text {
                    anchors.centerIn: parent
                    text: kind.modelData[1]
                    color: kind.on ? Look.chosenInk : Look.ink
                    font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                }
                HoverHandler { id: over }
                Tap { onTapped: Shots.layout = kind.modelData[0] ? Shots.tall : Shots.wide }
            }
        }
    }

    // --- the video itself --------------------------------------------------------------
    Item {
        id: video

        // What is left between the choice above and the layouts below.
        readonly property real most: Math.max(120, root.room - 100 - 16 - list.height - 16 - 66)
        readonly property real k: Math.min((root.width - 40) / root.plan.canvas.width, video.most / root.plan.canvas.height)
        readonly property real unit: root.plan.screen.width * video.k / Math.max(1, root.hole.width)

        anchors.horizontalCenter: parent.horizontalCenter
        y: 100
        width: Math.round(root.plan.canvas.width * video.k)
        height: Math.round(root.plan.canvas.height * video.k)

        Rounded {
            anchors.fill: parent
            radius: 14
            Rectangle { anchors.fill: parent; color: Look.space }
            Item {
                x: Math.round(root.plan.screen.x * video.k)
                y: Math.round(root.plan.screen.y * video.k)
                width: Math.round(root.plan.screen.width * video.k)
                height: Math.round(root.plan.screen.height * video.k)
                clip: true
                Image {
                    // A picture of one window is all of it, one of the screen is more.
                    readonly property bool one: Shots.stillOf !== 0
                    x: one ? 0 : -root.hole.x * video.unit
                    y: one ? 0 : -root.hole.y * video.unit
                    width: one ? parent.width : root.whole.width * video.unit
                    height: one ? parent.height : root.whole.height * video.unit
                    source: Shots.still === "" ? "" : "file://" + Shots.still
                    cache: false
                    smooth: true
                    mipmap: true
                }
            }
            Item {
                id: you
                readonly property var at: root.plan.camera || { x: 0, y: 0, width: 2, height: 2, radius: 0, border: false }
                x: Math.round(at.x * video.k)
                y: Math.round(at.y * video.k)
                width: Math.round(at.width * video.k)
                height: Math.round(at.height * video.k)
                Rounded {
                    anchors.fill: parent
                    radius: you.at.radius * video.k
                    Rectangle { anchors.fill: parent; color: Look.behind }
                    Glyph {
                        anchors.centerIn: parent
                        visible: !seen.sees
                        size: Math.min(28, you.height * 0.5)
                        name: "you"
                        color: Look.wallQuiet
                    }
                    CameraView { id: seen; anchors.fill: parent }
                }
                Rectangle {
                    visible: you.at.border
                    anchors.fill: parent
                    radius: you.at.radius * video.k
                    color: "transparent"
                    border { width: 1; color: Look.knob }
                }
            }
        }
        Rectangle {
            anchors.fill: parent
            radius: 14
            color: "transparent"
            border { width: 1; color: Look.sheetEdge }
        }
        Rectangle {
            visible: Shots.looked && Shots.cameras.length === 0
            anchors.centerIn: parent
            width: none.width + 28
            height: 34
            radius: 12
            color: Look.asking
            Text {
                id: none
                anchors.centerIn: parent
                text: qsTr("There is no camera")
                color: Look.ink
                font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
            }
        }
    }

    Grid {
        id: list
        anchors.horizontalCenter: parent.horizontalCenter
        y: video.y + video.height + 18
        columns: 4
        columnSpacing: 14
        rowSpacing: 10
        horizontalItemAlignment: Grid.AlignHCenter
        Repeater {
            model: root.layouts
            LayoutButton {
                required property var modelData
                high: Shots.isTall ? 60 : 43
                layout: modelData[0]
                label: modelData[1]
                on: Shots.layout === modelData[0]
                onUse: Shots.layout = modelData[0]
            }
        }
    }

    Rectangle { x: 20; y: root.height - 66; width: root.width - 40; height: 1; color: Look.line }
    Text {
        x: 22
        y: root.height - 54
        text: qsTr("Keep both apart too")
        color: Look.ink
        font { family: Look.words; pixelSize: 15; weight: Font.Medium }
    }
    Text {
        x: 22
        y: root.height - 32
        text: qsTr("So you can change it later in Editor")
        color: Look.quiet
        font { family: Look.words; pixelSize: Look.small }
    }
    Switch {
        anchors { right: parent.right; rightMargin: 20 }
        y: root.height - 45
        label: qsTr("Keep both apart too")
        on: Shots.apart
        onUse: Shots.apart = !Shots.apart
    }
}
