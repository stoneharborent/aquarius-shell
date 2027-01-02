// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Where the windows are, and still pictures of the screen.
//
// Our desktop draws what a person uses to take a picture (miracle/ShotPanel.qml).
// Some things only the engine can do: say where every window is, and make a
// picture of one window by itself, whatever lies on top of it, with its round
// corners cut out. Put windows on another screen. And say what is under the
// mouse, because a drag that ends on an app that doesn't listen tells nobody
// where that was. Apps in a sandbox can't reach this. Apps outside of one could
// always take pictures by the same way the desktop's own small pictures use.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

const PATH = '/io/github/stoneharborent/Miracle/Pictures';
// Read once and kept, although this door is made anew after every unlocking. Why: miracle/files.js.
const PLACE = Gio.DBusInterfaceInfo.new_for_xml(`
<node>
  <interface name="io.github.stoneharborent.Miracle.Pictures">
    <method name="Windows"><arg type="s" direction="out" name="windows"/></method>
    <method name="Move"><arg type="s" direction="in" name="windows"/></method>
    <method name="Under"><arg type="s" direction="out" name="under"/></method>
    <method name="Take">
      <arg type="s" direction="in" name="file"/>
      <arg type="t" direction="in" name="window"/>
      <arg type="ai" direction="in" name="area"/>
    </method>
  </interface>
</node>`);

const later = (object, method, ...args) => new Promise((done, failed) =>
    object[method](...args, (_source, result) => {
        try {
            done(object[`${method}_finish`](result));
        } catch (error) {
            failed(error);
        }
    }));

export class Pictures {
    constructor() {
        this._door = Gio.DBusExportedObject.wrapJSObject(PLACE, this);
        this._door.export(Gio.DBus.session, PATH);
    }

    // The one in front comes first.
    _windows() {
        return global.get_window_actors().map(actor => actor.metaWindow).reverse().filter(window =>
            !window.minimized && !window.is_override_redirect() && window.showing_on_its_workspace() &&
            [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.UTILITY].includes(window.get_window_type()));
    }

    Windows() {
        return JSON.stringify(this._windows().map(window => {
            const {x, y, width, height} = window.get_frame_rect();
            return {id: window.get_id(), title: window.get_title() ?? '', app: window.get_wm_class() ?? '', x, y, width, height};
        }));
    }

    // Puts windows on another screen: [{app, title, hidden, to: "HDMI-A-1"}]. Our
    // desktop can't name a window, only describe it. Where two look the same, the
    // one that isn't there yet is meant.
    Move(json) {
        const all = global.get_window_actors().map(actor => actor.metaWindow).filter(window => !window.is_override_redirect());
        for (const {app, title, hidden, to} of JSON.parse(json)) {
            const monitor = global.backend.get_monitor_manager().get_monitor_for_connector(to);
            if (monitor < 0)
                continue;
            const fits = all.filter(window => (window.get_wm_class() ?? '') === app && (window.get_title() ?? '') === title && window.get_monitor() !== monitor);
            const window = fits.find(one => one.minimized === hidden) ?? fits[0];
            if (!window)
                continue;
            all.splice(all.indexOf(window), 1);
            window.move_to_monitor(monitor);
        }
    }

    // The app under the mouse, and what is still held: its button, and Control. An
    // app that is in the middle of a drag isn't told about keys.
    Under() {
        const [x, y, keys] = global.get_pointer();
        const window = this._windows().find(one => {
            const area = one.get_frame_rect();
            return x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height;
        });
        return JSON.stringify({app: window?.get_wm_class() ?? '', held: (keys & Clutter.ModifierType.BUTTON1_MASK) !== 0,
            control: (keys & Clutter.ModifierType.CONTROL_MASK) !== 0});
    }

    async TakeAsync([file, id, area], invocation) {
        try {
            const target = Gio.File.new_for_path(file);
            GLib.mkdir_with_parents(target.get_parent().get_path(), 0o755);
            const stream = target.create(Gio.FileCreateFlags.NONE, null);
            try {
                if (id > 0)
                    await this._window(id, stream);
                else
                    await later(new Shell.Screenshot(), 'screenshot_area', ...area, stream);
            } catch (error) {
                target.delete(null);
                throw error;
            } finally {
                stream.close(null);
            }
            invocation.return_value(null);
        } catch (error) {
            logError(error, 'a picture of the screen');
            invocation.return_dbus_error('io.github.stoneharborent.Miracle.Failed', error.message);
        }
    }

    async _window(id, stream) {
        const window = this._windows().find(one => one.get_id() === id);
        if (!window)
            throw new Error('that window is gone');
        const actor = window.get_compositor_private();
        const texture = actor.paint_to_content(null).get_texture();
        // An app draws its own shadow around the window. That is left out.
        const all = window.get_buffer_rect();
        const part = window.get_frame_rect();
        const scale = texture.get_width() / all.width;
        await new Promise((done, failed) => Shell.Screenshot.composite_to_stream(texture,
            Math.round((part.x - all.x) * scale), Math.round((part.y - all.y) * scale),
            Math.round(part.width * scale), Math.round(part.height * scale),
            scale, null, 0, 0, 1, stream, (_source, result) => {
                try {
                    done(Shell.Screenshot.composite_to_stream_finish(result));
                } catch (error) {
                    failed(error);
                }
            }));
    }

    stop() {
        this._door.unexport();
    }
}
