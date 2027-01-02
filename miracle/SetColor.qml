// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetColor: the page "Color and look"
// =============================================================================
import QtQuick

SettingPage {
    id: root

    title: qsTr("This is how it looks")
    about: qsTr("It changes while you choose.")
    note: qsTr("The whole desktop follows, and so does the star when your computer starts.")
    picture: MiniDesk {}

    // The star at the start only hears about it once you have chosen.
    readonly property string accent: Desk.accent
    onAccentChanged: tell.restart()
    Timer { id: tell; interval: 1500; onTriggered: Desk.tellStart() }
    Component.onDestruction: if (tell.running) Desk.tellStart()

    SettingWords { text: qsTr("Accent color"); first: true }
    Item {
        width: parent.width
        height: dots.height * dots.scale
        ColorDots { id: dots; x: 6; scale: Math.min(1, (parent.width - 12) / width); transformOrigin: Item.TopLeft }
    }

    SettingWords { text: qsTr("Light or dark") }
    SettingParts {
        options: [["sun", qsTr("Follows the sun")], ["light", qsTr("Always light")], ["dark", qsTr("Always dark")]]
        chosen: Desk.look
        onUse: key => Desk.set("look", key)
    }

    SettingWords { text: qsTr("Wallpaper of %1").arg(Projects.current.name); textFormat: Text.PlainText }
    Row {
        id: walls
        spacing: 16
        readonly property var all: [
            { key: "edge", name: qsTr("Edge of the world"), about: qsTr("The sun moves with your day."), picture: "edge-kind" },
            { key: "clouds", name: qsTr("Above the clouds"), about: qsTr("Light by day, and the moon at night."), picture: "clouds-evening" },
            { key: "silk", name: qsTr("Folded silk"), about: qsTr("Light by day, dark at night."), picture: "silk-night" }
        ]
        Repeater {
            model: walls.all
            Item {
                id: one
                required property var modelData
                readonly property bool on: Projects.current.wall === one.modelData.key
                width: (root.room - 32) / 3
                height: Math.round(width / 1.7)
                Accessible.role: Accessible.RadioButton
                Accessible.name: one.modelData.name
                Accessible.checked: one.on
                Accessible.onPressAction: Projects.setWall(Projects.current.key, one.modelData.key)
                Rounded {
                    anchors.fill: parent
                    radius: 12
                    Image { anchors.fill: parent; source: "art/wallpaper/" + one.modelData.picture + ".jpg"; sourceSize: Qt.size(480, 300); fillMode: Image.PreserveAspectCrop; asynchronous: true }
                }
                Rectangle {
                    anchors { fill: parent; margins: one.on ? -3 : 0 }
                    radius: one.on ? 15 : 12
                    color: "transparent"
                    border { width: one.on ? 3 : 1; color: one.on ? Look.accent : hover.hovered ? Look.ink : Look.sheetEdge }
                }
                HoverHandler { id: hover }
                Tap { onTapped: Projects.setWall(Projects.current.key, one.modelData.key) }
            }
        }
    }
    Text {
        readonly property var wall: walls.all.find(one => one.key === Projects.current.wall)
        topPadding: 12
        bottomPadding: 20
        width: parent.width
        wrapMode: Text.Wrap
        text: wall.name + ". " + wall.about
        color: Look.quiet
        font { family: Look.words; pixelSize: Look.text }
    }
    SettingSwitch {
        title: qsTr("Fine time scale")
        about: qsTr("The hours of the day, on an empty desktop")
        on: Desk.saved.hours !== false
        onUse: Desk.set("hours", !on)
    }
}
