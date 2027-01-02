// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Wallpaper: what is behind everything. It follows the sun.
// =============================================================================
// "Edge of the world" is three layers, drawn beforehand by
// art/source/draw-wallpaper.py:
//
//   the night    a picture for every hour, fading from one to the next
//   the day      the same, laid over it as the real sun comes up
//   the sun      turned around the world's centre, a tiny step every minute
//
// and the time scale over it, but only when no window is in the way.
//
// "Clouds" and "silk", for projects that want something else, are a picture for
// the night and one for the day. Clouds have one for the evening as well.
//
// It is only pictures: no video and nothing the graphics chip has to work out
// again and again, so between two minutes it costs nothing at all.
//
// They are large and take a moment to load. When somebody goes to another project, its
// wallpaper is seen once all of it is there, and until then the one before stays.
// =============================================================================
import QtQuick

import Quickshell

Item {
    id: root

    property string wall: "edge"
    property bool clear: false
    property string seen: ""        // the one that is there already

    // In the meantime somebody can be in the next project already.
    function settle(wall: string): void {
        if (wall === root.wall)
            root.seen = wall;
    }

    clip: true

    component Picture: Image {
        readonly property bool isHere: opacity === 0 || status === Image.Ready || status === Image.Error

        asynchronous: true
    }

    Repeater {
        model: ScriptModel { values: ["", root.wall].includes(root.seen) ? [root.wall] : [root.seen, root.wall] }

        Loader {
            id: one

            required property string modelData
            readonly property bool isHere: item?.isHere ?? false

            anchors.fill: parent
            visible: false
            sourceComponent: one.modelData === "edge" ? edge : sheets
            onIsHereChanged: {
                if (!one.isHere)
                    return;
                one.visible = true;
                Qt.callLater(root.settle, one.modelData);
            }

            Component {
                id: sheets

                Item {
                    readonly property bool isHere: night.isHere && evening.isHere && day.isHere
                    readonly property bool isClouds: one.modelData === "clouds"

                    component Sheet: Picture {
                        anchors.fill: parent
                        fillMode: Image.PreserveAspectCrop
                        visible: opacity > 0
                    }

                    // How much of each is seen, from the night to the day.
                    Sheet { id: night; source: "art/wallpaper/" + one.modelData + "-night.jpg" }
                    Sheet { id: evening; source: parent.isClouds ? "art/wallpaper/clouds-evening.jpg" : ""; opacity: parent.isClouds ? Math.min(1, Sun.daylight * 2) : 0 }
                    Sheet { id: day; source: "art/wallpaper/" + one.modelData + "-day.jpg"; opacity: parent.isClouds ? Math.max(0, Sun.daylight * 2 - 1) : Sun.daylight }
                }
            }
        }
    }

    Component {
        id: edge

        Item {
            readonly property bool isHere: night.isHere && (!day.active || (day.item?.isHere ?? false)) && sun.isHere

            // Two pictures of the same world an hour apart, the later one see-through.
            // Even hours are always the lower picture and odd hours always the upper,
            // so a picture is only ever swapped while it can't be seen.
            component World: Item {
                id: world

                property string kind

                readonly property bool isHere: lower.isHere && upper.isHere
                readonly property int hour: Math.floor(Sun.hours)
                readonly property real part: Sun.hours - world.hour
                readonly property bool even: world.hour % 2 === 0

                function file(hour: int): string {
                    return "art/wallpaper/" + world.kind + "-" + String(hour % 24).padStart(2, "0") + ".jpg";
                }

                Picture {
                    id: lower
                    anchors.fill: parent
                    source: world.file(world.even ? world.hour : world.hour + 1)
                    retainWhileLoading: true
                }
                Picture {
                    id: upper
                    anchors.fill: parent
                    source: world.file(world.even ? world.hour + 1 : world.hour)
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
                    id: night
                    anchors.fill: parent
                    kind: "night"
                }

                Loader {
                    id: day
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

                        Picture {
                            id: sun
                            source: "art/wallpaper/sun.png"
                            width: scene.unit * 1400 / 1500
                            height: width
                            x: -width / 2
                            y: -scene.unit * 2 - height / 2
                            smooth: true
                        }
                    }

                    TimeScale {
                        unit: scene.unit / 900
                        degrees: centre.degrees
                        opacity: root.clear && Desk.saved.hours !== false ? 1 : 0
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
    }
}
