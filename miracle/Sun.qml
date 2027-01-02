// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Sun: what time it is, and whether it is light outside
// =============================================================================
// Everything that changes through the day (the clock, the wallpaper, light and
// dark) reads it from here, so it all changes together. The sums are in sun.js.
//
// MIRACLE_NOW=2026-06-12T18:40 stops the clock at that moment. It is there for
// taking pictures and trying out an evening at noon.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io

import "sun.js" as SunMath

Singleton {
    id: root

    readonly property string stoppedAt: Quickshell.env("MIRACLE_NOW") || ""
    readonly property date now: root.stoppedAt !== "" ? new Date(root.stoppedAt) : clock.date

    // The clock on the wall, in hours: 18.5 is half past six in the evening.
    readonly property real hours: root.now.getHours() + root.now.getMinutes() / 60

    property string zone: ""
    property string zones: ""
    readonly property var zonePlace: SunMath.placeOf(root.zone, root.zones)
    readonly property var place: Desk.place || root.zonePlace
        || SunMath.guess(root.now.getTimezoneOffset())

    readonly property real altitude: SunMath.altitude(root.now.getTime(), root.place[0], root.place[1])
    readonly property bool up: SunMath.isUp(root.altitude)
    readonly property real daylight: SunMath.daylight(root.altitude)

    SystemClock {
        id: clock
        precision: SystemClock.Minutes
    }

    FileView {
        id: table
        path: "/usr/share/zoneinfo/zone.tab"
        printErrors: false
        onLoaded: root.zones = table.text()
    }

    function look(): void { whichZone.running = true; }

    // Which time zone this is, asked again every hour in case of travelling.
    Process {
        id: whichZone
        command: ["readlink", "-f", "/etc/localtime"]
        stdout: StdioCollector {
            onStreamFinished: root.zone = SunMath.zoneOf(this.text)
        }
    }

    Timer {
        interval: 3600000
        repeat: true
        running: true
        triggeredOnStart: true
        onTriggered: whichZone.running = true
    }
}
