// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Stars: the sky of the first start comes alive
// =============================================================================
// The stars in the picture stand still. These lie over it: some of them twinkle,
// each at its own pace, and now and then one falls. Whoever asked for less
// motion gets the picture alone.
//
// Only for the first start. The wallpaper stands still between two minutes, so
// that it costs no battery.
// =============================================================================
import QtQuick

Item {
    id: root

    property bool playing: true

    // The same world as in Wallpaper.qml: 16 by 10, its edges outside the screen.
    readonly property real unit: Math.max(root.width / 1.6, root.height)
    readonly property real startX: (root.width - root.unit * 1.6) / 2
    readonly property real startY: (root.height - root.unit) / 2
    // How far a place is above the edge of the world, 1 being the height of the picture.
    function above(x: real, y: real): real {
        return Math.hypot(x - 0.8, y - 2.62) - 2;
    }

    clip: true

    Repeater {
        model: 90

        Image {
            id: star

            // More of them high up, none in the glow along the edge.
            readonly property real across: Math.random() * 1.6
            readonly property real down: Math.pow(Math.random(), 1.5) * 0.62
            readonly property real high: root.above(star.across, star.down)
            readonly property real bright: Math.min(1, star.high * 3) * (0.35 + 0.65 * Math.pow(Math.random(), 2))
            // Most are small. Every so often there is a big one.
            readonly property real size: 5 + 11 * Math.pow(Math.random(), 4)
            readonly property int pace: 900 + Math.random() * 2600

            visible: star.high > 0.08
            x: root.startX + star.across * root.unit - width / 2
            y: root.startY + star.down * root.unit - height / 2
            width: star.size
            height: star.size
            sourceSize: Qt.size(32, 32)
            source: "art/star.png"
            opacity: 0

            SequentialAnimation on opacity {
                running: root.playing && star.visible
                loops: Animation.Infinite
                PauseAnimation { duration: Math.random() * 3000 }
                NumberAnimation { to: star.bright; duration: star.pace; easing.type: Easing.InOutSine }
                NumberAnimation { to: star.bright * 0.15; duration: star.pace * 1.3; easing.type: Easing.InOutSine }
            }
        }
    }

    // --- the one that falls ------------------------------------------------------------
    Timer {
        id: next
        interval: 1800
        running: root.playing
        onTriggered: {
            const right = Math.random() < 0.5;
            // Beside the question, not through it.
            fall.fromX = root.width * (right ? 0.62 + Math.random() * 0.2 : 0.18 + Math.random() * 0.2);
            fall.fromY = root.height * (0.03 + Math.random() * 0.2);
            fall.turn = right ? 18 + Math.random() * 16 : 162 - Math.random() * 16;
            fall.far = root.unit * (0.26 + Math.random() * 0.16);
            falling.restart();
            next.interval = 4000 + Math.random() * 6000;
            next.restart();
        }
    }
    Item {
        id: fall

        property real fromX: 0
        property real fromY: 0
        property real turn: 0
        property real far: 0
        property real gone: 0

        x: fall.fromX
        y: fall.fromY
        rotation: fall.turn
        visible: falling.running

        // Its tail grows as it comes, and burns out with it.
        Rectangle {
            id: tail
            x: fall.gone * fall.far - width
            y: -1
            width: Math.min(fall.gone * fall.far, root.unit * 0.16)
            height: 2
            radius: 1
            opacity: Math.min(1, fall.gone * 6) * Math.min(1, (1 - fall.gone) * 2.2)
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0; color: Qt.alpha(Look.wallInk, 0) }
                GradientStop { position: 1; color: Look.wallInk }
            }
            Image {
                anchors { horizontalCenter: parent.right; verticalCenter: parent.verticalCenter }
                width: 14
                height: 14
                source: "art/star.png"
            }
        }
        NumberAnimation {
            id: falling
            target: fall
            property: "gone"
            from: 0
            to: 1
            duration: 1100
            easing.type: Easing.OutQuad
        }
    }
}
