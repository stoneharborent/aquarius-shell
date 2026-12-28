// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Runs INSIDE GNOME Shell, and only in the "aquarius" session mode. It makes
// GNOME draw nothing, so that the Aquarius Shell is the only desktop on screen.
//
// The licence differs from the rest of this repository because GNOME Shell is
// GPL and this file is loaded into it. The Aquarius Shell itself is a separate
// program and stays Apache-2.0.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {getInputSourceManager} from 'resource:///org/gnome/shell/ui/status/keyboard.js';

import {Beside} from './beside.js';
import {Keys} from './keys.js';
import {Pictures} from './pictures.js';
import {Questions} from './questions.js';

const PLACE = 'org.freedesktop.Notifications';
const PATH = '/org/freedesktop/Notifications';

// GNOME's own apps hand their notifications to GNOME Shell by a way of their
// own, and GNOME Shell keeps that way to itself. Since it draws nothing here,
// they would never be seen. So each of them is passed on to our desktop, the way
// every other app does it, and what a person does with it is passed back.
class PassOn {
    constructor() {
        this._out = new Map();      // our desktop's number -> GNOME's notification
        this._known = new Map();    // a source -> the signal we listen to
        this._bus = Gio.DBus.session;
        this._heard = this._bus.signal_subscribe(PLACE, PLACE, null, PATH, null,
            Gio.DBusSignalFlags.NONE, (_bus, _from, _path, _place, name, values) => {
                const [id, what] = values.deepUnpack();
                const notification = this._out.get(id);
                if (!notification)
                    return;
                if (name === 'ActionInvoked') {
                    const button = /^button-(\d+)$/.exec(what);
                    if (button)
                        notification.actions[Number(button[1])]?.activate();
                    else
                        notification.activate();
                } else if (name === 'NotificationClosed') {
                    this._out.delete(id);
                    notification.destroy();
                }
            });
        this._added = Main.messageTray.connect('source-added', (_tray, source) => this._listen(source));
        Main.messageTray.getSources().forEach(source => this._listen(source));
    }

    _listen(source) {
        this._known.set(source, source.connect('notification-added',
            (_source, notification) => this._pass(source, notification)));
        source.connect('destroy', () => this._known.delete(source));
        source.notifications.forEach(notification => this._pass(source, notification));
    }

    _pass(source, notification) {
        const actions = ['default', ''];
        notification.actions.forEach((action, i) => actions.push(`button-${i}`, action.label));
        const hints = {
            // GNOME has four steps, everybody else three: low, normal, critical.
            'urgency': new GLib.Variant('y', [0, 1, 1, 2][notification.urgency] ?? 1),
        };
        if (source._appId)
            hints['desktop-entry'] = new GLib.Variant('s', source._appId);
        const icon = notification.gicon ?? source.icon;
        let gone = false;
        notification.connect('destroy', () => {
            gone = true;
            for (const [id, other] of this._out) {
                if (other === notification) {
                    this._out.delete(id);
                    this._close(id);
                }
            }
        });
        this._bus.call(PLACE, PATH, PLACE, 'Notify',
            new GLib.Variant('(susssasa{sv}i)', [source.title ?? '', 0,
                icon instanceof Gio.ThemedIcon ? icon.names[0] : '',
                notification.title ?? '', notification.body ?? '', actions, hints, -1]),
            new GLib.VariantType('(u)'), Gio.DBusCallFlags.NO_AUTO_START, -1, null, (bus, result) => {
                try {
                    const [id] = bus.call_finish(result).deepUnpack();
                    if (gone)
                        this._close(id);
                    else
                        this._out.set(id, notification);
                } catch (error) {
                    logError(error, 'our desktop did not take a notification');
                }
            });
    }

    _close(id) {
        this._bus.call(PLACE, PATH, PLACE, 'CloseNotification', new GLib.Variant('(u)', [id]),
            null, Gio.DBusCallFlags.NO_AUTO_START, -1, null, null);
    }

    stop() {
        this._bus.signal_unsubscribe(this._heard);
        Main.messageTray.disconnect(this._added);
        this._known.forEach((signal, source) => source.disconnect(signal));
        this._known.clear();
        this._out.clear();
    }
}

// At the start GNOME lets everything grow out of the middle of the screen. Behind our
// desktop there is only black, and that would be a black box opening over the light
// login screen. So it keeps its full size, and only fades in.
function keepSize() {
    const layout = Main.layoutManager;
    if (!layout._startingUp)
        return;
    const {uiGroup} = layout;
    const full = () => uiGroup.set_scale(1, 1);
    // Usually GNOME hasn't begun yet. If it has, only the size is told where to start.
    const growing = ['scale-x', 'scale-y'].map(name => uiGroup.get_transition(name)).filter(one => one);
    if (growing.length > 0) {
        growing.forEach(one => one.interval.set_initial(1.0));
        return;
    }
    full();
    const prepared = layout.connect('startup-prepared', full);
    const complete = layout.connect('startup-complete', () => {
        layout.disconnect(prepared);
        layout.disconnect(complete);
    });
}

export default class AquariusEngine extends Extension {
    enable() {
        keepSize();

        // Hiding the bar is not enough: GNOME would keep its strip of screen
        // reserved, and ours would sit under an empty gap.
        const box = Main.layoutManager.panelBox;
        Main.layoutManager.untrackChrome(box);
        box.hide();

        // GNOME reads which keyboard somebody has when it draws the sign for it in
        // its bar. There is no such sign here, and every keyboard would be American.
        getInputSourceManager().reload();

        this._passOn = new PassOn();
        this._questions = new Questions(this.dir);
        this._pictures = new Pictures();
        this._beside = new Beside();
        this._keys = new Keys();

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
        this._passOn.stop();
        this._passOn = null;
        this._questions.stop();
        this._questions = null;
        this._pictures.stop();
        this._pictures = null;
        this._keys.stop();
        this._keys = null;
        this._beside.stop();
        this._beside = null;
        Main.osdWindowManager._showOsdWindow = this._show;
        const box = Main.layoutManager.panelBox;
        box.show();
        Main.layoutManager.trackChrome(box, {
            affectsStruts: true,
            trackFullscreen: true,
        });
    }
}
