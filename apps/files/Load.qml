// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Load: files that are pulled along with the mouse, and where they may go
// =============================================================================
// It is a real drag of the whole desktop, so files can go into any other app, and
// files from there can come here. On the same drive they move, on another one
// they are copied, and with Control they are always copied.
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
        }, Qt.size(stack.width * Screen.devicePixelRatio, stack.height * Screen.devicePixelRatio));
    }

    // The paths of what hangs from the mouse. Only what is really a file.
    function pathsOf(event: var): var {
        return root.ours ? Memory.carried.map(file => file.path)
            : Array.from(event.urls || []).map(String).filter(url => url.startsWith("file:///")).map(url => decodeURIComponent(url.slice(7)));
    }
    // Says whether it can go there.
    function enter(event: var, folder: string): bool {
        const paths = root.pathsOf(event), copying = !root.ours || event.proposedAction === Qt.CopyAction;
        const fits = folder.startsWith("trash:") ? paths.some(path => !path.startsWith("trash:")) : Plan.goingTo(paths, folder, copying).length > 0;
        event.accepted = fits;
        return fits;
    }
    function letGo(event: var, folder: string): void {
        const paths = root.pathsOf(event);
        if (paths.length === 0)
            return;
        event.accept(root.ours ? event.proposedAction : Qt.CopyAction);
        // From another app it is only ours to copy, unless both are on the same drive.
        root.view.dropped(paths, folder, root.ours && event.proposedAction !== Qt.CopyAction ? Qt.MoveAction : Qt.CopyAction);
    }

    Item {
        id: source
        Drag.dragType: Drag.Automatic
        Drag.supportedActions: Qt.CopyAction | Qt.MoveAction
        Drag.proposedAction: Qt.MoveAction
        Drag.hotSpot: Qt.point(70, 44)
        Drag.mimeData: ({ "text/uri-list": Memory.carried.map(file => "file://" + (file.real || file.path).split("/").map(encodeURIComponent).join("/")).join("\r\n") + "\r\n" })
        Drag.onDragFinished: {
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
                        readonly property string picture: Worker.fact(half.modelData.path).picture
                        width: 148 / Math.min(2, Memory.carried.length)
                        height: 68
                        clip: true
                        Glyph { anchors.centerIn: parent; size: 26; name: Plan.glyphOf(half.modelData); color: half.modelData.folder ? Look.accent : Look.quiet }
                        Image {
                            anchors.fill: parent
                            fillMode: Image.PreserveAspectCrop
                            source: half.picture ? "file://" + half.picture.split("/").map(encodeURIComponent).join("/") : ""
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
