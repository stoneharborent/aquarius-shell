// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Every question in the middle of the screen, in the look of our desktop.
//
// GNOME asks for passwords and permissions itself: to install something, to
// unlock a drive or the keyring, to let an app use the camera. It does that
// safely and it does it well, so it keeps doing it. Only what a person sees is
// ours: one pane in the middle, the rest dimmed, our words where GNOME's are
// stiff. The colours come from our desktop, which writes them down whenever they
// change (see miracle/Look.qml).

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as NetworkAgent from 'resource:///org/gnome/shell/ui/components/networkAgent.js';

const RUN = GLib.get_user_runtime_dir();
const LOOK = `${RUN}/miracleos-look.json`;
const STYLE = `${RUN}/miracleos-questions.css`;
const USER_CANCELED = 1;        // Shell.NetworkAgentResponse.USER_CANCELED

const style = c => `
.modal-dialog {
  background-color: ${c.pane}; border: 1px solid ${c.edge}; border-radius: 26px;
  box-shadow: 0 24px 50px 0 rgba(0,0,0,.45); color: ${c.ink};
  font-family: Figtree, "Adwaita Sans", sans-serif; font-size: 15px;
  min-width: 378px; padding: 30px 40px; spacing: 22px;
}
.modal-dialog.prompt-dialog, .modal-dialog.end-session-dialog { width: 378px; }
.modal-dialog .modal-dialog-content-box { margin: 0; max-width: 460px; padding: 0; spacing: 18px; }
.modal-dialog .miracle-sign { background-color: ${c.field}; border-radius: 16px; color: ${c.ink}; padding: 15px; icon-size: 30px; }
.modal-dialog .message-dialog-content { spacing: 8px; }
.modal-dialog .message-dialog-title, .modal-dialog .message-dialog-title.lightweight {
  color: ${c.ink}; font-size: 21px; font-weight: 600; text-align: center;
}
.modal-dialog .message-dialog-description { color: ${c.quiet}; font-size: 15px; font-weight: 400; text-align: center; }

.modal-dialog StEntry, .modal-dialog .prompt-dialog-password-entry {
  background-color: ${c.field}; border: 1px solid ${c.edge}; border-radius: 14px; box-shadow: none;
  caret-color: ${c.accent}; color: ${c.ink}; font-size: 15px; min-height: 24px; padding: 11px 15px; width: 346px;
  selected-color: ${c.chosenInk}; selection-background-color: ${c.chosen};
}
.modal-dialog StEntry:focus { border: 2px solid ${c.accent}; padding: 10px 14px; }
.modal-dialog StEntry StLabel.hint-text { color: ${c.quiet}; }
.modal-dialog StEntry StIcon { color: ${c.quiet}; }
.modal-dialog .prompt-dialog-password-grid .prompt-dialog-password-entry:ltr { margin-left: 0; }
.modal-dialog .prompt-dialog-error-label, .modal-dialog .caps-lock-warning-label {
  background-color: transparent; color: ${c.warning}; font-size: 13px; font-weight: 500; padding: 4px; text-align: center;
}
.modal-dialog .prompt-dialog-info-label { background-color: transparent; color: ${c.quiet}; font-size: 13px; padding: 4px; text-align: center; }
.modal-dialog .prompt-dialog-null-label { color: transparent; font-size: 13px; padding: 4px; }
.modal-dialog .polkit-dialog-user-root-label { color: ${c.quiet}; font-size: 15px; font-weight: 500; }
.modal-dialog .check-box StLabel { color: ${c.ink}; font-size: 14px; }

.modal-dialog .modal-dialog-button-box { padding: 0; }
.modal-dialog .modal-dialog-button-box .modal-dialog-button {
  background-color: ${c.button}; border: none; border-radius: 14px; box-shadow: none; color: ${c.ink}; margin: 0;
  font-size: 15px; font-weight: 600; min-height: 46px; padding: 0 16px;
}
.modal-dialog .modal-dialog-button-box .modal-dialog-button:hover { background-color: ${c.lit}; }
.modal-dialog .modal-dialog-button-box .modal-dialog-button:focus { box-shadow: inset 0 0 0 2px ${c.accent}; }
.modal-dialog .modal-dialog-button-box .modal-dialog-button:last-child { background-color: ${c.chosen}; color: ${c.chosenInk}; }
.modal-dialog .modal-dialog-button-box .modal-dialog-button:last-child:focus { box-shadow: inset 0 0 0 2px ${c.ink}; }
.modal-dialog .modal-dialog-button-box .modal-dialog-button:last-child:insensitive { background-color: ${c.waiting}; color: ${c.quiet}; }

.lightbox { background-color: ${c.behind}; }
`;

