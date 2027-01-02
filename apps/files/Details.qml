// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Details: everything about what is chosen, and what can be done with it
// =============================================================================
// One file, several together, or the folder itself when nothing is chosen. It stands
// at the right of the grid and the list, and it is the last one of the columns.
// =============================================================================
import QtQuick

import "../../miracle"
import "plan.js" as Plan

Item {
    id: root

    required property var view
    // All of a picture, as large as there is room for. Otherwise it always has the same
    // size, and what doesn't fit is cut off.
    property bool whole: false

    readonly property var files: root.view.picked
    readonly property var one: root.files.length === 1 ? root.files[0] : null
    readonly property bool none: root.files.length === 0
    // The last one there was. Its picture stays until the next one can be shown.
    property var shown: null
    onOneChanged: if (root.one) root.shown = root.one
    readonly property bool film: root.one !== null && Plan.isClip(root.one)
    // Otherwise every one of them opens in the app it always opens in.
    readonly property bool together: !root.files.some(file => file.folder) && Plan.alike(root.files)

    // --- what the helper finds out about it ------------------------------------------------
    // A moment later, so that walking past with the arrow keys asks for nothing.
    property var facts: ({})
    property var sum: ({})
    property var uses: ({})
    property var origin: ({})               // the device it came into Miracle Drive from
    property int tag: 0
    // The small pictures are 512 points wide. Where there is more room a sharp one takes over.
    property var large: ({})
    readonly property bool wide: root.whole && root.one !== null && !root.one.folder && !root.one.writing && stage.width * Screen.devicePixelRatio > 560
    onWideChanged: if (root.wide) later.restart()
    // Only a folder with others in it holds more than what is seen.
    readonly property bool deep: root.none && root.view.projectFolder !== "" && Plan.isInside(root.view.folder, root.view.projectFolder) && root.view.all.some(file => file.folder)
    readonly property string which: root.none ? root.view.folder + (root.deep ? root.view.all.length : "") : root.files.map(file => file.path + (file.writing ? "" : file.changed) + (file.away ? "~" + (file.holds ? file.holds.files : "") : "")).join("\n")
    onWhichChanged: later.restart()
    Component.onCompleted: {
        root.shown = root.one;
        later.restart();
    }
    Timer {
        id: later
        interval: 90
        onTriggered: {
            root.tag = Worker.tag();
            const one = root.one, inside = { path: root.view.folder, folder: true };
            if (one && !one.folder)
                Worker.tell({ facts: one.path, real: one.real, changed: one.changed, id: one.id });
            // Counting all of a home folder or a drive would take minutes.
            if (!root.none && root.files.some(file => file.folder))
                Worker.tell({ sum: root.view.real(root.files.filter(file => !file.away)), away: root.files.filter(file => file.away), tag: root.tag });
            else if (root.deep)
                Worker.tell({ sum: root.view.listed.away ? [] : [inside.path], away: root.view.listed.away ? [inside] : [], tag: root.tag });
            if (root.film)
                Worker.tell({ used: one.path, in: root.view.projectFolder });
            if (root.wide)
                Worker.tell({ large: one.path, real: one.real, changed: one.changed, id: one.id, size: one.size });
            if (one && !one.folder && Worker.reaches && (one.away || Worker.holds(one.path)))
                Worker.tell({ added: one.path, id: one.id });
        }
    }
    Connections {
        target: Worker
        function onDescribed(path: string, facts: var): void { if (root.one && path === root.one.path) root.facts = facts; }
        function onEnlarged(path: string, said: var): void { if (root.one && path === root.one.path) root.large = said; }
        function onSummed(tag: int, sum: var): void { if (tag === root.tag) root.sum = sum; }
        function onUsed(path: string, names: var): void { if (root.one && path === root.one.path) root.uses = { path: path, names: names }; }
        function onCame(path: string, device: string): void { if (root.one && path === root.one.path) root.origin = { path: path, device: device }; }
    }
    readonly property var known: root.one && root.facts.facts === root.one.path ? root.facts : {}
    readonly property var all: root.sum.sum === root.tag ? root.sum : {}
    readonly property var usedIn: root.one && root.uses.path === root.one.path ? root.uses.names : []

    // Whether something of it has to come from Miracle Drive first.
    readonly property bool brings: !root.none && !root.view.bin && root.files.some(file => file.away) && Plan.choicesFor(root.files.map(file => Worker.markOf(file))).bring

    readonly property int seconds: root.files.reduce((sum, file) => sum + Worker.fact(file.path).seconds, 0)
    readonly property var scene: root.film ? Plan.sceneOf(root.one.name) : { scene: "", take: "" }
    readonly property var drive: Worker.places.drives.find(drive => drive.folder && Plan.isInside(root.view.folder, drive.folder))

    readonly property string name: root.one ? Plan.shortName(root.one) : root.none ? root.view.title : Words.many(root.files.length, Plan.wordFor(root.files))
    // Where it stands in Miracle Drive.
    readonly property var mark: root.one ? Worker.markOf(root.one) : null
    readonly property string stands: root.one ? Words.stands(root.mark, root.one.folder) : ""
    readonly property bool some: root.files.some(file => file.away)
    readonly property string about: {
        const scene = root.scene;
        if (scene.scene !== "" && scene.take !== "")
            return qsTr("Scene %1, take %2").arg(scene.scene).arg(scene.take);
        if (scene.scene !== "" || scene.take !== "")
            return scene.scene !== "" ? qsTr("Scene %1").arg(scene.scene) : qsTr("Take %1").arg(scene.take);
        if (root.none)
            return root.view.bin || root.view.searching ? "" : Words.inside(root.view.files);
        if (root.one && root.one.folder)
            return root.all.files === undefined ? "" : root.all.files === 0 ? qsTr("Empty") : Words.many(root.all.files, "files");
        return root.one && !["video", "image", "audio"].includes(root.one.kind) ? root.known.type || "" : "";
    }
    readonly property var rows: {
        const one = root.one, known = root.known, out = [], add = (name, value) => { if (value) out.push([name, value]); };
        if (root.none) {
            add(qsTr("All in it"), root.all.size > 0 ? Plan.sizeText(root.all.size) : "");
            if (root.drive && root.drive.size > 0) {
                add(qsTr("Drive"), Plan.sizeText(root.drive.size));
                add(root.drive.locked ? qsTr("You can") : qsTr("Free"), root.drive.locked ? qsTr("only read it") : Plan.sizeText(root.drive.free));
            }
            return out;
        }
        add(qsTr("Length"), root.seconds > 0 ? Plan.lengthText(root.seconds) : "");
        if (!one) {
            add(qsTr("Size"), Plan.sizeText(root.all.size !== undefined ? root.all.size : root.files.reduce((sum, file) => sum + file.size, 0)));
            return out;
        }
        add(qsTr("Picture"), Plan.pictureText(known.width || 0, known.height || 0, known.rate || 0));
        add(qsTr("Size"), one.folder ? (root.all.files > 0 ? Plan.sizeText(root.all.size) : "") : Plan.sizeText(one.size));
        if (known.shot > 0)
            add(root.film || one.kind === "image" ? qsTr("Shot") : qsTr("Made"), Words.day(known.shot / 1000, false));
        else
            add(root.view.bin ? qsTr("Thrown away") : qsTr("Changed"), Words.day(one.changed, false));
        add(qsTr("Camera"), Plan.cameraText(known.camera));
        add(qsTr("Added on"), root.origin.path === one.path ? root.origin.device : "");
        if (one.from)
            add(qsTr("From"), Plan.nameOf(Plan.parentOf(one.from)));
        else if (root.view.searching)
            add(qsTr("In"), Plan.nameOf(Plan.parentOf(one.path)));
        return out;
    }

    Flickable {
        anchors.fill: parent
        contentHeight: column.height + 40
        interactive: contentHeight > height
        boundsBehavior: Flickable.StopAtBounds
        clip: interactive

        Column {
            id: column
            y: 20
            width: parent.width

            // The picture, or some of them behind each other when there are several.
            Item {
                id: stage
                // The name and the buttons below it stay in view.
                readonly property int most: Math.max(128, root.height - 340)
                property real shape: 1.6
                width: parent.width
                height: root.whole && root.one ? Math.round(Math.min(stage.most, stage.width / stage.shape)) : 128
                Loader {
                    active: root.shown !== null
                    visible: root.one !== null
                    anchors.horizontalCenter: parent.horizontalCenter
                    width: root.whole ? Math.min(stage.width, Math.round(stage.height * stage.shape)) : stage.width
                    height: parent.height
                    sourceComponent: FilePicture {
                        radius: 12
                        glyph: 40
                        badge: false
                        clear: 1
                        file: root.shown
                        room: stage.width
                        large: root.large.large === file.path && root.large.changed === file.changed ? Worker.address(root.large) : ""
                        onShapeChanged: stage.shape = shape
                    }
                }
                Repeater {
                    model: root.one ? [] : root.files.slice(0, 3).reverse()
                    Rectangle {
                        id: sheet
                        required property var modelData
                        required property int index
                        readonly property int behind: Math.min(3, root.files.length) - 1 - index
                        x: Math.round((stage.width - width - 18) / 2) + behind * 9
                        y: (2 - behind) * 9
                        width: Math.min(186, stage.width - 18)
                        height: 110
                        radius: 14
                        color: Look.ground
                        FilePicture {
                            anchors { fill: parent; margins: 2 }
                            radius: 12
                            glyph: 40
                            badge: false
                            clear: 1
                            file: sheet.modelData
                        }
                    }
                }
                Rectangle {
                    visible: root.none
                    anchors.fill: parent
                    radius: 12
                    color: Look.field
                    Glyph { anchors.centerIn: parent; size: 40; line: 1.3; name: root.view.bin ? "tray" : root.drive && root.drive.folder === root.view.folder ? (root.drive.card ? "card" : "disk") : root.view.folder === Worker.places.home ? "home" : Plan.signOf(root.view.title); color: Look.accent }
                }
            }
            Item { width: 1; height: 16 }
            Text {
                width: parent.width
                wrapMode: Text.WrapAtWordBoundaryOrAnywhere
                maximumLineCount: 3
                elide: Text.ElideRight
                textFormat: Text.PlainText
                text: root.name
                color: Look.ink
                font { family: Look.words; pixelSize: 18; weight: Font.DemiBold }
            }
            Text {
                visible: text !== ""
                width: parent.width
                topPadding: 6
                wrapMode: Text.Wrap
                maximumLineCount: 2
                elide: Text.ElideRight
                textFormat: Text.PlainText
                text: root.about
                color: Look.quiet
                font { family: Look.words; pixelSize: Look.text }
            }
            Text {
                visible: text !== ""
                width: parent.width
                topPadding: 6
                wrapMode: Text.Wrap
                maximumLineCount: 4
                elide: Text.ElideRight
                textFormat: Text.PlainText
                text: root.stands
                color: root.mark && ["noRoom", "never"].includes(root.mark.state) ? Look.warning : Look.quiet
                font { family: Look.words; pixelSize: Look.text }
            }
            Item { width: 1; height: root.rows.length > 0 ? 16 : 0 }
            Repeater {
                model: root.rows
                Item {
                    id: row
                    required property var modelData
                    width: column.width
                    height: 30
                    Text { id: what; anchors.verticalCenter: parent.verticalCenter; text: row.modelData[0]; color: Look.quiet; font { family: Look.words; pixelSize: Look.text } }
                    Text {
                        anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                        width: Math.min(implicitWidth, column.width - what.width - 12)
                        elide: Text.ElideMiddle
                        textFormat: Text.PlainText
                        text: row.modelData[1]
                        color: Look.ink
                        font { family: Look.numbers; pixelSize: Look.text; weight: Font.Medium }
                    }
                }
            }
            Column {
                visible: root.usedIn.length > 0
                width: parent.width
                topPadding: 14
                spacing: 6
                Text { text: qsTr("Used in"); color: Look.quiet; font { family: Look.words; pixelSize: Look.text } }
                Repeater {
                    model: root.usedIn
                    Text { required property string modelData; width: column.width; elide: Text.ElideRight; textFormat: Text.PlainText; text: modelData; color: Look.ink; font { family: Look.words; pixelSize: Look.text; weight: Font.Medium } }
                }
            }

            Item { width: 1; height: 24; visible: !root.none || empty.visible }
            PushButton {
                visible: !root.none
                width: parent.width
                height: 42
                main: true
                label: {
                    if (root.view.bin)
                        return qsTr("Bring back");
                    if (root.brings)
                        return root.one ? qsTr("Bring it here") : qsTr("Bring them here");
                    const first = root.view.offer.first;
                    return root.together && first && !root.some ? qsTr("Open in %1").arg(first.name.replace(/^(Aquarius|Miracle) /, "")) : qsTr("Open");
                }
                onUse: {
                    const first = root.view.offer.first;
                    if (root.view.bin)
                        root.view.bring();
                    else if (root.brings)
                        root.view.keep(root.files, true, false);
                    else if (root.together && first && !root.some)
                        root.view.openWith(first.id);
                    else
                        root.view.open(root.files);
                }
            }
            Item { width: 1; height: 10; visible: !root.none }
            Row {
                id: two
                visible: !root.none
                spacing: 10
                // A folder that has to be brought here first can be opened anyway.
                readonly property bool plays: root.one !== null && (!root.one.folder || root.brings) && !root.view.bin
                PushButton {
                    visible: two.plays
                    width: (column.width - 10) / 2
                    height: 40
                    label: root.one && root.one.folder ? qsTr("Open") : root.one && ["video", "audio"].includes(root.one.kind) ? qsTr("Play") : qsTr("Look")
                    onUse: root.one.folder ? root.view.open([root.one]) : root.view.peek()
                }
                PushButton {
                    id: share
                    width: two.plays ? (column.width - 10) / 2 : column.width
                    height: 40
                    label: root.view.bin ? qsTr("Delete for good") : qsTr("Share")
                    onUse: root.view.bin ? root.view.erase() : root.view.window.frame.popUnder(root.view.shareRows(), share)
                }
            }
            PushButton {
                id: empty
                visible: root.none && root.view.bin && Worker.places.bin > 0
                width: parent.width
                height: 42
                label: qsTr("Empty the Trash")
                onUse: root.view.emptyBin()
            }
        }
    }
}
