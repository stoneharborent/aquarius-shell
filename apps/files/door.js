// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// door.js: another app wants to show a file in its folder
// =============================================================================
// "Show in folder" in a browser, and the same in every other app, asks whoever has
// the name org.freedesktop.FileManager1. On our desktop that is this program:
// session/miracleos/miracleos-file-manager starts it when somebody asks, and it ends by
// itself a little later. The windows belong to Files, not to this.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

const NAME = "org.freedesktop.FileManager1", PATH = "/org/freedesktop/FileManager1";
const WAYS = ["ShowFolders", "ShowItems", "ShowItemProperties"].map(name => `<method name="${name}"><arg type="as" direction="in"/><arg type="s" direction="in"/></method>`).join("");
const MOST = 5;                         // windows for one question
const loop = new GLib.MainLoop(null, false);

let busy = 0, timer = 0;
function rest() {
    if (timer)
        GLib.source_remove(timer);
    timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 20, () => {
        timer = 0;
        if (busy === 0)
            loop.quit();
        return GLib.SOURCE_REMOVE;
    });
}
// It takes as long as it takes until the window is there.
function files(...words) {
    busy++;
    Gio.Subprocess.new(["miracleos-files", ...words], Gio.SubprocessFlags.NONE).wait_async(null, () => {
        busy--;
        rest();
    });
}

const answers = {
    ShowFolders(folders) {
        if (folders.length > 0)
            files(...folders.slice(0, MOST));
    },
    // One window for every folder, with the first of them chosen in it.
    ShowItems(all) {
        const first = new Map([...all].reverse().map(file => [file.replace(/\/+$/, "").replace(/\/[^/]*$/, ""), file]));
        if (first.size > 0)
            files("--show", ...[...first.values()].reverse().slice(0, MOST));
    },
    // Files always has the details beside it.
    ShowItemProperties(all) {
        answers.ShowItems(all);
    },
};
const door = Gio.DBusExportedObject.wrapJSObject(`<node><interface name="${NAME}">${WAYS}</interface></node>`, answers);
door.export(Gio.DBus.session, PATH);
Gio.DBus.session.own_name(NAME, Gio.BusNameOwnerFlags.NONE, null, () => loop.quit());
rest();
loop.run();
