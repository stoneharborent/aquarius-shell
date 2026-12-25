// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// QuickSettingsPopup — the panel as a window, hanging under the bar
// =============================================================================
// The panel itself (QuickSettingsPanel.qml) is just an Item and knows nothing
// about windows. This file hangs it under the status cluster and holds to the
// rule of one overlay at a time. The window is components/bar/HangingWindow.qml.
// =============================================================================
import QtQuick

import Quickshell

import "../../services"
import "../../theme"
import "../bar"

// A Scope, not an Item, and that matters: this thing has no size and must not
// take part in any layout. The bar's status cluster is a Row, and an Item
// declared inside a Row gets a slot and a spacing gap even when it draws
// nothing. Scope is Quickshell's own "container that is not a visual item",
// so a Row containing one is a Row containing nothing extra.
Scope {
    id: root

    // The bar item the panel hangs from.
    property Item anchorItem: null

    // Whether the panel is on screen. Read it, or use toggle().
    readonly property bool open: popup.visible

    // ---- one overlay at a time ----------------------------------------------
    // This window holds the keyboard while it is open, so nothing else in the
    // shell can be typed into (defect 1 in docs/first-run-on-hardware.md). The
    // shell's answer is a rule rather than a special case — opening any exclusive overlay closes the others — and
    // services/Overlays.qml holds it. Read that file's header first.
    //
    // Registering happens per INSTANCE, and there is one instance per monitor
    // (TopBar builds a whole bar per screen with Variants, and each bar carries
    // one of these anchored to its own status cluster). That is exactly why the
    // registry keeps a list: "close Quick Settings" has to mean every screen's.
    // Unregistering matters for the same reason — unplug a monitor and this
    // object is destroyed while the registry would otherwise still hold it.
    Component.onCompleted: Overlays.register(root, () => root.hide())
    Component.onDestruction: Overlays.unregister(root)

    function show() {
        // Before the surface goes up, so the palette (or the notifications
        // panel) has already let go of the keyboard by the time this asks for it.
        Overlays.claim(root);

        popup.show();
    }

    function hide() {
        popup.visible = false;
    }

    function toggle() {
        if (popup.visible)
            root.hide();
        else
            root.show();
    }

    HangingWindow {
        id: popup

        anchorItem: root.anchorItem

        QuickSettingsPanel {
            // Anything that would otherwise poll in the background only polls
            // while the panel is actually being looked at.
            live: popup.visible
        }
    }
}
