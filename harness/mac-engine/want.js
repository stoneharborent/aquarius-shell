// A small app that wants a file, the way every app does it. For miracle-files.sh.
//   gjs -m want.js open       two clips or more      gjs -m want.js save      a script as PDF
//   gjs -m want.js beside     as open, but it goes on listening while it waits
// Most apps, like "open", hear nothing until they have their file: GTK sees to that.
//   gjs -m want.js drop       wants nothing, and only takes what is dropped on it
//   gjs -m want.js save whole the same as save, while its window has the whole screen
// Its window has a line to type in, and files can be dropped on it. It says what
// it got: "files: ...", "dropped: ...", "typed: ...", "nothing: why".
import Gdk from "gi://Gdk?version=4.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gtk from "gi://Gtk?version=4.0";
import System from "system";

const [what, size] = System.programArgs;
// print() keeps its words to itself for a while when a program is listening.
const out = Gio.File.new_for_path("/dev/stdout").append_to(Gio.FileCreateFlags.NONE, null);
const say = words => out.write_all(`${words}\n`, null);
const app = new Gtk.Application({ application_id: "io.github.stoneharborent.Want", flags: Gio.ApplicationFlags.NON_UNIQUE });
app.connect("activate", () => {
    const line = new Gtk.Entry({ placeholder_text: "Notes" });
    line.connect("changed", () => say(`typed: ${line.text}`));
    const drop = new Gtk.Label({ label: "Drop clips here", vexpand: true });
    const target = Gtk.DropTarget.new(Gdk.FileList.$gtype, Gdk.DragAction.COPY);
    target.connect("drop", (_target, value) => {
        say(`dropped: ${value.get_files().map(file => file.get_path()).join(" | ")}`);
        return true;
    });
    drop.add_controller(target);
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL });
    box.append(line);
    box.append(drop);
    const window = new Gtk.ApplicationWindow({ application: app, title: "Scene 4", default_width: what === "drop" ? 1180 : 800, default_height: 500, child: box });
    if (size === "whole")
        window.fullscreen();
    window.present();
    if (what === "drop")
        return;

    const filter = (name, ...types) => {
        const one = new Gtk.FileFilter({ name });
        types.forEach(type => type.startsWith("*.") ? one.add_pattern(type) : one.add_mime_type(type));
        return one;
    };
    const filters = new Gio.ListStore({ item_type: Gtk.FileFilter.$gtype });
    const dialog = new Gtk.FileDialog({ filters, modal: what !== "beside" });
    const done = (method, finish) => dialog[method](window, null, (_dialog, result) => {
        try {
            const got = dialog[finish](result);
            const files = got instanceof Gio.ListModel ? [...Array(got.get_n_items()).keys()].map(n => got.get_item(n)) : [got];
            say(`files: ${files.map(file => file.get_path()).join(" | ")}`);
            if (what === "save")
                files[0].replace_contents("a script", null, false, Gio.FileCreateFlags.NONE, null);
        } catch (error) {
            say(`nothing: ${error.message}`);
        }
    });
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
        if (what !== "save") {
            filters.append(filter("Video", "video/*"));
            filters.append(filter("Everything", "*.*"));
            dialog.set_title("Add clips to scene 4");
            dialog.set_accept_label("_Add");
            done("open_multiple", "open_multiple_finish");
        } else {
            filters.append(filter("PDF", "*.pdf"));
            dialog.set_title("Save a copy of the script");
            dialog.set_initial_name("Script.pdf");
            done("save", "save_finish");
        }
        return GLib.SOURCE_REMOVE;
    });
});
app.run([]);
