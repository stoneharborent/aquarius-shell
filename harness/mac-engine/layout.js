// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// Says which keyboard layouts an app is told about. Until it has been told, the
// toolkit answers with an American keyboard, so it waits and gives the last answer.
//     gjs -m layout.js
import Gdk from "gi://Gdk?version=4.0";
import GLib from "gi://GLib";
import Gtk from "gi://Gtk?version=4.0";

Gtk.init();
const loop = new GLib.MainLoop(null, false);
const names = () => Gdk.Display.get_default().get_default_seat()?.get_keyboard()?.get_layout_names() ?? [];
const first = names().join(", ");
let left = 80;
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
    if (names().join(", ") === first && left-- > 0)
        return GLib.SOURCE_CONTINUE;
    print(names().join(", "));
    loop.quit();
    return GLib.SOURCE_REMOVE;
});
loop.run();
