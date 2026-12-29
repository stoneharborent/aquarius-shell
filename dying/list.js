import Gio from "gi://Gio";
import GLib from "gi://GLib";
import System from "system";
const folder = Gio.File.new_for_path(System.programArgs[0]);
const later = (thing, name, ...rest) => new Promise((done, failed) => thing[name](...rest, (_, answer) => { try { done(thing[name.replace("_async", "_finish")](answer)); } catch (error) { failed(error); } }));
const all = await later(folder, "enumerate_children_async", "standard::name,standard::size", Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_DEFAULT, null);
for (let n = 0; n < 6; n++) {
    try {
        const some = await later(all, "next_files_async", 200, GLib.PRIORITY_DEFAULT, null);
        print(`${some.length} files`);
        if (some.length === 0) break;
    } catch (error) {
        print(`error: ${error.message} (${error.domain}, ${error.code})`);
    }
}
