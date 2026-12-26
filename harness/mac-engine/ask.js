// ask.js: asks a question the way an app would, and prints the answer
//
//   gjs -m ask.js password       a password, like the keyring does
//   gjs -m ask.js permission     may this app use the camera?
import Gcr from "gi://Gcr?version=4";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import System from "system";

if (System.programArgs[0] === "password") {
    const ask = Gcr.SystemPrompt.open(20, null);
    ask.set_title("Unlock the camera card");
    ask.set_message("Unlock the camera card?");
    ask.set_description("It holds 38 clips and is protected with a password.");
    ask.set_continue_label("Unlock");
    ask.set_cancel_label("Not now");
    print(`answer: ${ask.password(null)}`);
    ask.close(null);
} else {
    // GNOME only listens to the program that owns this name.
    const bus = Gio.DBus.session;
    Gio.bus_own_name_on_connection(bus, "org.freedesktop.portal.Desktop", Gio.BusNameOwnerFlags.NONE, null, null);
    const answer = bus.call_sync("org.gnome.Shell", "/org/freedesktop/portal/desktop", "org.freedesktop.impl.portal.Access", "AccessDialog",
        new GLib.Variant("(osssssa{sv})", ["/org/miracle/ask", "", "", "May Editor use your camera?", "You can change this later in Settings.", "",
            { deny_label: new GLib.Variant("s", "Not now"), grant_label: new GLib.Variant("s", "Allow") }]),
        null, Gio.DBusCallFlags.NONE, 60000, null).deepUnpack();
    print(`answer: ${answer[0] === 0 ? "allowed" : "not allowed"}`);
}
