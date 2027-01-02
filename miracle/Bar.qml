// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Bar: the one bar on top, with the project first
// =============================================================================
// From the left: the mark with Restart and Shut down, the project's name, that project's apps, a plus for
// any other app. On the right: search, Wi-Fi, sound, battery, notifications,
// and the time.
//
// THE GLASS
//   The bar is see-through, and only ever has the sky of the wallpaper behind
//   it, which is smooth already. So it does not ask the window engine for blur:
//   nobody would see it, and the engine would pay for it at every change.
//   Panels that open over windows are another matter.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Wayland

import "notch.js" as Notch

PanelWindow {
    id: root

    anchors {
        top: true
        left: true
        right: true
    }
    implicitHeight: Look.barHeight
    color: "transparent"

    // Every screen has its own project, and a bar to go with it.
    readonly property var whose: Projects.whose(root.screen)

    WlrLayershell.namespace: "miracle-bar"
    // A film on the whole screen hides the bar, but not what can't wait.
    WlrLayershell.layer: Notices.urgent && Projects.isCovered(root.screen) ? WlrLayer.Overlay : WlrLayer.Top

    Rectangle {
        anchors.fill: parent
        color: Look.bar

        Behavior on color { ColorAnimation { duration: Look.glide } }

        Rectangle {
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            height: 1
            color: Look.barEdge
        }
    }

    // For whoever can't hear it. Chosen in Settings.
    Rectangle {
        id: light
        anchors.fill: parent
        color: Look.chosen
        opacity: 0
        visible: opacity > 0
        SequentialAnimation on opacity {
            id: blink
            running: false
            loops: 2
            NumberAnimation { to: 0.85; duration: 120 }
            NumberAnimation { to: 0; duration: 380 }
        }
        Connections {
            target: Notices
            enabled: Desk.saved.flash === true
            function onArrived(): void { blink.restart(); }
        }
    }

    Row {
        id: left

        anchors.left: parent.left
        anchors.leftMargin: Look.barPadding
        anchors.verticalCenter: parent.verticalCenter
        spacing: 12

        Mark {
            id: star

            readonly property bool open: Panels.open === "star" && Panels.screen === root.screen
            function use(): void {
                Panels.toggle("star", root.screen);
            }

            anchors.verticalCenter: parent.verticalCenter
            Accessible.role: Accessible.Button
            Accessible.name: qsTr("Restart or shut down")
            Accessible.onPressAction: star.use()

            Rectangle {
                z: -1
                anchors.centerIn: parent
                width: Look.tile
                height: Look.tile
                radius: Look.tileRadius
                color: star.open ? Look.opened : "transparent"
                border.width: star.open ? 1 : 0
                border.color: Look.openedEdge
            }
            // Up to the corner of the screen, where the hand stops by itself.
            Item {
                x: -Look.barPadding
                anchors.verticalCenter: parent.verticalCenter
                width: Look.barPadding + parent.width + 10
                height: Look.barHeight
                Tap { onTapped: star.use() }
            }
        }

        Rectangle {
            id: pill

            readonly property bool open: Panels.open === "wall" && Panels.screen === root.screen
            // Its picture is taken first, for its card on the wall.
            function use(): void {
                if (pill.open)
                    Panels.part = "back";
                else
                    snapshot.take(() => Panels.toggle("wall", root.screen));
            }

            width: project.width + 24
            height: Look.tile
            radius: Look.tileRadius
            color: pill.open ? Look.opened : Look.pill
            border.width: 1
            border.color: pill.open ? Look.openedEdge : Look.pillEdge

            Accessible.role: Accessible.Button
            Accessible.name: qsTr("Project: %1").arg(root.whose.name)
            Accessible.onPressAction: pill.use()
            Tap { onTapped: pill.use() }

            Row {
                id: project

                x: 13
                anchors.verticalCenter: parent.verticalCenter
                spacing: 9

                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    width: 8
                    height: 8
                    radius: 4
                    color: Look.accent
                }
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    width: Math.min(implicitWidth, 220)
                    elide: Text.ElideRight
                    text: root.whose.name
                    color: Look.ink
                    font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                }
                Glyph {
                    anchors.verticalCenter: parent.verticalCenter
                    name: "down"
                    size: 14
                }
            }
        }

        Row {
            id: apps
            leftPadding: 4
            spacing: Look.tileGap

            Repeater {
                model: ProjectApps.itemsOf(root.whose)

                Item {
                    id: place
                    required property var modelData
                    required property int index
                    width: Look.tile + (place.index === root.skip.at ? root.skip.by : 0)
                    height: Look.tile
                    AppTile { anchors.right: parent.right; app: place.modelData }
                }
            }

            Item {
                id: last
                width: Look.tile + (ProjectApps.itemsOf(root.whose).length === root.skip.at ? root.skip.by : 0)
                height: Look.tile
                Rectangle {
                    id: plus

                    anchors.right: parent.right

                    readonly property bool open: Panels.open === "plus" && Panels.screen === root.screen
                    function use(): void {
                        Panels.toggle("plus", root.screen);
                    }

                    width: Look.tile
                    height: Look.tile
                    radius: Look.tileRadius
                    color: plus.open ? Look.opened : "transparent"
                    border.width: plus.open ? 1 : 0
                    border.color: Look.openedEdge

                    Accessible.role: Accessible.Button
                    Accessible.name: qsTr("Open another app")
                    Accessible.onPressAction: plus.use()

                    Glyph { anchors.centerIn: parent; name: "plus" }
                    Tap { onTapped: plus.use() }
                }
            }
        }
    }

    Snapshot {
        id: snapshot
        // Below the bar's own window, so it is never seen.
        y: Look.barHeight + 10
        source: root.screen
    }

    LazyLoader {
        active: Panels.shown === "wall" && Panels.screen === root.screen
        Wall { screen: root.screen }
    }

    // What the panels hang from.
    readonly property real firstTile: left.x + apps.x + apps.leftPadding
    readonly property real plusLeft: left.x + apps.x + last.x + plus.x
    // On a MacBook with a notch no icon stands under it.
    readonly property var skip: Notch.skip(notch.notch, root.firstTile, Look.tile + Look.tileGap, Look.tile, 10)

    LazyLoader {
        active: Panels.shown === "star" && Panels.screen === root.screen
        StarMenu { screen: root.screen }
    }

    LazyLoader {
        active: Panels.shown === "plus" && Panels.screen === root.screen
        PlusList {
            screen: root.screen
            from: root.plusLeft
            firstTile: root.firstTile
            skip: root.skip
        }
    }

    LazyLoader {
        active: Panels.shown === "search" && Panels.screen === root.screen
        Search { screen: root.screen }
    }

    LazyLoader {
        active: Panels.shown === "quick" && Panels.screen === root.screen
        QuickPanel { screen: root.screen }
    }

    // Taken down a moment after it has faded.
    LazyLoader {
        active: Levels.showing
        LevelEdge { screen: root.screen }
    }

    LazyLoader {
        active: Panels.shown === "notices" && Panels.screen === root.screen
        NoticeList { screen: root.screen }
    }

    LazyLoader {
        active: Panels.shown === "shot" && Panels.screen === root.screen
        ShotPanel { screen: root.screen }
    }

    LazyLoader {
        active: FileAsk.shown && FileAsk.screen === root.screen
        FilePanel { screen: root.screen }
    }

    LazyLoader {
        active: First.shown
        FirstStart { screen: root.screen }
    }

    LazyLoader {
        active: Ask.shown
        Question { screen: root.screen }
    }

    // Over the others.
    NotchPiece {
        id: notch
        z: 1
        screen: root.screen
        from: left.x + left.width
        to: right.x
    }

    Row {
        id: right

        anchors.right: parent.right
        anchors.rightMargin: Look.barPadding
        anchors.verticalCenter: parent.verticalCenter
        spacing: Look.glyphGap

        NoticePill {
            anchors.verticalCenter: parent.verticalCenter
            // Never under the notch, nor over the icons.
            room: Math.min(460, root.width * 0.36, !notch.notch ? 460
                : root.width - right.anchors.rightMargin - (right.width - width) - 14 - Math.max(left.x + left.width, notch.notch.x + notch.notch.width))
            elsewhere: notch.on
        }
        // After the notification, so that Stop stays where it is when one arrives.
        RecordPill { anchors.verticalCenter: parent.verticalCenter; elsewhere: notch.on }
        BarButton {
            panel: "search"
            label: qsTr("Search")
            screen: root.screen
            Glyph { anchors.verticalCenter: parent.verticalCenter; name: "search" }
        }
        BarButton {
            panel: "quick"
            label: qsTr("Quick controls")
            screen: root.screen
            StatusWifi { anchors.verticalCenter: parent.verticalCenter }
            StatusSound { anchors.verticalCenter: parent.verticalCenter }
            StatusBattery { anchors.verticalCenter: parent.verticalCenter }
        }
        BarButton {
            panel: "notices"
            label: qsTr("Notifications")
            screen: root.screen
            Glyph { anchors.verticalCenter: parent.verticalCenter; name: Notices.quiet ? "moon" : "bell" }
        }

        Text {
            anchors.verticalCenter: parent.verticalCenter
            text: Qt.formatDateTime(Sun.now, "ddd h:mm AP")
            color: Look.ink
            font { family: Look.numbers; pixelSize: Look.text; weight: Font.Medium; features: ({ "tnum": 1 }) }
        }
    }
}
