// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Search: one box in the middle that finds things and does things
// =============================================================================
// Apps, windows, projects and files, a sum, turning the computer off, and the
// web as the last resort. Return uses the first one.
//
// The names of files come from a plain look through your home folder, a moment
// after you stop typing. Nothing is indexed and nothing leaves the computer,
// unless you choose the web.
//
// NOT DONE YET: footage, script lines and things you copied. They need our own
// apps, and a list of what was copied.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Io
import Quickshell.Wayland

import "../components/search/calc.js" as Calc
import "../components/search/fuzzy.js" as Fuzzy

PanelWindow {
    id: root

    readonly property bool open: Panels.open === "search"
    readonly property string typed: typing.text.trim()
    property int at: 0
    onTypedChanged: {
        root.at = 0;
        root.files = [];
        if (root.typed.length >= 2)
            look.restart();
        else
            look.stop();
    }

    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    color: "transparent"
    mask: Region {
        y: Look.barHeight
        width: root.width
        height: root.height - Look.barHeight
    }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "miracle-search"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: root.open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    BackgroundEffect.blurRegion: Region { item: root.open ? pane : null; radius: 20 }

    Component.onCompleted: Qt.callLater(() => typing.forceActiveFocus())

    // --- what it finds ---------------------------------------------------------------
    // Every row is { key, title, about, right, picture, glyph, does }.
    readonly property var rows: {
        const typed = root.typed;
        if (typed === "")
            return [];
        const found = [];
        const add = (score, row) => {
            // Below this the letters are only somewhere in it.
            if (score > 300)
                found.push(Object.assign({ score: score, about: "", right: "", picture: "", glyph: "" }, row));
        };

        for (const app of root.apps) {
            const entry = app.entry;
            add(Fuzzy.bestScore([
                { text: entry.name, weight: 1 },
                { text: entry.genericName || "", weight: 0.7 },
                { text: (entry.keywords || []).join(" "), weight: 0.5 }
            ].filter(field => field.text !== ""), typed), {
                key: "app " + app.key, title: app.name, about: entry.genericName || entry.comment || qsTr("App"), picture: app.picture,
                does: () => entry.execute()
            });
        }
        for (const project of Projects.all) {
            add(Fuzzy.score(project.name, typed), {
                key: "project " + project.key, title: project.name, about: qsTr("Project"), right: project.open ? "" : Projects.when(project), glyph: "projects",
                does: () => Projects.open(project.key)
            });
            for (const window of Projects.windowsOf(project.key))
                add(Fuzzy.score(window.title || "", typed) * 0.9, {
                    key: "window " + project.key + window.title, title: window.title, about: qsTr("Window in %1").arg(project.name), glyph: "windows",
                    does: () => {
                        Projects.open(project.key);
                        window.activate();
                    }
                });
        }
        for (const action of root.actions)
            add(typed.length < 2 ? 0 : Fuzzy.bestScore(action.words.map(word => ({ text: word, weight: 0.9 })), typed), {
                key: action.words[0], title: action.words[0],
                about: action.about, glyph: action.glyph || "power",
                does: () => {
                    if (action.shot) {
                        Shots.video = action.shot === "video";
                        // This one closes first, or it would close that one.
                        Qt.callLater(() => Panels.toggle("shot", root.screen));
                        return;
                    }
                    const go = () => Quickshell.execDetached(action.command);
                    if (action.sure)
                        Ask.sure(root.screen, { glyph: "power", title: action.sure, about: qsTr("Every app closes first. Save what you are working on."), yes: action.words[0], does: go });
                    else
                        go();
                }
            });

        const best = found.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 5);
        const sum = Calc.evaluate(typed);
        if (sum.ok)
            best.unshift({
                key: "sum", title: sum.text, about: qsTr("Return copies it"), right: "", picture: "", glyph: "equals",
                does: () => Quickshell.clipboardText = sum.text
            });
        best.push(...root.files.slice(0, Math.max(2, 6 - best.length)));
        best.push({
            key: "web", title: qsTr("Find \"%1\" on the web").arg(typed), about: qsTr("Opens your browser"), right: "", picture: "", glyph: "web",
            does: () => Qt.openUrlExternally("https://duckduckgo.com/?q=" + encodeURIComponent(typed))
        });
        return best;
    }
    // Only put together once, when it opens.
    property var apps: ProjectApps.everyApp()

    readonly property string session: Quickshell.env("XDG_SESSION_ID") || ""
    readonly property var actions: [
        { words: [qsTr("Picture of the screen"), "screenshot", "capture"], about: qsTr("All of it, a window or a part"), glyph: "photo", shot: "photo" },
        { words: [qsTr("Video of the screen"), "screen recording", "record", "capture"], about: qsTr("All of it, a window or a part"), glyph: "video", shot: "video" },
        { words: [qsTr("Lock the screen"), "lock"], about: qsTr("Your windows stay open"), command: ["loginctl", "lock-session"].concat(root.session || []) },
        { words: [qsTr("Sleep"), "suspend", "standby"], about: qsTr("Your windows stay open"), command: ["systemctl", "suspend"] },
        { words: [qsTr("Restart"), "reboot"], about: qsTr("Closes everything first"), sure: qsTr("Restart the computer?"), command: ["systemctl", "reboot"] },
        { words: [qsTr("Shut down"), "power off", "turn off"], about: qsTr("Closes everything first"), sure: qsTr("Shut the computer down?"), command: ["systemctl", "poweroff"] }
    ].concat(root.session === "" ? [] : [
        { words: [qsTr("Log out"), "sign out"], about: qsTr("Closes everything first"), sure: qsTr("Log out?"), command: ["loginctl", "terminate-session", root.session] }
    ])

    // --- files -------------------------------------------------------------------------
    property var files: []
    readonly property string home: Quickshell.env("HOME")

    Timer {
        id: look
        interval: 180
        onTriggered: {
            finder.running = false;
            finder.wanted = root.typed;
            // The signs that mean something to `find` are only letters here.
            const name = "*" + root.typed.replace(/[\\*?[\]]/g, "\\$&") + "*";
            finder.command = ["timeout", "2", "find", root.home, "-maxdepth", "6", "-mindepth", "1",
                "-name", ".*", "-prune", "-o", "-name", "node_modules", "-prune", "-o",
                "-iname", name, "-printf", "%T@\t%y\t%p\n"];
            finder.running = true;
        }
    }
    Process {
        id: finder
        property string wanted: ""
        stdout: StdioCollector {
            onStreamFinished: {
                if (finder.wanted !== root.typed)
                    return;
                root.files = this.text.split("\n").filter(line => line.includes("\t" + root.home + "/")).map(line => {
                    const [time, kind, ...rest] = line.split("\t");
                    return { time: Number(time), folder: kind === "d", path: rest.join("\t") };
                }).sort((a, b) => b.time - a.time).slice(0, 4).map(file => {
                    const parts = file.path.slice(root.home.length + 1).split("/");
                    const name = parts.pop();
                    return {
                        key: "file " + file.path, title: name, about: parts.length > 0 ? parts.join(" / ") : qsTr("Home folder"),
                        right: Qt.formatDate(new Date(file.time * 1000), "MMM d"), picture: "", glyph: file.folder ? "folder" : "page",
                        does: () => Quickshell.execDetached(["xdg-open", file.path])
                    };
                });
            }
        }
    }

    function use(row: var): void {
        if (!row)
            return;
        // Copying only works while this window still has the keyboard.
        row.does();
        Panels.close();
    }

    // --- what you see --------------------------------------------------------------------
    Rectangle {
        y: Look.barHeight
        width: parent.width
        height: parent.height
        color: Look.behind
        opacity: root.open ? 0.38 * pane.arrived : 0
        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.AllButtons
            onPressed: Panels.close()
        }
    }
    BorderImage {
        anchors.fill: pane
        anchors.margins: -110
        opacity: pane.opacity
        source: "art/shadow.png"
        border { left: 200; right: 200; top: 200; bottom: 200 }
    }

    FocusScope {
        id: pane

        property real arrived: 0
        width: Math.min(680, root.width - 40)
        height: 84 + (root.rows.length > 0 ? 9 + list.height : 0)
        x: Math.round((root.width - width) / 2)
        y: Math.round(root.height * 0.21) - Math.round((1 - pane.arrived) * 14)
        opacity: root.open ? Math.min(1, pane.arrived * 1.6) : 0

        NumberAnimation on arrived {
            to: 1
            duration: Look.glide * 0.6
            easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve }
        }
        Behavior on opacity {
            enabled: !root.open
            NumberAnimation { duration: Look.fade }
        }
        Behavior on height { NumberAnimation { duration: Look.fade; easing.type: Easing.OutCubic } }

        Rectangle {
            anchors.fill: parent
            radius: 20
            color: Look.sheet
            border.width: 1
            border.color: Look.sheetEdge
            MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons }
        }
        Glyph { x: 20; y: 29; size: 26; line: 1.8; name: "search" }

        TextInput {
            id: typing
            x: 60
            y: 12
            width: parent.width - 80
            height: 60
            verticalAlignment: TextInput.AlignVCenter
            clip: true
            focus: true
            color: Look.ink
            selectionColor: Look.chosen
            selectedTextColor: Look.chosenInk
            font { family: Look.words; pixelSize: 26; weight: Font.Medium }
            Accessible.role: Accessible.EditableText
            Accessible.name: hint.text

            cursorDelegate: Rectangle {
                width: 2
                color: Look.accent
                visible: typing.cursorVisible
            }

            Keys.onEscapePressed: typing.text === "" ? Panels.close() : typing.text = ""
            Keys.onDownPressed: root.at = Math.min(root.rows.length - 1, root.at + 1)
            Keys.onUpPressed: root.at = Math.max(0, root.at - 1)
            Keys.onTabPressed: root.at = (root.at + 1) % Math.max(1, root.rows.length)
            Keys.onReturnPressed: root.use(root.rows[root.at])
            Keys.onEnterPressed: root.use(root.rows[root.at])

            Text {
                id: hint
                anchors.fill: parent
                verticalAlignment: Text.AlignVCenter
                visible: typing.text === ""
                text: qsTr("Find or do anything")
                color: Look.quiet
                font: typing.font
            }
        }

        Rectangle {
            visible: root.rows.length > 0
            x: 12
            y: 76
            width: parent.width - 24
            height: 1
            color: Look.line
        }
        Item {
            x: 12
            y: 81
            width: parent.width - 24
            height: parent.height - 81
            clip: true

            Column {
                id: list
                width: parent.width
                spacing: 4

                Repeater {
                    model: root.rows

                    Rectangle {
                        id: row

                        required property var modelData
                        required property int index
                        readonly property bool chosen: row.index === root.at

                        width: list.width
                        height: 56
                        radius: 12
                        color: row.chosen ? Look.lit : "transparent"

                        Accessible.role: Accessible.ListItem
                        Accessible.name: row.modelData.title + ", " + row.modelData.about
                        Accessible.onPressAction: root.use(row.modelData)

                        Rectangle {
                            visible: row.modelData.picture === ""
                            x: 12
                            anchors.verticalCenter: parent.verticalCenter
                            width: 40
                            height: 40
                            radius: 10
                            color: Look.field
                            Glyph { anchors.centerIn: parent; size: 20; name: row.modelData.glyph }
                        }
                        Image {
                            visible: row.modelData.picture !== ""
                            x: 12
                            anchors.verticalCenter: parent.verticalCenter
                            width: 40
                            height: 40
                            source: row.modelData.picture
                            sourceSize: Qt.size(80, 80)
                        }
                        Text {
                            x: 66
                            y: 8
                            width: parent.width - 66 - 90
                            elide: Text.ElideRight
                            textFormat: Text.PlainText
                            text: row.modelData.title
                            color: Look.ink
                            font { family: Look.words; pixelSize: 16; weight: Font.DemiBold }
                        }
                        Text {
                            x: 66
                            y: 30
                            width: parent.width - 66 - 90
                            elide: Text.ElideMiddle
                            textFormat: Text.PlainText
                            text: row.modelData.about
                            color: Look.quiet
                            font { family: Look.words; pixelSize: Look.text }
                        }
                        Text {
                            anchors.right: parent.right
                            anchors.rightMargin: 14
                            anchors.verticalCenter: parent.verticalCenter
                            text: row.modelData.right
                            color: Look.quiet
                            font { family: Look.numbers; pixelSize: Look.text }
                        }
                        // Only when the mouse really moves, not when a row
                        // appears under it.
                        MouseArea {
                            anchors.fill: parent
                            hoverEnabled: true
                            onPositionChanged: root.at = row.index
                            onClicked: root.use(row.modelData)
                        }
                    }
                }
            }
        }
    }
}
