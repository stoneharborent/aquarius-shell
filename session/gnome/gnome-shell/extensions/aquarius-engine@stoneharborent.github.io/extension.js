// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Runs INSIDE GNOME Shell, and only in the "aquarius" session mode. It makes
// GNOME draw nothing, so that the Aquarius Shell is the only desktop on screen.
//
// The licence differs from the rest of this repository because GNOME Shell is
// GPL and this file is loaded into it. The Aquarius Shell itself is a separate
// program and stays Apache-2.0.

import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export default class AquariusEngine {
    enable() {
        // Hiding the bar is not enough: GNOME would keep its strip of screen
        // reserved, and ours would sit under an empty gap.
        const box = Main.layoutManager.panelBox;
        Main.layoutManager.untrackChrome(box);
        box.hide();

        // GNOME looks after the keys for volume and brightness, and would show
        // its own sign for them. Ours is drawn by our desktop. It hears about
        // the volume by itself. The brightness is written down for it here.
        const osd = Main.osdWindowManager;
        this._show = osd._showOsdWindow;
        osd._showOsdWindow = (monitor, icon, label, level, most) => {
            if (!icon?.to_string()?.includes('brightness') || typeof level !== 'number')
                return;
            const light = Math.min(1, level / (most > 0 ? most : 1));
            try {
                GLib.file_set_contents(`${GLib.get_user_runtime_dir()}/miracleos-level.json`,
                    JSON.stringify({light, at: Date.now()}));
            } catch (error) {
                logError(error);
            }
        };
    }

    disable() {
        Main.osdWindowManager._showOsdWindow = this._show;
        const box = Main.layoutManager.panelBox;
        box.show();
        Main.layoutManager.trackChrome(box, {
            affectsStruts: true,
            trackFullscreen: true,
        });
    }
}
