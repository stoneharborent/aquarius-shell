// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: GPL-2.0-or-later
//
// A window that Super and an arrow key made a half gets its own size back.
//
// GNOME's engine writes down where a window is before it fills the screen, and before
// somebody pulls it to the edge. With the keys it forgets that (Mutter 51.1), and then an
// app has to know its size by itself. Ours don't. So Files stayed as large as the half, and
// Super Down did nothing.

import Meta from 'gi://Meta';

const isHalf = window => window.maximized_vertically && !window.maximized_horizontally;
const isFree = window => !window.maximized_vertically && !window.maximized_horizontally;

export class Halves {
    constructor() {
        this._windows = new Map();      // window: {free, was, heard: [signals]}
        const display = global.display;
        this._heard = [
            display.connect('window-created', (_display, window) => this._know(window)),
            display.connect('grab-op-end', (_display, window) => this._letGo(window)),
        ];
        global.get_window_actors().forEach(actor => this._know(actor.metaWindow));
    }

    _know(window) {
        if (this._windows.has(window) || window.get_window_type() !== Meta.WindowType.NORMAL || window.is_override_redirect())
            return;
        this._windows.set(window, {free: isFree(window), was: null, heard: [
            window.connect('notify::maximized-vertically', () => this._changed(window)),
            window.connect('unmanaged', () => this._forget(window)),
        ]});
    }

    _forget(window) {
        this._windows.get(window).heard.forEach(signal => window.disconnect(signal));
        this._windows.delete(window);
    }

    // The engine says so before it moves the window. `was` counts from the corner of the
    // screen, because a half can also go to another screen.
    _changed(window) {
        const one = this._windows.get(window), wasFree = one.free, held = global.display.is_grabbed();
        one.free = isFree(window);
        if (window.get_monitor() < 0)
            return;
        const screen = global.display.get_monitor_geometry(window.get_monitor());
        if (isHalf(window) && wasFree && !held) {
            const {x, y, width, height} = window.get_frame_rect();
            one.was = {x: x - screen.x, y: y - screen.y, width, height};
        } else if (one.free && one.was) {
            const {x, y, width, height} = one.was;
            window.move_resize_frame(false, screen.x + x, screen.y + y, width, height);
            // Whoever pulls it away can still let go of it at an edge.
            if (!held)
                one.was = null;
        }
    }

    _letGo(window) {
        const one = this._windows.get(window);
        if (one?.free)
            one.was = null;
    }

    stop() {
        this._heard.forEach(signal => global.display.disconnect(signal));
        [...this._windows.keys()].forEach(window => this._forget(window));
    }
}
