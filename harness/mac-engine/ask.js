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
    // GNOME only listens to the program that owns this name. If the real one is
    // running it has to make room first; it starts again when somebody needs it.
    const bus = Gio.DBus.session;
    const NAME = "org.freedesktop.portal.Desktop";
    const daemon = (what, kind) => bus.call_sync("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", what,
        new GLib.Variant("(s)", [NAME]), new GLib.VariantType(kind), Gio.DBusCallFlags.NONE, -1, null).deepUnpack()[0];
    const loop = new GLib.MainLoop(null, false);
    const real = daemon("NameHasOwner", "(b)") ? daemon("GetConnectionUnixProcessID", "(u)") : 0;
    Gio.bus_own_name_on_connection(bus, NAME, Gio.BusNameOwnerFlags.NONE, () => loop.quit(), null);
    if (real)
        GLib.spawn_command_line_sync(`kill ${real}`);
    GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 10, () => { loop.quit(); return GLib.SOURCE_REMOVE; });
    loop.run();
    GLib.usleep(1000000);      // GNOME hears about the new owner a moment later
    const answer = bus.call_sync("org.gnome.Shell", "/org/freedesktop/portal/desktop", "org.freedesktop.impl.portal.Access", "AccessDialog",
        new GLib.Variant("(osssssa{sv})", ["/org/miracle/ask", "", "", "May Editor use your camera?", "You can change this later in Settings.", "",
            { deny_label: new GLib.Variant("s", "Not now"), grant_label: new GLib.Variant("s", "Allow") }]),
        null, Gio.DBusCallFlags.NONE, 60000, null).deepUnpack();
    print(`answer: ${answer[0] === 0 ? "allowed" : "not allowed"}`);
}
