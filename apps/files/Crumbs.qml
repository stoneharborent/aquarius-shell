// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Crumbs: the way to a folder that lies deeper, or the field to look for a name
// =============================================================================
// Every part of the way can be clicked, and files can be let go on it. When there
// isn't room for all of it, the middle goes away first.
// =============================================================================
import QtQuick

import "../../miracle"

Item {
    id: root

    required property var view

    height: 34

    FontMetrics { id: letters; font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold } }
    readonly property var parts: {
        const way = root.view.way.map(one => ({ name: one.name || qsTr("This computer"), folder: one.folder })), room = root.width - 44;
        const wide = list => list.reduce((sum, one) => sum + Math.min(200, letters.advanceWidth(one.name) + 18) + 16, 0);
        let list = way;
        for (let out = 1; wide(list) > room && out < way.length - 1; out++)
            list = [way[0], { name: "…", folder: way[out].folder }].concat(way.slice(out + 1));
        return list;
    }

    Rectangle {
        id: back
        visible: !root.view.searching
        width: 34
        height: 34
        radius: 10
        color: over.hovered ? Look.lit : "transparent"
        opacity: root.view.behind.length > 0 || root.view.way.length > 1 ? 1 : 0.4
        Accessible.role: Accessible.Button
        Accessible.name: qsTr("Back")
        Accessible.onPressAction: back.use()
        function use(): void { root.view.behind.length > 0 ? root.view.back() : root.view.up(); }
        Glyph { anchors.centerIn: parent; size: 17; name: "back"; color: Look.quiet }
        HoverHandler { id: over }
        Tap { onTapped: back.use() }
    }
    Row {
        visible: !root.view.searching
        x: 38
        Repeater {
            model: root.parts
            Row {
                id: one
                required property var modelData
                required property int index
                readonly property bool last: one.index === root.parts.length - 1
                Glyph { visible: one.index > 0; anchors.verticalCenter: parent.verticalCenter; size: 14; name: "right"; color: Look.quiet }
                Rectangle {
                    width: word.width + 16
                    height: 34
                    radius: 10
                    color: drop.containsDrag && drop.fits || hover.hovered && !one.last ? Look.lit : "transparent"
                    border { width: drop.containsDrag && drop.fits ? 2 : 0; color: Look.accent }
                    Accessible.role: Accessible.Link
                    Accessible.name: one.modelData.name
                    Accessible.onPressAction: root.view.go(one.modelData.folder)
                    Text {
                        id: word
                        anchors.centerIn: parent
                        width: Math.min(200, implicitWidth)
                        elide: Text.ElideMiddle
                        textFormat: Text.PlainText
                        text: one.modelData.name
                        color: one.last ? Look.ink : Look.quiet
                        font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                    }
                    HoverHandler { id: hover }
                    Tap { onTapped: root.view.go(one.modelData.folder) }
                    DropArea {
                        id: drop
                        property bool fits: false
                        anchors.fill: parent
                        enabled: !root.view.bin
                        onEntered: drag => fits = root.view.load.enter(drag, one.modelData.folder)
                        onPositionChanged: drag => fits = root.view.load.enter(drag, one.modelData.folder)
                        onDropped: event => root.view.load.letGo(event, one.modelData.folder)
                    }
                }
            }
        }
    }

    Loader {
        active: root.view.searching
        x: 6
        y: -2
        width: parent.width - 12
        sourceComponent: AskField {
            id: field
            height: 38
            glyph: "search"
            hint: qsTr("Find in %1").arg(root.view.title)
            tail: qsTr("Done")
            Component.onCompleted: field.forceActiveFocus()
            onTextChanged: wait.restart()
            onUseTail: root.view.searching = false
            onAccepted: {
                if (root.view.files.length > 0)
                    root.view.pick(root.view.paths[0], "only");
                root.view.forceActiveFocus();
            }
            Keys.onEscapePressed: root.view.searching = false
            Keys.onDownPressed: field.accepted()
            Timer { id: wait; interval: 180; onTriggered: root.view.search(field.text) }
        }
    }
}
