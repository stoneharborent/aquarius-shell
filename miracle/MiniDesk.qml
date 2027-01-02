// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// MiniDesk: your own desktop, small, the way it looks right now
// =============================================================================
// Everything in it takes its color from the same place as the real one, so it
// changes while you choose. Drawn on 1440 by 900 and made smaller.
// =============================================================================
import QtQuick

Item {
    id: root

    property string wall: Projects.current ? Projects.current.wall : "edge"
    // Bigger windows, for a bigger size of everything.
    property real size: 1

    clip: true
    Wallpaper { anchors.fill: parent; wall: root.wall }

    Item {
        width: 1440
        height: 900
        scale: root.width / 1440
        transformOrigin: Item.TopLeft

        Rectangle {
            width: parent.width
            height: 48 * root.size
            color: Look.bar
            Item {
                width: parent.width / root.size
                height: 48
                scale: root.size
                transformOrigin: Item.TopLeft
                Mark { x: 16; anchors.verticalCenter: parent.verticalCenter; size: 24 }
                Rectangle { x: 52; y: 8; width: 126; height: 32; radius: 10; color: Look.pill; Rectangle { x: 14; y: 13; width: 7; height: 7; radius: 4; color: Look.accent } Rectangle { x: 30; y: 13; width: 72; height: 7; radius: 3; color: Look.ink } }
                Row {
                    x: 196
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 9
                    Repeater {
                        model: ProjectApps.items.slice(0, 6)
                        AppPicture { required property var modelData; width: 34; height: 34; source: modelData.picture; name: modelData.name }
                    }
                }
                Row {
                    anchors { right: parent.right; rightMargin: 16; verticalCenter: parent.verticalCenter }
                    spacing: 17
                    Repeater { model: ["search", "wifi", "sound", "bell"]; Glyph { required property string modelData; name: modelData; line: 2.4 } }
                    Rectangle { anchors.verticalCenter: parent.verticalCenter; width: 74; height: 8; radius: 4; color: Look.ink }
                }
            }
        }

        component Pane: Rectangle {
            id: pane
            property string word: ""
            radius: 14
            color: Look.ground
            border { width: 2; color: Look.sheetEdge }
            Rectangle { x: 24; y: 24; width: 90 * root.size; height: 9; radius: 4; color: Look.ink }
            Rectangle { x: 150 * root.size; y: 12; width: 92 * root.size; height: 32; radius: 10; color: Look.chosen; Rectangle { anchors.centerIn: parent; width: parent.width * 0.55; height: 8; radius: 4; color: Look.chosenInk } }
        }
        Pane {
            x: 10; y: 58 + 48 * (root.size - 1); width: 930; height: 890 - y
            Image { x: 24; y: 62; width: 620; height: 350; source: "art/wallpaper/clouds-day.jpg"; sourceSize: Qt.size(320, 200); fillMode: Image.PreserveAspectCrop }
            Repeater {
                model: 3
                Column {
                    required property int index
                    x: 676; y: 90 + index * 100; spacing: 18
                    Rectangle { width: 84; height: 9; radius: 4; color: Look.quiet }
                    Rectangle { width: 226; height: 8; radius: 4; color: Look.field; Rectangle { width: [150, 96, 180][index]; height: 8; radius: 4; color: Look.accent } }
                }
            }
            Repeater {
                model: [[24, 470, 300, 0.9], [332, 470, 230, 0.9], [570, 470, 320, 0.9], [24, 566, 420, 0.32], [452, 566, 260, 0.32], [24, 662, 640, 0.18]]
                Rectangle { required property var modelData; x: modelData[0]; y: modelData[1]; width: modelData[2]; height: 82; radius: 10; color: Qt.alpha(Look.chosen, modelData[3] * 0.75) }
            }
        }
        Pane {
            x: 950; y: 58 + 48 * (root.size - 1); width: 480; height: 411 - 48 * (root.size - 1)
            Column {
                x: 40; y: 80; spacing: 20 * root.size
                Repeater { model: [330, 290, 0, 180, 240, 0, 350, 210].slice(0, Math.floor(9 / root.size)); Rectangle { required property int modelData; width: Math.min(400, modelData * root.size); height: 9 * root.size; radius: 4; color: Look.quiet } }
            }
        }
        Pane {
            x: 950; y: 479; width: 480; height: 411
            Grid {
                x: 20; y: 66; columns: 3; spacing: 14
                Repeater {
                    model: ["clouds-day", "silk-day", "clouds-evening", "clouds-night", "edge-kind", "silk-night"]
                    Image { required property string modelData; width: 137; height: 86; source: "art/wallpaper/" + modelData + ".jpg"; sourceSize: Qt.size(137, 86); fillMode: Image.PreserveAspectCrop }
                }
            }
        }
    }
}