export class Questions {
    constructor(folder) {
        this._folder = folder;
        this._file = Gio.File.new_for_path(LOOK);
        this._style = Gio.File.new_for_path(STYLE);
        this._watch = this._file.monitor_file(Gio.FileMonitorFlags.NONE, null);
        this._watch.connect('changed', () => this._paint());
        this._paint();

        const self = this;
        const dialog = ModalDialog.ModalDialog.prototype;
        this._open = dialog.open;
        dialog.open = function (...args) {
            try {
                self._dress(this);
            } catch (error) {
                logError(error, 'a question keeps its own clothes');
            }
            return self._open.apply(this, args);
        };

        // A Wi-Fi password is asked for on the Wi-Fi page, in the row of that
        // network. Without this, GNOME would ask for it as well.
        const agent = NetworkAgent.Component.prototype;
        this._ask = agent._handleRequest;
        this._note = agent._showNotification;
        const wifi = (connection, part) => part === '802-11-wireless-security' &&
            ['wpa-psk', 'sae'].includes(connection.get_setting_wireless_security()?.get_key_mgmt());
        agent._handleRequest = function (id, connection, part, ...rest) {
            if (wifi(connection, part))
                this._native.respond(id, USER_CANCELED);
            else
                self._ask.call(this, id, connection, part, ...rest);
        };
        agent._showNotification = function (id, connection, part, ...rest) {
            if (wifi(connection, part))
                this._native.respond(id, USER_CANCELED);
            else
                self._note.call(this, id, connection, part, ...rest);
        };
    }

    _theme() {
        return St.ThemeContext.get_for_stage(global.stage).get_theme();
    }

    _paint() {
        let colours;
        try {
            const [, text] = this._file.load_contents(null);
            colours = JSON.parse(new TextDecoder().decode(text));
        } catch {
            return;     // Our desktop hasn't started yet. It writes this soon.
        }
        this._theme().unload_stylesheet(this._style);
        GLib.file_set_contents(STYLE, style(colours));
        this._theme().load_stylesheet(this._style);
    }

    _dress(dialog) {
        if (dialog._miracle)
            return;
        dialog._miracle = true;

        // The same shade everywhere, not darker towards the corners.
        const shade = dialog._lightbox;
        if (shade?._radialEffect) {
            shade.remove_effect_by_name('radial');
            shade._radialEffect = false;
            shade._fadeFactor = 0.55;
            shade.set({opacity: 0, style_class: 'lightbox'});
        }

        if (!dialog.dialogLayout._dialog.has_style_class_name('prompt-dialog'))
            return;
        dialog.contentLayout.insert_child_at_index(new St.Icon({
            style_class: 'miracle-sign',
            gicon: Gio.icon_new_for_string(`${this._folder.get_path()}/lock-symbolic.svg`),
            x_align: Clutter.ActorAlign.CENTER,
        }), 0);

        // The one that asks for your password before something is changed.
        if (!dialog.actionId || !dialog._userLabel)
            return;
        const user = dialog._userLabel.get_parent();
        if (dialog._userLabel.text)
            dialog._userAvatar.hide();      // somebody else's password
        else
            user.hide();
        if (dialog._user?.get_user_name() === GLib.get_user_name())
            user.hide();
        if (!GLib.get_language_names()[0].startsWith('en') && GLib.get_language_names()[0] !== 'C')
            return;
        const words = dialog.contentLayout.get_children().find(child => child.title);
        words.title = 'Your password, please';
        words.description = dialog.message.replace(/^Authentication is (?:required|needed) to /, 'It is needed to ');
        dialog._cancelButton.label = 'Not now';
        dialog._okButton.label = 'Go ahead';
    }

    stop() {
        this._watch.cancel();
        this._theme().unload_stylesheet(this._style);
        ModalDialog.ModalDialog.prototype.open = this._open;
        NetworkAgent.Component.prototype._handleRequest = this._ask;
        NetworkAgent.Component.prototype._showNotification = this._note;
    }
}
