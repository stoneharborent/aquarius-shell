// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// An app with one window, for miracle-desk.sh:  gjs -m single.js
// It behaves like Firefox when that brings its window back: the window is put away before anybody
// has seen it. And like the Calculator of old, it opens no second one: started again, it only
// wakes the one it has.
import Gio from "gi://Gio";
import Gtk from "gi://Gtk?version=4.0";

const app = new Gtk.Application({ application_id: "io.github.stoneharborent.Single", flags: Gio.ApplicationFlags.FLAGS_NONE });
app.connect("activate", () => {
    let window = app.get_active_window();
    if (!window) {
        window = new Gtk.ApplicationWindow({ application: app, title: "The only one", default_width: 500, default_height: 300 });
        window.minimize();
    }
    window.present();
});
app.run([]);
