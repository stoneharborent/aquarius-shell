// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Windows step aside for a panel beside them, and come back afterwards.
//
// Opening and saving a file happens in a strip at the right (miracle/FilePanel.qml).
// A window that fills the screen or a half of it follows the free space by
// itself. One that floats doesn't, and would lie half under the panel. That one
// is moved to the left, made narrower if it has to be, and put back where it was
// once the strip is free again. Unless somebody moved it in the meantime.

import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

const GAP = 10;

const same = (a, b) => ['x', 'y', 'width', 'height'].every(side => Math.abs(a[side] - b[side]) < 2);
const measures = ({x, y, width, height}) => ({x, y, width, height});

// How much of the right side of its screen a window can't have.
function taken(window) {
    if (window.get_monitor() < 0)
        return 0;
    const screen = global.display.get_monitor_geometry(window.get_monitor());
    const free = window.get_work_area_current_monitor();
    return screen.x + screen.width - (free.x + free.width);
}

export class Beside {
    constructor() {
        this._windows = new Map();      // window: {was, put, heard: [signals]}
        const display = global.display;
        this._heard = [
            display.connect('window-created', (_display, window) => this._know(window)),
            display.connect('workareas-changed', () => this._windows.forEach((_one, window) => this._fit(window))),
        ];
        global.get_window_actors().forEach(actor => this._know(actor.metaWindow));
    }

    // By the time the free space is smaller, the engine has already pushed the
    // windows aside. So where they stand is written down before that.
    _know(window) {
        if (this._windows.has(window) || window.get_window_type() !== Meta.WindowType.NORMAL || window.is_override_redirect())
            return;
        const one = {was: measures(window.get_frame_rect()), put: null};
        const note = () => {
            if (!one.put && taken(window) <= 0)
                one.was = measures(window.get_frame_rect());
            else if (one.put && one.waits)
                one.put = measures(window.get_frame_rect());
        };
        one.heard = [
            window.connect('position-changed', note),
            window.connect('size-changed', note),
            window.connect('unmanaged', () => this._forget(window)),
        ];
        this._windows.set(window, one);
    }

    _forget(window) {
        const one = this._windows.get(window);
        this._windows.delete(window);
        one.heard.forEach(signal => window.disconnect(signal));
        if (one.waits)
            GLib.source_remove(one.waits);
    }

    _fit(window) {
        const one = this._windows.get(window);
        if (!window.allows_move() || window.fullscreen)
            return;
        const now = window.get_frame_rect();
        if (taken(window) <= 0) {
            const {put, was} = one;
            one.put = null;
            if (put && same(now, put))
                this._put(window, was);
            return;
        }
        const free = window.get_work_area_current_monitor();
        const edge = free.x + free.width - GAP;
        // Stands beside it, or is as wide as the free space and follows by itself.
        if (one.put || one.was.x + one.was.width <= edge || now.x <= free.x && now.x + now.width <= free.x + free.width)
            return;
        const width = window.allows_resize() ? Math.min(now.width, edge - free.x - GAP) : now.width;
        one.put = {x: Math.max(free.x + GAP, edge - width), y: now.y, width, height: now.height};
        this._put(window, one.put);
        // An app may have a smallest size. What counts is what it became.
        one.waits = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {
            one.waits = 0;
            return GLib.SOURCE_REMOVE;
        });
    }

    _put(window, {x, y, width, height}) {
        window.move_resize_frame(false, x, y, width, height);
    }

    stop() {
        this._heard.forEach(signal => global.display.disconnect(signal));
        [...this._windows.keys()].forEach(window => this._forget(window));
    }
}
