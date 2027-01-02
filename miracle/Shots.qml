// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Shots: pictures and videos of the screen
// =============================================================================
// What to capture is chosen in ShotPanel.qml. Here it is done.
//
// A still picture is made by the engine, through our little extension inside it
// (pictures.js in session/gnome). A video is made by a program of its own,
// record.js, and a pill in the bar (RecordPill.qml) shows that it is running.
// Both end in a notification that opens the file.
//
// With the camera on, VideoPanel.qml shows the video before it is made. For that
// a still picture of the screen is made first, and camera.js shows you.
// =============================================================================
pragma Singleton

import QtQuick
import QtCore

import Quickshell
import Quickshell.Io
import Quickshell.Services.Pipewire

import "record-plan.js" as RecordPlan

Singleton {
    id: root

    // --- what was chosen ---------------------------------------------------------
    property string what: "part"            // "screen", "window" or "part"
    property bool video: false
    property bool microphone: true
    // In the points of that screen. Kept, so the same part can be taken again.
    property rect part: Qt.rect(0, 0, 0, 0)
    // The one that was clicked on: { id, title, app, x, y, width, height }.
    property var window: null
    property var windows: []

    readonly property var ear: Pipewire.defaultAudioSource
    readonly property bool canHear: root.ear !== null
    PwObjectTracker { objects: [root.ear] }

    // --- you in it as well ---------------------------------------------------------
    property bool camera: false
    readonly property bool withCamera: root.video && root.camera
    // One of the ids in record-plan.js. For each shape the last one is kept.
    property string layout: "classic"
    property string wide: "classic"
    property string tall: "split"
    readonly property bool isTall: RecordPlan.find(root.layout).tall
    onLayoutChanged: if (root.isTall) root.tall = root.layout; else root.wide = root.layout
    property real pan: 0.5
    // The screen and the camera as files of their own too.
    property bool apart: true
    function planOf(width: real, height: real): var {
        return RecordPlan.plan({ width: width, height: height }, root.withCamera ? root.layout : "", root.pan);
    }

    // Which there are: [{ name, title }]. `lens` is the one in use.
    property var cameras: []
    property bool looked: false
    property string lens: ""
    property string frame: ""
    readonly property string room: (Quickshell.env("XDG_RUNTIME_DIR") || "/tmp") + "/miracleos-camera"
    // While this is on, you are seen, and only then.
    property bool watching: false
    onWatchingChanged: {
        root.frame = "";
        if (root.watching)
            watcher.running = true;
        else if (watcher.running)
            watcher.write("stop\n");
    }
    function other(): void {            // the next camera
        const at = root.cameras.findIndex(one => one.name === root.lens);
        if (root.cameras.length < 2)
            return;
        root.lens = root.cameras[(at + 1) % root.cameras.length].name;
        root.frame = "";
        watcher.write("stop\n");
    }
    Process {
        id: watcher
        command: ["gjs", "-m", root.here("camera.js")]
        stdinEnabled: true
        onStarted: watcher.write(JSON.stringify({ folder: root.room, camera: root.lens }) + "\n")
        stdout: SplitParser {
            onRead: line => {
                const told = JSON.parse(line);
                if (told.cameras) {
                    root.cameras = told.cameras;
                    root.looked = true;
                    if (told.cameras.length === 0)
                        root.frame = "";
                } else if (told.using) {
                    root.lens = told.using;
                } else if (told.frame && root.watching) {
                    root.frame = told.frame;
                } else if (told.wrong) {
                    console.warn("the camera:", told.wrong);
                    root.frame = "";
                }
            }
        }
        // It ends to begin again with another camera, or because it is done.
        onExited: if (root.watching) again.restart()
    }
    Timer { id: again; interval: 300; onTriggered: if (root.watching) watcher.running = true }

    // --- what the screen looked like a moment ago --------------------------------------
    property string still: ""
    property int stillOf: 0             // the number of a window, or 0 for the screen
    property int stills: 0
    signal snapped()
    function snap(screen: var, window: int): void {
        if (snapper.running)
            return;
        snapper.of = window;
        snapper.file = root.room + "/screen-" + (++root.stills) + "-" + Date.now() + ".png";
        snapper.command = [...root.door, "Take", "stai", snapper.file, String(window),
            ...(window || !screen ? ["0"] : ["4", screen.x, screen.y, screen.width, screen.height].map(String))];
        snapper.running = true;
    }
    function forget(): void {
        if (root.still !== "")
            Quickshell.execDetached(["rm", "-f", "--", root.still]);
        root.still = "";
    }
    Process {
        id: snapper
        property string file: ""
        property int of: 0
        onExited: code => {
            root.forget();
            root.still = code === 0 ? snapper.file : "";
            root.stillOf = snapper.of;
            root.snapped();
        }
    }
    function here(file: string): string {
        return decodeURIComponent(String(Qt.resolvedUrl(file)).replace("file://", ""));
    }

    // --- where the windows are ---------------------------------------------------
    readonly property var door: ["busctl", "--user", "--json=short", "call", "org.gnome.Shell",
        "/io/github/stoneharborent/Miracle/Pictures", "io.github.stoneharborent.Miracle.Pictures"]
    function look(): void {
        root.window = null;
        ask.running = true;
    }
    Process {
        id: ask
        command: [...root.door, "Windows"]
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    root.windows = JSON.parse(JSON.parse(this.text).data[0]);
                } catch (error) {
                    root.windows = [];
                }
            }
        }
    }

    // --- doing it ----------------------------------------------------------------
    // { file, area: [x, y, width, height], window, size: [width, height], you }
    property var wish: null
    function plan(screen: var, taken: rect): var {
        const place = StandardPaths.writableLocation(root.video ? StandardPaths.MoviesLocation : StandardPaths.PicturesLocation);
        const when = Qt.formatDateTime(new Date(), "yyyy-MM-dd 'at' h.mm.ss AP");
        // A project can be called anything, a file can't.
        const name = Array.from(Projects.current.name, letter => "/\\:*?<>|".includes(letter) ? " " : letter).join("").trim();
        const scale = screen ? screen.devicePixelRatio : 1;
        return {
            file: decodeURIComponent(String(place).replace("file://", "")) + "/" + (root.video ? qsTr("Screen videos") : qsTr("Screen pictures")) + "/" + name + ", " + when,
            area: [Math.round(taken.x + (screen ? screen.x : 0)), Math.round(taken.y + (screen ? screen.y : 0)), Math.round(taken.width), Math.round(taken.height)],
            window: root.what === "window" && root.window ? root.window.id : 0,
            size: [Math.round(taken.width * scale), Math.round(taken.height * scale)],
            you: root.withCamera ? { camera: root.lens, layout: root.layout, pan: root.pan, apart: root.apart } : {}
        };
    }
    function go(screen: var, taken: rect): void {
        root.wish = root.plan(screen, taken);
        Panels.close();
        // What was used to choose must not be in the picture.
        gone.restart();
    }
    Timer {
        id: gone
        interval: Look.fade + 200
        onTriggered: root.video ? root.record() : take.running = true
    }

    Process {
        id: take
        command: root.wish === null ? [] : [...root.door, "Take", "stai", root.wish.file + ".png", String(root.wish.window),
            ...(root.wish.window ? ["0"] : ["4", ...root.wish.area.map(String)])]
        onExited: code => code === 0
            ? root.tell(qsTr("Picture saved"), root.wish.file + ".png", true)
            : root.tell(qsTr("The picture could not be made"), "", false)
    }

    // --- a video -----------------------------------------------------------------
    property bool recording: false
    property int seconds: 0
    property real began: 0
    // From "Stop" until the file is complete.
    property bool ending: false

    function record(): void {
        root.seconds = 0;
        root.ending = false;
        root.recording = true;
        root.began = 0;
        maker.said = false;
        maker.running = true;
    }
    function stop(): void {
        if (!root.recording || root.ending)
            return;
        root.ending = true;
        maker.write("stop\n");
    }
    Process {
        id: maker
        property bool said: false
        command: ["gjs", "-m", root.here("record.js")]
        stdinEnabled: true
        onStarted: maker.write(JSON.stringify(Object.assign({ file: root.wish.file, area: root.wish.area, window: root.wish.window, size: root.wish.size, microphone: root.microphone && root.canHear }, root.wish.you)) + "\n")
        stderr: SplitParser { onRead: line => console.warn("the video:", line) }
        stdout: SplitParser {
            onRead: line => {
                const told = JSON.parse(line);
                if (told.started) {
                    root.began = Date.now();
                } else if (told.saved) {
                    maker.said = true;
                    root.tell(qsTr("Video saved"), told.saved[0], false);
                } else if (told.wrong) {
                    maker.said = true;
                    console.warn("the video:", told.wrong);
                    root.tell(root.began > 0 ? qsTr("The video stopped") : qsTr("The video could not start"), "", false, told.wrong);
                }
            }
        }
        onExited: {
            root.recording = false;
            if (!maker.said)
                root.tell(qsTr("The video stopped by itself"), "", false);
        }
    }
    Timer {
        interval: 200
        repeat: true
        running: root.recording && root.began > 0 && !root.ending
        onTriggered: root.seconds = (Date.now() - root.began) / 1000
    }
    // One that never gets going is not waited for.
    Timer {
        interval: 45000
        running: root.recording && root.began === 0
        onTriggered: maker.running = false
    }
    readonly property string clock: Math.floor(root.seconds / 60) + ":" + String(root.seconds % 60).padStart(2, "0")

    // --- and saying so -----------------------------------------------------------
    property int count: 0
    Component { id: words; OwnNotice {} }
    function tell(title: string, file: string, shows: bool, more: string): void {
        root.count++;
        const url = file ? "file://" + file.split("/").map(encodeURIComponent).join("/") : "";
        Notices.take(words.createObject(root, {
            id: -root.count, summary: title,
            body: file ? file.split("/").pop().replace(/[.][a-z0-9]+$/, "") : more || "",
            image: shows ? url : String(Qt.resolvedUrl("art/icons/photos.png")), opens: url
        }));
    }
}
