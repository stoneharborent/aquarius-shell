// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Wall: all your projects next to each other
// =============================================================================
// The camera pulls back from the desktop you are on until every project is in
// sight, and goes into the one you choose. The last place on the wall is for a
// new project, which begins with "What are you making?".
// =============================================================================
import QtQuick
import QtQuick.Shapes

import Quickshell
import Quickshell.Wayland

PanelWindow {
    id: root

    readonly property bool open: Panels.open === "wall"
    readonly property bool making: Panels.part === "new"

    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    // Below the bar, which stays.
    exclusionMode: ExclusionMode.Normal
    exclusiveZone: 0
    color: "transparent"

    WlrLayershell.namespace: "miracle-wall"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: root.open && !Ask.open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None

    // --- where everything stands -------------------------------------------------
    readonly property int columns: 3
    readonly property int gap: Math.round(root.width * 0.0375)
    readonly property int card: Math.round(root.width * 0.27)
    readonly property int row: Math.round(root.card / 1.6) + 92
    readonly property int side: Math.round((root.width - root.columns * root.card - 2 * root.gap) / 2)
    readonly property var projects: Projects.shown
    property int at: Math.max(0, root.projects.findIndex(p => p.here))

    function placeX(index: int): real { return root.side + index % root.columns * (root.card + root.gap); }
    function placeY(index: int): real { return 74 + Math.floor(index / root.columns) * root.row; }

    // --- the camera ----------------------------------------------------------------
    // 0 is right in front of project `into`, 1 is far enough to see them all.
    property real far: 0
    property int into: Math.max(0, root.projects.findIndex(p => p.here))
    readonly property real near: root.width / root.card
    readonly property real zoom: Math.pow(root.near, 1 - root.far)
    readonly property real part: root.near === 1 ? 0 : (root.zoom - 1) / (root.near - 1)

    NumberAnimation {
        id: camera
        target: root
        property: "far"
        duration: Look.glide
        easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve }
    }
    function fly(to: real): void {
        camera.to = to;
        camera.restart();
    }
    Component.onCompleted: {
        root.fly(1);
        Qt.callLater(() => root.focusRight());
    }

    function focusRight(): void {
        if (menu.visible)
            menu.forceActiveFocus();
        else if (!root.making)
            keys.forceActiveFocus();
    }
    onMakingChanged: root.focusRight()
    Connections {
        target: Ask
        function onOpenChanged(): void { if (!Ask.open) root.focusRight(); }
    }
    Connections {
        target: Panels
        function onPartChanged(): void {
            if (Panels.part !== "back")
                return;
            Panels.part = "";
            root.leave();
        }
    }

    function go(index: int): void {
        const project = root.projects[index];
        if (!project) {
            Panels.part = "new";
            return;
        }
        root.into = index;
        Projects.fetch(project.key);
        root.fly(0);
        leaving.start();
    }
    // The way back to where you were.
    function leave(): void {
        root.go(root.projects.findIndex(p => p.here));
    }
    Timer { id: leaving; interval: Look.glide - Look.fade; onTriggered: Panels.close() }

    // --- what can be done with a project ---------------------------------------------
    property string renaming: ""
    property string newName: ""
    function rename(): void {
        const key = root.renaming;
        root.renaming = "";
        Projects.rename(key, root.newName);
        root.focusRight();
    }

    function rowsFor(p: var): var {
        return [
            { text: qsTr("Open"), hint: qsTr("Return"), does: () => root.go(root.projects.findIndex(q => q.key === p.key)) },
            { text: qsTr("Rename"), hint: "R", does: () => root.renaming = p.key },
            null,
            { text: qsTr("Change its wallpaper"), more: [["edge", qsTr("Edge of the world")], ["clouds", qsTr("Above the clouds")], ["silk", qsTr("Folded silk")]]
                .map(([wall, name]) => ({ text: name, on: p.wall === wall, stays: true, does: () => Projects.setWall(p.key, wall) })) },
            { text: qsTr("Choose its apps"), more: root.appRows(p) },
            null,
            { text: qsTr("Make a copy"), hint: "D", does: () => Projects.copy(p.key) },
            { text: qsTr("Put away"), hint: "P", does: () => Projects.putAway(p.key) },
            { text: qsTr("Delete"), does: () => Ask.sure(root.screen, {
                glyph: "projects", title: qsTr("Delete \"%1\"?").arg(p.name), about: qsTr("Its files stay where they are. Only the project goes."),
                no: qsTr("Keep it"), yes: qsTr("Delete"), does: () => Projects.remove(p.key)
            }) }
        ];
    }
    function appRows(p: var): var {
        const ids = p.apps.concat(menu.offered.filter(id => !p.apps.includes(id)));
        return ids.map(id => ({ text: ProjectApps.nameOf(id), on: p.apps.includes(id), stays: true, does: () => {
            // One that is taken out stays in the list, so it can be put back.
            if (!menu.offered.includes(id))
                menu.offered = menu.offered.concat([id]);
            Projects.setApp(p.key, id, !p.apps.includes(id));
        } })).concat([null, { text: qsTr("Add another"), does: () => {
            Projects.fetch(p.key);
            Panels.toggle("plus", root.screen);
        } }]);
    }
    function showMenu(index: int): void {
        root.at = index;
        menu.offered = [];
        menu.path = [];
        menu.at = -1;
        menu.about = root.projects[index].key;
        menu.forceActiveFocus();
    }

    // --- what you see --------------------------------------------------------------
    Item {
        anchors.fill: parent
        clip: true
        opacity: root.open ? 1 : 0
        Behavior on opacity {
            enabled: !root.open
            NumberAnimation { duration: Look.fade }
        }

        Wallpaper {
            y: -Look.barHeight
            width: parent.width
            height: parent.height + Look.barHeight
            wall: Projects.current.wall
        }
        Rectangle { anchors.fill: parent; color: Look.dusk; opacity: root.far }

        FocusScope {
            id: keys

            anchors.fill: parent
            focus: true
            enabled: !root.making

            Keys.onEscapePressed: root.leave()
            Keys.onReturnPressed: root.go(root.at)
            Keys.onLeftPressed: root.at = Math.max(0, root.at - 1)
            Keys.onRightPressed: root.at = Math.min(root.projects.length, root.at + 1)
            Keys.onUpPressed: root.at = Math.max(0, root.at - root.columns)
            Keys.onDownPressed: root.at = Math.min(root.projects.length, root.at + root.columns)
            Keys.onPressed: event => {
                const p = root.projects[root.at];
                const row = p && root.rowsFor(p).find(row => row && row.hint && row.hint === event.text.toUpperCase());
                event.accepted = !!row;
                if (row)
                    row.does();
            }

            Flickable {
                id: shelf

                anchors.fill: parent
                contentHeight: root.placeY(root.projects.length) + root.row + 60
                boundsBehavior: Flickable.StopAtBounds
                interactive: contentHeight > height
                opacity: root.making ? 0 : 1
                visible: opacity > 0
                Behavior on opacity { NumberAnimation { duration: Look.fade * 2 } }

                MouseArea {
                    width: shelf.width
                    height: Math.max(shelf.height, shelf.contentHeight)
                    onClicked: root.leave()
                }

                Item {
                    transformOrigin: Item.TopLeft
                    scale: root.zoom
                    x: -root.placeX(root.into) * root.near * root.part
                    y: (shelf.contentY - Look.barHeight - root.placeY(root.into) * root.near) * root.part

                    Repeater {
                        model: root.projects.length

                        ProjectCard {
                            required property int index
                            x: root.placeX(index)
                            y: root.placeY(index)
                            width: root.card
                            height: root.row
                            project: root.projects[index] || Projects.current
                            chosen: index === root.at
                            renaming: root.renaming !== "" && root.renaming === project.key
                            onUse: root.go(index)
                            onMenu: root.showMenu(index)
                            onTypedChanged: if (this.renaming) root.newName = this.typed
                            onRenamed: name => {
                                root.newName = name;
                                root.rename();
                            }
                            onLetBe: {
                                root.renaming = "";
                                root.focusRight();
                            }
                        }
                    }

                    Rectangle {
                        id: fresh
                        readonly property bool chosen: root.at === root.projects.length
                        x: root.placeX(root.projects.length)
                        y: root.placeY(root.projects.length)
                        width: root.card
                        height: Math.round(root.card / 1.6)
                        radius: 14
                        color: freshMouse.containsMouse ? Look.lit : "transparent"
                        border.width: fresh.chosen ? 3 : 0
                        border.color: Look.chosen
                        Accessible.role: Accessible.Button
                        Accessible.name: qsTr("New project")
                        Accessible.onPressAction: Panels.part = "new"

                        Shape {
                            anchors.fill: parent
                            visible: !fresh.chosen
                            ShapePath {
                                strokeColor: Look.wallQuiet
                                strokeWidth: 1.5
                                strokeStyle: ShapePath.DashLine
                                dashPattern: [5, 5]
                                fillColor: "transparent"
                                PathRectangle { width: fresh.width; height: fresh.height; radius: fresh.radius }
                            }
                        }
                        Column {
                            anchors.centerIn: parent
                            spacing: 10
                            Glyph { anchors.horizontalCenter: parent.horizontalCenter; name: "plus"; size: 30; color: Look.wallInk }
                            Text {
                                text: qsTr("New project")
                                color: Look.wallInk
                                font { family: Look.words; pixelSize: 16; weight: Font.DemiBold }
                            }
                        }
                        MouseArea {
                            id: freshMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            onClicked: Panels.part = "new"
                        }
                    }
                }
            }

            // The projects that were put away.
            Rectangle {
                id: away
                visible: Projects.away.length > 0 && !root.making
                opacity: root.far
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 32
                width: awayRow.width + 40
                height: 40
                radius: 20
                color: Look.sheet
                border.width: 1
                border.color: Look.sheetEdge
                Accessible.role: Accessible.Button
                Accessible.name: awayWords.text
                Accessible.onPressAction: away.use()

                function use(): void {
                    menu.about = "";
                    menu.path = [];
                    menu.at = -1;
                    menu.forceActiveFocus();
                }

                Row {
                    id: awayRow
                    anchors.centerIn: parent
                    spacing: 10
                    Glyph { anchors.verticalCenter: parent.verticalCenter; name: "tray"; size: 17 }
                    Text {
                        id: awayWords
                        text: Projects.away.length === 1 ? qsTr("Put away: 1 project") : qsTr("Put away: %1 projects").arg(Projects.away.length)
                        color: Look.ink
                        font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
                    }
                }
                Tap { onTapped: away.use() }
            }
        }

        // A click beside the menu only puts the menu away, and one beside a name
        // that is being changed keeps what was typed.
        MouseArea {
            anchors.fill: parent
            visible: menu.visible || root.renaming !== ""
            acceptedButtons: Qt.AllButtons
            onPressed: menu.visible ? menu.shut() : root.rename()
        }
        Menu {
            id: menu

            // Whose menu it is. Empty for the projects that were put away.
            property var about: null
            property var offered: []
            readonly property bool forAway: menu.about === ""
            readonly property int spot: Math.max(0, root.projects.findIndex(p => p.key === menu.about))
            readonly property var whose: Projects.all.find(p => p.key === menu.about)

            function shut(): void {
                menu.about = null;
                root.focusRight();
            }

            visible: menu.about !== null
            // Next to the three dots, or above the button for what was put away.
            x: menu.forAway ? Math.round((root.width - menu.width) / 2)
                : Math.min(root.placeX(menu.spot) + root.card - 60, root.width - menu.width - 16)
            y: Math.max(16, menu.forAway ? root.height - menu.height - 84
                : Math.min(root.placeY(menu.spot) - shelf.contentY + 54, root.height - menu.height - 16))
            rows: menu.about === null ? []
                : menu.whose ? root.rowsFor(menu.whose)
                : Projects.away.map(p => ({ text: p.name, does: () => {
                    Projects.open(p.key);
                    root.go(root.projects.findIndex(q => q.key === p.key));
                } }))
            onDone: menu.shut()
        }

        NewProject {
            anchors.fill: parent
            visible: root.making
            enabled: root.making
            focus: root.making
            opacity: root.making ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: Look.fade * 2 } }
            onVisibleChanged: if (this.visible) this.forceActiveFocus()
            Keys.onEscapePressed: Panels.part = ""
            onDone: Panels.close()
        }
    }
}
