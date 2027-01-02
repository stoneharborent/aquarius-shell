// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// join-hidden.js: connect to a Wi-Fi network that doesn't say its name
// =============================================================================
// Quickshell only knows the networks it can see. This asks NetworkManager for
// one it can't. The name and the password come in as one line of JSON, so that
// they never show up in the list of running programs.
//
// Ends with 0 if it is connected, 3 if the password was wrong and 4 if there is
// no such network. In both of those cases it also forgets it again.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import System from "system";

const NAME = "org.freedesktop.NetworkManager";
const ROOT = "/org/freedesktop/NetworkManager";
const WIFI = 2;
const [CONNECTED, GONE] = [2, 4];
// The network is there, but it wants another password than it was given.
const REFUSED = [7, 8, 9, 10, 11];
const FAILED = 120;

const bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, null);
const call = (path, face, method, words = null) =>
    bus.call_sync(NAME, path, face, method, words, null, Gio.DBusCallFlags.NONE, 15000, null).recursiveUnpack();
const read = (path, face, what) =>
    call(path, "org.freedesktop.DBus.Properties", "Get", new GLib.Variant("(ss)", [face, what]))[0];

const line = new Gio.DataInputStream({ base_stream: Gio.File.new_for_path("/dev/stdin").read(null) }).read_line_utf8(null)[0];
const { name, password } = JSON.parse(line);

const device = read(ROOT, NAME, "Devices").find(path => read(path, `${NAME}.Device`, "DeviceType") === WIFI);
if (!device)
    System.exit(4);

const s = text => new GLib.Variant("s", text);
const settings = {
    connection: { id: s(name), type: s("802-11-wireless") },
    "802-11-wireless": { ssid: new GLib.Variant("ay", new TextEncoder().encode(name)), hidden: new GLib.Variant("b", true) },
};
if (password)
    settings["802-11-wireless-security"] = { "key-mgmt": s("wpa-psk"), psk: s(password) };

// Listen before asking, because a refusal can be over in a moment.
let refused = false;
bus.signal_subscribe(NAME, `${NAME}.Device`, "StateChanged", device, null, Gio.DBusSignalFlags.NONE, (_bus, _who, _path, _face, _name, words) => {
    const [state, , why] = words.recursiveUnpack();
    refused ||= state === FAILED && REFUSED.includes(why);
});

const [saved, active] = call(ROOT, NAME, "AddAndActivateConnection", new GLib.Variant("(a{sa{sv}}oo)", [settings, device, "/"]));

const loop = new GLib.MainLoop(null, false);
let connected = false;
let left = 120;
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
    let state = GONE;
    try {
        state = read(active, `${NAME}.Connection.Active`, "State");
    } catch {
        // It is taken away as soon as it has failed.
    }
    connected = state === CONNECTED;
    left -= 1;
    if (!connected && state !== GONE && left > 0)
        return GLib.SOURCE_CONTINUE;
    loop.quit();
    return GLib.SOURCE_REMOVE;
});
loop.run();

if (connected)
    System.exit(0);
call(saved, `${NAME}.Settings.Connection`, "Delete");
System.exit(refused && password ? 3 : 4);
