// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Places: the column on the left
// =============================================================================
// First the folders of the project, then Miracle Drive, then this computer, then what is
// plugged in. Below them, what is being copied right now.
// =============================================================================
import QtQuick

import Quickshell

import "../../miracle"
import "plan.js" as Plan

Item {
    id: root

    required property var view

    // How many of a project's folders are shown before "More".
    readonly property int most: 8
    property bool everything: false

    readonly property var projectRows: {
        const view = root.view;
        if (view.projectFolder === "" || view.projectWrong !== "") {
            // Many projects live on a drive that isn't always there.
            const drive = view.projectWrong === "gone" ? Plan.driveIn(view.projectFolder) : "";
            return [{ glyph: drive ? "disk" : "plus", faint: drive !== "", name: drive ? qsTr("Plug in “%1”").arg(drive) : view.projectFolder ? qsTr("Find its folder") : qsTr("Give it a folder"),
                does: row => view.window.frame.popUnder(root.giveRows(), row) }];
        }
        const rows = view.projectRows.map(row => ({ glyph: Plan.signOf(row.name), name: row.name, path: row.path, tail: row.count > 0 ? row.count.toLocaleString(Qt.locale(), "f", 0) : "",
            mark: row.mark || (row.away ? Worker.away : null), faint: !!row.away, menu: () => root.rowsForCloud(row) }));
        if (rows.length === 0)
            return [{ glyph: "folder", name: Plan.nameOf(view.projectFolder), path: view.projectFolder, menu: () => root.rowsFor(view.projectFolder, false) }];
        if (rows.length <= root.most + 1 || root.everything)
            return rows;
        return rows.slice(0, root.most).concat([{ glyph: "dots", name: qsTr("More"), tail: String(rows.length - root.most), does: () => root.everything = true }]);
    }
    // The folders of Miracle Drive: what is here comes first, then what is only there. From then
    // on each row keeps its place. If it jumped up when its folder has come here, the mouse would
    // suddenly be on another one.
    property bool unfolded: false
    readonly property var wasHere: ({})
    readonly property var cloudRows: {
        const cloud = Worker.cloud, page = (glyph, name, faint, menu) => ({ glyph: glyph, name: name, faint: faint, on: root.view.isPage, does: () => root.view.go(root.view.cloudPage), menu: menu });
        if (cloud.state === "none")
            return [page("stack", starting.running ? qsTr("Just starting") : qsTr("Not running"), true, null)];
        if (cloud.state === "out")
            return cloud.waits ? [page("stack", qsTr("Waiting for a yes"), false, null)] : Memory.saved.cloud === false ? [] : [page("stack", qsTr("Sign in"), false, () => root.rowsForDoor())];
        if (cloud.root === "")
            return [];
        if (cloud.state === "away")
            return [{ glyph: "disk", faint: true, name: cloud.disk ? qsTr("Plug in “%1”").arg(cloud.disk) : cloud.lost === cloud.root ? qsTr("Its folder is missing") : qsTr("“%1” is missing").arg(Plan.nameOf(cloud.lost)), does: () => root.sayLost(cloud) }];
        const isNew = !cloud.rows.some(row => root.wasHere[row.id]);
        for (const row of cloud.rows)
            if (isNew || !(row.id in root.wasHere))
                root.wasHere[row.id] = row.here;
        const rows = cloud.rows.map(row => ({ glyph: Plan.signOf(row.name), name: row.name, path: row.path, mark: row.mark || (row.here ? null : Worker.away), faint: !row.here,
            key: (root.wasHere[row.id] ? "0" : "1") + Plan.sortKey(row.name), menu: () => root.rowsForCloud({ path: row.path, id: row.id, away: !row.here, mark: row.mark }) })).sort((a, b) => a.key < b.key ? -1 : 1);
        if (rows.length === 0)
            return cloud.state === "" ? [{ glyph: "plus", name: qsTr("New folder"), does: () => { root.view.go(cloud.root); root.view.newFolder(); } }] : [];
        const first = cloud.chooses ? [page("disk", qsTr("What stays here"), false, null)] : [];
        if (rows.length <= 4 || root.unfolded || rows.slice(3).some(row => row.path === root.view.place))
            return first.concat(rows);
        return first.concat(rows.slice(0, 3), [{ glyph: "down", name: qsTr("%1 more").arg(rows.length - 3), does: () => root.unfolded = true }]);
    }
    // Right after somebody has logged in it isn't there yet, and nothing is wrong with that.
    Timer { id: starting; interval: 5000; running: Worker.cloud.state === "none" }
    readonly property string cloudWord: ({ offline: qsTr("Offline"), signIn: qsTr("Signed out"), moving: qsTr("Moving"), noRoom: qsTr("No room") })[Worker.cloud.state] || ""
    readonly property var computerRows: {
        const places = Worker.places;
        return [{ glyph: "home", name: qsTr("Home"), path: places.home }, { glyph: "page", name: qsTr("Documents"), path: places.own.documents }, { glyph: "download", name: qsTr("Downloads"), path: places.own.downloads }]
            .map(row => Object.assign(row, { menu: () => root.rowsFor(row.path, false) }))
            .concat(Memory.pins.map(path => ({ glyph: Plan.signOf(Plan.nameOf(path)), name: Plan.nameOf(path), path: path, menu: () => root.rowsFor(path, true) })),
                places.bin < 0 ? [] : [{ glyph: "tray", name: qsTr("Trash"), path: "trash:///", menu: () => [{ text: qsTr("Open"), does: () => root.view.go("trash:///") }, { text: qsTr("Empty the Trash"), off: places.bin === 0, does: () => root.view.emptyBin() }] }])
            .filter(row => row.path);
    }
    readonly property var driveRows: Worker.places.drives.map(drive => ({
        glyph: drive.card ? "card" : "disk", name: Words.drive(drive), path: drive.folder, tail: drive.size > 0 ? Plan.sizeText(drive.size) : "", drive: drive, faint: drive.folder === "",
        does: drive.folder ? null : () => Worker.tell({ mount: drive.id }),
        menu: () => root.rowsForDrive(drive)
    }))

    // Nobody should have to be afraid for their files.
    function sayLost(cloud: var): void {
        const name = Plan.nameOf(cloud.lost), parent = Plan.parentOf(cloud.lost), place = parent === Worker.places.home ? qsTr("Home") : Plan.nameOf(parent);
        root.view.window.ask({ picture: root.view.icon, no: "", yes: qsTr("All right"), does: () => {},
            title: cloud.disk ? qsTr("“%1” is on “%2”").arg(name).arg(cloud.disk) : qsTr("“%1” isn't where it was").arg(name),
            about: cloud.disk ? qsTr("Plug that drive in, and everything goes on by itself. Until then nothing in your Drive is changed or deleted.")
                : qsTr("It belongs in %1. Put it back there, and everything goes on by itself. Until then nothing in your Drive is changed or deleted.").arg(place) });
    }

    function keyOf(row: var): string { return row.drive ? row.drive.id : row.path || row.name; }

    function rowsFor(path: string, pinned: bool): var {
        return [{ text: qsTr("Open"), does: () => root.view.go(path) }, { text: qsTr("Open in a new window"), does: () => root.view.another(path) },
            pinned ? null : undefined, pinned ? { text: qsTr("Take it off the list"), does: () => Memory.pin(path, false) } : undefined];
    }
    // Whoever has no Miracle Drive doesn't have to look at that row for ever.
    function rowsForDoor(): var {
        const show = on => Memory.set("cloud", on);
        return [{ text: qsTr("Sign in"), does: () => root.view.go(root.view.cloudPage) }, null,
            { text: qsTr("Don't show this here"), does: () => {
                if (root.view.isPage)
                    root.view.leavePage();
                show(false);
                root.view.say(qsTr("Miracle Drive is in Settings, if you want it later."), qsTr("Undo"), () => show(true));
            } }];
    }
    function rowsForCloud(row: var): var {
        const more = root.view.keepRows([row]);
        return root.rowsFor(row.path, false).slice(0, 2).concat(more.length > 0 ? [null, ...more] : []);
    }
    function rowsForDrive(drive: var): var {
        if (!drive.folder)
            return [{ text: qsTr("Open"), does: () => Worker.tell({ mount: drive.id }) }];
        return root.rowsFor(drive.folder, false).concat([null,
            drive.card && Worker.can.ready ? { text: qsTr("Copy the whole card safely"), does: () => Worker.tell({ tool: "card", files: [drive.folder] }) } : undefined,
            { text: qsTr("Eject"), off: !drive.lets, does: () => Worker.tell({ eject: drive.id }) }]);
    }
    function giveRows(): var {
        const view = root.view, here = view.where, own = Object.values(Worker.places.own).concat([Worker.places.home, "/"]);
        const drive = Worker.places.drives.some(one => one.folder === here);
        return [{ text: qsTr("Make a new folder for it"), does: () => view.giveNew() },
            { text: qsTr("Use “%1”").arg(view.title), off: view.bin || view.isPage || own.includes(here) || drive, does: () => view.give(here) }];
    }

    Flickable {
        id: flick
        anchors { fill: parent; bottomMargin: jobs.height > 0 ? jobs.height + 12 : 0 }
        contentHeight: column.height + 16
        interactive: contentHeight > height
        boundsBehavior: Flickable.StopAtBounds
        clip: true

        Column {
            id: column
            width: parent.width

            // A row stays the same one while its number changes, or it would forget that
            // the mouse is on it, or that something is being let go on it.
            Repeater {
                model: 4
                Column {
                    id: group
                    required property int index
                    readonly property var rows: [root.projectRows, root.cloudRows, root.computerRows, root.driveRows][group.index]
                    visible: group.rows.length > 0 || group.index === 1 && Worker.cloud.root !== ""
                    width: column.width

                    Item {
                        id: head
                        readonly property string folder: [root.view.projectFolder, Worker.cloud.state === "away" ? "" : Worker.cloud.root, "", ""][group.index]
                        readonly property bool on: head.folder !== "" && root.view.place === head.folder
                        width: parent.width
                        height: 42
                        Accessible.role: head.folder !== "" ? Accessible.Link : Accessible.Heading
                        Accessible.name: title.text
                        Accessible.onPressAction: if (head.folder !== "") root.view.go(head.folder)
                        Text {
                            id: title
                            x: 24
                            y: 18
                            width: parent.width - 48 - (standing.visible ? standing.width + 8 : 0)
                            elide: Text.ElideRight
                            textFormat: Text.PlainText
                            text: [root.view.projectName, qsTr("Miracle Drive"), qsTr("This computer"), qsTr("Plugged in")][group.index]
                            color: head.on || above.hovered && head.folder !== "" ? Look.ink : Look.quiet
                            font { family: Look.words; pixelSize: Look.small; weight: head.on ? Font.DemiBold : Font.Normal }
                        }
                        HoverHandler { id: above }
                        Tap { enabled: head.folder !== ""; onTapped: root.view.go(head.folder) }
                        // Something can be done about these two, and that is where it leads.
                        Text {
                            id: standing
                            readonly property bool leads: ["noRoom", "signIn"].includes(Worker.cloud.state)
                            visible: group.index === 1 && text !== ""
                            anchors { right: parent.right; rightMargin: 24; baseline: title.baseline }
                            text: root.cloudWord
                            color: standing.leads ? Look.warning : Look.quiet
                            font { family: Look.words; pixelSize: Look.small; underline: over.containsMouse }
                            Accessible.role: standing.leads ? Accessible.Link : Accessible.StaticText
                            Accessible.name: text
                            Accessible.onPressAction: if (standing.leads) root.view.go(root.view.cloudPage)
                            MouseArea {
                                id: over
                                visible: standing.leads
                                anchors { fill: parent; margins: -8 }
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: root.view.go(root.view.cloudPage)
                            }
                        }
                    }
                    Repeater {
                        model: ScriptModel { values: group.rows.map(root.keyOf) }
                        Item {
                            id: one
                            required property string modelData
                            width: group.width
                            height: 38
                            PlaceRow { x: 12; view: root.view; place: group.rows.find(row => root.keyOf(row) === one.modelData) || { glyph: "folder", name: "" } }
                        }
                    }
                }
            }
        }
    }

    Column {
        id: jobs
        anchors { left: parent.left; leftMargin: 12; bottom: parent.bottom; bottomMargin: 12 }
        spacing: 8
        Repeater {
            model: ScriptModel { values: Worker.shown.slice(0, 3); objectProp: "id" }
            JobCard { required property var modelData; job: modelData }
        }
    }
}
