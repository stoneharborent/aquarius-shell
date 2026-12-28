// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Load: files that are pulled along with the mouse, and where they may go
// =============================================================================
// It is a real drag of the whole desktop, so files can go into any other app, and
// files from there can come here. On the same drive they move, on another one
// they are copied, and with Control they are always copied.
//
// One area for the whole window looks where they are, and not one for every place:
// whenever the mouse goes from one area to the next, or a folder opens under it, the
// engine hears "not here" for a moment. Who lets go just then loses what they carry.
// =============================================================================
import QtQuick

import "../../miracle"
import "plan.js" as Plan

Item {
    id: root

    required property var view

    // Whether they come from Files itself, from this window or another one.
    readonly property bool ours: Memory.carried.length > 0

    function carry(file: var): void {
        if (!root.view.isChosen[file.path])
            root.view.pick(file.path, "only");
        Memory.carried = root.view.picked;
        stack.grabToImage(result => {
            source.Drag.imageSource = result.url;
            source.Drag.active = true;
        });
    }

    // The paths of what hangs from the mouse. Only what is really a file.
    function pathsOf(event: var): var {
        return root.ours ? Memory.carried.map(file => file.path)
            : Array.from(event.urls || []).map(String).filter(url => url.startsWith("file:///")).map(url => decodeURIComponent(url.slice(7)));
    }
    // Whether they can go into this folder.
    function fits(event: var, folder: string): bool {
        const paths = root.pathsOf(event), copying = !root.ours || event.proposedAction === Qt.CopyAction;
        return folder.startsWith("trash:") ? paths.some(path => !path.startsWith("trash:")) : Plan.goingTo(paths, folder, copying).length > 0;
    }
    function letGo(event: var, folder: string): void {
        event.accept(root.ours ? event.proposedAction : Qt.CopyAction);
        // From another app it is only ours to copy, unless both are on the same drive.
        root.view.dropped(root.pathsOf(event), folder, root.ours && event.proposedAction !== Qt.CopyAction ? Qt.MoveAction : Qt.CopyAction);
    }

    // --- where they would go ---------------------------------------------------------
    readonly property var landings: []
    property Item over: null                    // the one under the mouse, if they fit
    property point mouse                        // where that is, in the window
    property var opened: null                   // where it was when a folder opened under it

    function aim(event: var): void {
        root.mouse = area.mapToItem(null, event.x, event.y);
        Qt.callLater(() => console.info("PULL aim", Date.now() % 1000000, Math.round(root.mouse.x), Math.round(root.mouse.y), "over", root.over ? root.over.folder + (root.over.wide ? " wide" : "") : "nothing", "opened", root.opened, "carried", Memory.carried.length, "landings", root.landings.length));
        // A folder that has just opened takes them itself, and not the one that happens to
        // lie under the mouse now.
        if (root.opened && Math.abs(root.mouse.x - root.opened.x) + Math.abs(root.mouse.y - root.opened.y) > 8)
            root.opened = null;
        const under = root.landings.filter(one => one.holds(root.mouse.x, root.mouse.y)), wide = under.find(one => one.wide), small = under.find(one => !one.wide);
        const landing = (root.opened ? wide || small : small || wide) || null;
        root.over = landing && root.fits(event, landing.folder) ? landing : null;
        event.accepted = root.over !== null;
    }
    function leave(): void {
        root.over = null;
        root.opened = null;
    }
    // Held over a folder for a while, it opens. The Trash doesn't.
    onOverChanged: root.over && !root.over.wide && !root.over.folder.startsWith("trash:") ? open.restart() : open.stop()
    Timer {
        id: open
        interval: 900
        onTriggered: {
            root.opened = root.mouse;
            console.info("PULL opens", Date.now() % 1000000, root.over.folder);
            root.view.go(root.over.folder);
        }
    }
    DropArea {
        id: area
        parent: root.view
        anchors.fill: parent
        onEntered: event => {
            root.aim(event);
            event.accepted = true;              // or it isn't told where the mouse goes from here
        }
        onPositionChanged: event => root.aim(event)
        onExited: { console.info("PULL left", Date.now() % 1000000); root.leave(); }
        onDropped: event => {
            root.aim(event);
            const landing = root.over;
            console.info("PULL dropped", Date.now() % 1000000, landing ? landing.folder : "nowhere", event.proposedAction);
            root.leave();
            if (landing)
                root.letGo(event, landing.folder);
        }
    }

    Item {
        id: source
        Drag.dragType: Drag.Automatic
        Drag.supportedActions: Qt.CopyAction | Qt.MoveAction
        Drag.proposedAction: Qt.MoveAction
        // Below the pointer, so that the name of the place it is over can still be read.
        Drag.hotSpot: Qt.point(-14, -6)
        Drag.mimeData: ({ "text/uri-list": Memory.carried.map(file => "file://" + (file.real || file.path).split("/").map(encodeURIComponent).join("/")).join("\r\n") + "\r\n" })
        Drag.onDragStarted: console.info("PULL starts", Date.now() % 1000000)
        Drag.onDragFinished: action => {
            console.info("PULL finished", Date.now() % 1000000, action);
            source.Drag.active = false;
            Memory.carried = [];
        }
    }
    // What hangs from the pointer: the first two next to each other, and how many.
    Item {
        id: stack
        x: -400                                 // never seen itself
        width: 160
        height: 82
        Rounded {
            y: 12
            width: 148
            height: 68
            radius: 10
            Rectangle { anchors.fill: parent; color: Look.asking }
            Row {
                Repeater {
                    model: root.ours ? Memory.carried.slice(0, 2) : []
                    Item {
                        id: half
                        required property var modelData
                        width: 148 / Math.min(2, Memory.carried.length)
                        height: 68
                        clip: true
                        Glyph { anchors.centerIn: parent; size: 26; name: Plan.glyphOf(half.modelData); color: half.modelData.folder ? Look.accent : Look.quiet }
                        Image {
                            anchors.fill: parent
                            fillMode: Image.PreserveAspectCrop
                            source: Worker.pictureOf(half.modelData.path)
                        }
                    }
                }
            }
        }
        Rectangle { y: 12; width: 148; height: 68; radius: 10; color: "transparent"; border { width: 2; color: Look.accent } }
        Rectangle {
            visible: Memory.carried.length > 1
            x: 160 - width
            width: Math.max(26, many.implicitWidth + 14)
            height: 26
            radius: 13
            color: Look.chosen
            Text { id: many; anchors.centerIn: parent; text: Memory.carried.length; color: Look.chosenInk; font { family: Look.numbers; pixelSize: 14; weight: Font.Medium } }
        }
    }
}
