// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The keys that open a panel of our desktop. Only the engine hears a key before
// the app in front does, so it listens for them and asks our desktop.
//
// GNOME uses some of these itself. In our session it doesn't: see
// session/miracleos/dconf/defaults.
//
// The Mac keyboard comes in two steps. Miracle Keys turns Command-Shift-3 and 4
// into Print and Shift-Print, and leaves Command-Space alone.

import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const KEYS = {
    '<Super>space': ['toggle', 'search'],
    'Print': ['toggle', 'shot'],
    '<Shift>Print': ['toggle', 'shot'],
    '<Super><Shift>5': ['toggle', 'shot'],
};

export class Keys {
    constructor() {
        this._held = new Map();         // the engine's number -> what to ask
        for (const [key, ask] of Object.entries(KEYS)) {
            const action = global.display.grab_accelerator(key, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT);
            if (action === Meta.KeyBindingAction.NONE) {
                console.warn(`${key} belongs to somebody else`);
                continue;
            }
            const name = Meta.external_binding_name_for_action(action);
            Main.wm.allowKeybinding(name, Shell.ActionMode.NORMAL);
            this._held.set(action, ask);
        }
        this._heard = global.display.connect('accelerator-activated', (_display, action) => {
            const ask = this._held.get(action);
            if (!ask)
                return;
            try {
                Gio.Subprocess.new(['miracleos-desktop', ...ask], Gio.SubprocessFlags.NONE);
            } catch (error) {
                logError(error, 'our desktop could not be asked');
            }
        });
    }

    stop() {
        global.display.disconnect(this._heard);
        for (const action of this._held.keys())
            global.display.ungrab_accelerator(action);
        this._held.clear();
    }
}
