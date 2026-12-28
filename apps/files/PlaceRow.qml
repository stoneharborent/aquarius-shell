// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// PlaceRow: one place in the column on the left
// =============================================================================
// `place` is { glyph, name, path, tail, drive, faint, does, menu }: `tail` is a number
// or a size at its end, `drive` can be ejected, and `faint` isn't open yet.
// =============================================================================
import QtQuick

import "../../miracle"

Rectangle {
    id: root

    required property var view
    required property var place

    readonly property bool on: !!root.place.path && root.view.way.length > 0 && root.view.way[0].folder === root.place.path
    readonly property color ink: root.on ? Look.chosenInk : Look.ink
    readonly property bool ejects: !!root.place.drive && root.place.drive.lets && hover.hovered

    width: 196
    height: 36
    radius: 11
    color: root.on ? Look.chosen : hover.hovered || drop.containsDrag && drop.fits ? Look.lit : "transparent"
    border { width: drop.containsDrag && drop.fits ? 2 : 0; color: Look.accent }
    opacity: root.place.faint ? 0.6 : 1

    Accessible.role: Accessible.PageTab
    Accessible.name: name.text
    Accessible.selected: root.on
    Accessible.onPressAction: root.use()

    function use(): void {
        if (root.place.does)
            root.place.does(root);
        else
            root.view.go(root.place.path);
    }

    Glyph { x: 12; anchors.verticalCenter: parent.verticalCenter; name: root.place.glyph; color: root.ink }
    Text {
        id: name
        x: 41
        width: parent.width - x - 12 - (tail.text !== "" || root.ejects ? tail.width + 8 : 0)
        anchors.verticalCenter: parent.verticalCenter
        elide: Text.ElideMiddle
        textFormat: Text.PlainText
        text: root.place.name
        color: root.ink
        font { family: Look.words; pixelSize: Look.text; weight: Font.Medium }
    }
    Text {
        id: tail
        visible: !root.ejects
        anchors { right: parent.right; rightMargin: 12; verticalCenter: parent.verticalCenter }
        text: root.place.tail || ""
        color: root.on ? root.ink : Look.quiet
        font { family: Look.numbers; pixelSize: Look.small }
    }
    HoverHandler { id: hover }
    Tap { onTapped: root.use() }
    Tap {
        acceptedButtons: Qt.RightButton
        onTapped: event => { if (root.place.menu) root.view.window.frame.pop(root.place.menu(), event.position.x, event.position.y, root); }
    }
    Rectangle {
        visible: root.ejects
        anchors { right: parent.right; rightMargin: 5; verticalCenter: parent.verticalCenter }
        width: 28
        height: 28
        radius: 8
        color: out.hovered ? Look.pill : "transparent"
        Accessible.role: Accessible.Button
        Accessible.name: qsTr("Eject")
        Accessible.onPressAction: Worker.tell({ eject: root.place.drive.id })
        Glyph { anchors.centerIn: parent; size: 17; name: "eject"; color: root.ink }
        HoverHandler { id: out }
        Tap { gesturePolicy: TapHandler.WithinBounds; onTapped: Worker.tell({ eject: root.place.drive.id }) }
    }
    DropArea {
        id: drop
        property bool fits: false
        anchors.fill: parent
        enabled: !!root.place.path
        onEntered: drag => {
            fits = root.view.load.enter(drag, root.place.path);
            open.restart();
        }
        onPositionChanged: drag => fits = root.view.load.enter(drag, root.place.path)
        onDropped: event => root.view.load.letGo(event, root.place.path)
        onExited: open.stop()
    }
    // Held over a place for a while, it opens. The Trash doesn't.
    Timer { id: open; interval: 900; onTriggered: if (drop.containsDrag && drop.fits && !root.place.path.startsWith("trash:")) root.view.go(root.place.path) }
}
