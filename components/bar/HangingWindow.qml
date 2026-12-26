// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// HangingWindow — a small card that hangs from something in the bar or the dock
// =============================================================================
// Quick Settings, and the right-click menus in the dock. Put the card inside,
// say what it hangs from, and set `visible`.
//
//     HangingWindow {
//         anchorItem: root      // hangs below it, or above it with `above: true`
//         Rectangle { ... }     // the card, sized by its implicit size
//     }
//
// WHY NOT A PopupWindow, WHICH THESE WERE UNTIL 2026-12-25
//   A PopupWindow with `grabFocus` asks the compositor to decide when the card
//   goes away. On GNOME's engine that was at once: the click arrived, the card
//   opened, and it was gone before anybody could see it. The Aquarius menu never
//   had that trouble, because it is its own see-through window over the desktop
//   and decides for itself. This is that same arrangement for everything else.
//
//   It also ends an old wrinkle. The bar and the dock stay outside this window,
//   so a second click on the button that opened a card reaches the button, and
//   simply closes the card again.
// =============================================================================
import QtQuick

import Quickshell
import Quickshell.Wayland

import "../../theme"

PanelWindow {
    id: root

    // What the card hangs from, and on which side.
    property Item anchorItem: null
    property bool above: false
    property int gap: Theme.qsPopupGap

    default property alias card: holder.data

    // Where the anchor is on the screen, worked out as the card opens. Both the
    // bar and the dock are centred on their screen (the bar fills it), so that
    // is all there is to know about where their windows are.
    property real anchorLeft: 0
    property real anchorWidth: 0

    function place(): void {
        const host = root.anchorItem ? root.anchorItem.QsWindow.window : null;
        if (!host)
            return;
        root.screen = host.screen;
        root.anchorLeft = (host.screen.width - host.width) / 2
            + root.anchorItem.mapToItem(null, 0, 0).x;
        root.anchorWidth = root.anchorItem.width;
    }

    function show(): void {
        root.place();
        root.visible = true;
    }

    visible: false
    color: "transparent"

    // Between the bar and the dock, and reserving nothing itself.
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    exclusionMode: ExclusionMode.Normal
    exclusiveZone: 0

    // For Escape. It has the keyboard only while it is on the screen.
    focusable: true
    Component.onCompleted: {
        if (this.WlrLayershell !== null)
            this.WlrLayershell.keyboardFocus = WlrKeyboardFocus.Exclusive;
    }
    onVisibleChanged: {
        if (root.visible)
            Qt.callLater(() => catcher.forceActiveFocus());
    }

    Item {
        id: catcher

        anchors.fill: parent
        focus: true

        Keys.onEscapePressed: root.visible = false

        // A click anywhere else puts it away.
        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            onClicked: root.visible = false
        }

        // Clicks on the card's own empty parts are not clicks elsewhere.
        MouseArea {
            x: holder.x
            y: holder.y
            width: holder.width
            height: holder.height
            acceptedButtons: Qt.LeftButton | Qt.RightButton
        }

        Item {
            id: holder

            width: childrenRect.width
            height: childrenRect.height

            // Under the bar, right edges line up. Over the dock, centres do.
            x: {
                const wanted = root.above
                    ? root.anchorLeft + (root.anchorWidth - holder.width) / 2
                    : root.anchorLeft + root.anchorWidth - holder.width;
                return Math.round(Math.max(root.gap,
                    Math.min(wanted, catcher.width - holder.width - root.gap)));
            }
            y: root.above ? catcher.height - holder.height - root.gap : root.gap
        }
    }
}
