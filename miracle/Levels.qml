// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Levels: how loud, how bright, and the night light
// =============================================================================
// `flash` is set for a moment when a level changes by a key, so that it can be
// shown at the edge of the screen. Not when it changes because somebody moves a
// slider: they are looking at it already.
//
// The keys for the screen's brightness are handled by GNOME, unseen. Our little
// extension inside it (session/gnome) writes down in a file what it would have
// put on the screen, and that file is followed here.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io
import Quickshell.Services.Pipewire

Singleton {
    id: root

    // --- how loud --------------------------------------------------------------
    readonly property var audio: Pipewire.defaultAudioSink ? Pipewire.defaultAudioSink.audio : null
    readonly property bool hasSound: root.audio !== null
    readonly property bool muted: root.hasSound && root.audio.muted
    readonly property real sound: root.hasSound && !root.audio.muted ? root.audio.volume : 0
    function setSound(level: real): void {
        if (!root.hasSound)
            return;
        root.audio.volume = Math.max(0, Math.min(1, level));
        root.audio.muted = level <= 0;
    }
    // Without this Quickshell never fills in the volume.
    PwObjectTracker { objects: [Pipewire.defaultAudioSink] }

    // The first value arrives a little after the start, and isn't a change.
    property bool settled: false
    Timer { interval: 3000; running: true; onTriggered: root.settled = true }
    onAudioChanged: {
        root.settled = false;
        settling.restart();
    }
    Timer { id: settling; interval: 1000; onTriggered: root.settled = true }
    onSoundChanged: root.tell("sound")

    // --- how bright ------------------------------------------------------------
    property real light: 0
    property bool hasLight: false
    function setLight(level: real): void {
        // All the way down would be a black screen.
        root.light = Math.max(0.02, Math.min(1, level));
        if (!write.running)
            write.start();
    }
    Timer {
        id: write
        interval: 60
        onTriggered: Quickshell.execDetached(["brightnessctl", "-q", "-c", "backlight", "set", Math.round(root.light * 100) + "%"])
    }
    Process {
        id: readLight
        command: ["brightnessctl", "-m", "-c", "backlight", "info"]
        stdout: StdioCollector {
            // name,kind,value,percent,most
            onStreamFinished: {
                const percent = parseInt(this.text.split(",")[3], 10);
                root.hasLight = !isNaN(percent);
                if (root.hasLight)
                    root.light = percent / 100;
            }
        }
    }
    FileView {
        id: engine
        path: Quickshell.env("XDG_RUNTIME_DIR") + "/miracleos-level.json"
        watchChanges: true
        printErrors: false
        property bool first: true
        onFileChanged: engine.reload()
        onLoaded: {
            const now = JSON.parse(engine.text() || "{}");
            if (typeof now.light !== "number")
                return;
            root.light = now.light;
            root.hasLight = true;
            if (Date.now() - now.at < 2000)
                root.tell("light");
        }
    }

    // --- the night light ---------------------------------------------------------
    readonly property string nightKey: "org.gnome.settings-daemon.plugins.color"
    property bool night: false
    function setNight(on: bool): void {
        root.night = on;
        Quickshell.execDetached(["gsettings", "set", root.nightKey, "night-light-enabled", String(on)]);
    }
    Process {
        id: readNight
        command: ["gsettings", "get", root.nightKey, "night-light-enabled"]
        stdout: StdioCollector { onStreamFinished: root.night = this.text.trim() === "true" }
    }

    // Asked when the panel opens. Nothing is looked at in between.
    function read(): void {
        readLight.running = true;
        readNight.running = true;
    }

    // --- at the edge of the screen -------------------------------------------------
    property string flash: ""
    readonly property real flashed: root.flash === "light" ? root.light : root.sound
    function tell(what: string): void {
        if (!root.settled || Panels.open === "quick")
            return;
        root.flash = what;
        root.showing = true;
        away.restart();
    }
    // A moment longer than `flash`, to fade away in.
    property bool showing: false
    Timer { id: away; interval: 1600; onTriggered: root.flash = "" }
    Timer { interval: Look.fade * 2; running: root.showing && root.flash === ""; onTriggered: root.showing = false }
}
