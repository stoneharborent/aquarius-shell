// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Runs INSIDE GNOME Shell, and only in the "aquarius" session mode. It makes
// GNOME draw nothing, so that the Aquarius Shell is the only desktop on screen.
//
// The licence differs from the rest of this repository because GNOME Shell is
// GPL and this file is loaded into it. The Aquarius Shell itself is a separate
// program and stays Apache-2.0.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export default class AquariusEngine {
    enable() {
        // Hiding the bar is not enough: GNOME would keep its strip of screen
        // reserved, and ours would sit under an empty gap.
        const box = Main.layoutManager.panelBox;
        Main.layoutManager.untrackChrome(box);
        box.hide();
    }

    disable() {
        const box = Main.layoutManager.panelBox;
        box.show();
        Main.layoutManager.trackChrome(box, {
            affectsStruts: true,
            trackFullscreen: true,
        });
    }
}
