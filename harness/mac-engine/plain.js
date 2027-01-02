// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// A window of one color and nothing in it, for installed.sh:  gjs -m plain.js
// With "whole" behind it, it has the whole screen from the start (miracle-panels.sh).
// Wherever another color is, something lies over it.
import Gdk from "gi://Gdk?version=4.0";
import Gio from "gi://Gio";
import Gtk from "gi://Gtk?version=4.0";
import System from "system";

const app = new Gtk.Application({ application_id: "io.github.stoneharborent.Plain", flags: Gio.ApplicationFlags.FLAGS_NONE });
app.connect("activate", () => {
    const style = new Gtk.CssProvider();
    style.load_from_data("window { background: #ff00ff; box-shadow: none; border-radius: 0; }", -1);
    Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), style, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
    const window = new Gtk.ApplicationWindow({ application: app, title: "Plain", decorated: false, default_width: 700, default_height: 400 });
    if (System.programArgs.includes("whole"))
        window.fullscreen();
    window.present();
});
app.run([]);
