// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Backdrop: the wallpaper "Edge of the world", which follows the sun
// =============================================================================
// Three layers, drawn beforehand by art/source/draw-wallpaper.py:
//
//   the night    a picture for every hour, fading from one to the next
//   the day      the same, laid over it as the real sun comes up
//   the sun      turned around the world's centre, a tiny step every minute
//
// and the time scale over it, but only when no window is in the way.
//
// It is only pictures: no video and nothing the graphics chip has to work out
// again and again, so between two minutes it costs nothing at all.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Wayland

PanelWindow {
    id: root

    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    exclusionMode: ExclusionMode.Ignore
    color: Look.space

    WlrLayershell.namespace: "miracle-backdrop"
    WlrLayershell.layer: WlrLayer.Background

    readonly property bool clear: !ToplevelManager.toplevels.values.some(w => !w.minimized)

    // Two pictures of the same world an hour apart, the later one see-through.
    // Even hours are always the lower picture and odd hours always the upper,
    // so a picture is only ever swapped while it can't be seen.
    component World: Item {
        id: world

        property string kind

        readonly property int hour: Math.floor(Sun.hours)
        readonly property real part: Sun.hours - world.hour
        readonly property bool even: world.hour % 2 === 0

        function file(hour: int): string {
            return "art/wallpaper/" + world.kind + "-" + String(hour % 24).padStart(2, "0") + ".jpg";
        }

        Image {
            anchors.fill: parent
            source: world.file(world.even ? world.hour : world.hour + 1)
            asynchronous: true
            retainWhileLoading: true
        }
        Image {
            anchors.fill: parent
            source: world.file(world.even ? world.hour + 1 : world.hour)
            asynchronous: true
            retainWhileLoading: true
            opacity: world.even ? world.part : 1 - world.part
        }
    }

    // The picture is 16 by 10. On any other screen its edges fall outside.
    Item {
        id: scene

        readonly property real unit: Math.max(root.width / 1.6, root.height)

        width: scene.unit * 1.6
        height: scene.unit
        anchors.centerIn: parent

        World {
            anchors.fill: parent
            kind: "night"
        }

        Loader {
            anchors.fill: parent
            active: Sun.daylight > 0
            opacity: Sun.daylight
            sourceComponent: World { kind: "day" }
        }

        // At noon the sun is straight above the world's centre. The numbers are
        // the ones in draw-wallpaper.py.
        Item {
            id: centre

            readonly property real degrees: (Sun.hours - 12) * 1.95

            x: scene.unit * 0.80
            y: scene.unit * 2.62

            Item {
                rotation: centre.degrees
                // Round midnight it goes out on the right and comes in on the
                // left, so there it fades.
                opacity: Math.min(1, (23.4 - Math.abs(centre.degrees)) / 2)

                Image {
                    source: "art/wallpaper/sun.png"
                    width: scene.unit * 1400 / 1500
                    height: width
                    x: -width / 2
                    y: -scene.unit * 2 - height / 2
                    asynchronous: true
                    smooth: true
                }
            }

            TimeScale {
                unit: scene.unit / 900
                degrees: centre.degrees
                opacity: root.clear ? 1 : 0
                visible: opacity > 0

                Behavior on opacity {
                    NumberAnimation {
                        duration: Look.glide
                        easing.type: Easing.BezierSpline
                        easing.bezierCurve: Look.glideCurve
                    }
                }
            }
        }
    }
}
