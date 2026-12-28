// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Places: the column on the left
// =============================================================================
// First the folders of the project, then this computer, then what is plugged in.
// Below them, what is being copied right now.
// =============================================================================
import QtQuick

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
        if (view.projectFolder === "" || view.projectWrong !== "")
            return [{ glyph: "plus", name: view.projectWrong !== "" ? qsTr("Find its folder") : qsTr("Give it a folder"), does: row => view.window.frame.pop(root.giveRows(), 0, row.height + 6, row) }];
        const rows = view.projectRows.map(row => ({ glyph: Plan.signOf(row.name), name: row.name, path: row.path, tail: row.count > 0 ? row.count.toLocaleString(Qt.locale(), "f", 0) : "", menu: () => root.rowsFor(row.path, false) }));
        if (rows.length === 0)
            return [{ glyph: "folder", name: Plan.nameOf(view.projectFolder), path: view.projectFolder, menu: () => root.rowsFor(view.projectFolder, false) }];
        if (rows.length <= root.most + 1 || root.everything)
            return rows;
        return rows.slice(0, root.most).concat([{ glyph: "dots", name: qsTr("More"), tail: String(rows.length - root.most), does: () => root.everything = true }]);
    }
    readonly property var computerRows: {
        const places = Worker.places;
        return [{ glyph: "home", name: qsTr("Home"), path: places.home }, { glyph: "page", name: qsTr("Documents"), path: places.own.documents }, { glyph: "download", name: qsTr("Downloads"), path: places.own.downloads }]
            .map(row => Object.assign(row, { menu: () => root.rowsFor(row.path, false) }))
            .concat(Memory.pins.map(path => ({ glyph: Plan.signOf(Plan.nameOf(path)), name: Plan.nameOf(path), path: path, menu: () => root.rowsFor(path, true) })),
                places.bin < 0 ? [] : [{ glyph: "tray", name: qsTr("Trash"), path: "trash:///", menu: () => [{ text: qsTr("Open"), does: () => root.view.go("trash:///") }, { text: qsTr("Empty the Trash"), off: places.bin === 0, does: () => root.view.emptyBin() }] }])
            .filter(row => row.path);
    }
    readonly property var driveRows: Worker.places.drives.map(drive => ({
        glyph: drive.card ? "card" : "disk", name: root.view.driveName(drive), path: drive.folder, tail: drive.size > 0 ? Plan.sizeText(drive.size) : "", drive: drive, faint: drive.folder === "",
        does: drive.folder ? null : () => Worker.tell({ mount: drive.id }),
        menu: () => root.rowsForDrive(drive)
    }))

    function rowsFor(path: string, pinned: bool): var {
        return [{ text: qsTr("Open"), does: () => root.view.go(path) }, { text: qsTr("Open in a new window"), does: () => root.view.another(path) },
            pinned ? null : undefined, pinned ? { text: qsTr("Take it off the list"), does: () => Memory.pin(path, false) } : undefined];
    }
    function rowsForDrive(drive: var): var {
        if (!drive.folder)
            return [{ text: qsTr("Open"), does: () => Worker.tell({ mount: drive.id }) }];
        return root.rowsFor(drive.folder, false).concat([null,
            drive.card && Worker.can.ready ? { text: qsTr("Copy the whole card safely"), does: () => Worker.tell({ tool: "card", files: [drive.folder] }) } : undefined,
            { text: qsTr("Eject"), off: !drive.lets, does: () => Worker.tell({ eject: drive.id }) }]);
    }
    function giveRows(): var {
        const view = root.view, here = view.folder, own = Object.values(Worker.places.own).concat([Worker.places.home, "/"]);
        const drive = Worker.places.drives.some(one => one.folder === here);
        return [{ text: qsTr("Make a new folder for it"), does: () => view.giveNew() },
            { text: qsTr("Use “%1”").arg(view.title), off: view.bin || own.includes(here) || drive, does: () => view.give(here) }];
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

            Repeater {
                model: [[root.view.projectName, root.projectRows, root.view.projectFolder], [qsTr("This computer"), root.computerRows, ""], [qsTr("Plugged in"), root.driveRows, ""]]
                Column {
                    id: group
                    required property var modelData
                    visible: group.modelData[1].length > 0
                    width: column.width

                    Item {
                        id: head
                        readonly property string folder: group.modelData[2]
                        readonly property bool on: head.folder !== "" && root.view.folder === head.folder
                        width: parent.width
                        height: 42
                        Accessible.role: head.folder !== "" ? Accessible.Link : Accessible.Heading
                        Accessible.name: title.text
                        Accessible.onPressAction: if (head.folder !== "") root.view.go(head.folder)
                        Text {
                            id: title
                            x: 24
                            y: 18
                            width: parent.width - 48
                            elide: Text.ElideRight
                            textFormat: Text.PlainText
                            text: group.modelData[0]
                            color: head.on || above.hovered && head.folder !== "" ? Look.ink : Look.quiet
                            font { family: Look.words; pixelSize: Look.small; weight: head.on ? Font.DemiBold : Font.Normal }
                        }
                        HoverHandler { id: above }
                        Tap { enabled: head.folder !== ""; onTapped: root.view.go(head.folder) }
                    }
                    Repeater {
                        model: group.modelData[1]
                        Item {
                            required property var modelData
                            width: group.width
                            height: 38
                            PlaceRow { x: 12; view: root.view; place: parent.modelData }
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
            model: Worker.shown.slice(0, 3)
            JobCard { required property var modelData; job: modelData }
        }
    }
}
