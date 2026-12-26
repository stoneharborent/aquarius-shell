// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// lengths.js: how long a clip or a piece of sound is
// =============================================================================
// For files.js. It is a program of its own (gjs -m lengths.js) because it has to
// open files that can come from anywhere: a broken one that brings it down may
// not take the panel along. It hears one path on each line and answers each with
// {"path": path, "seconds": number}, 0 if it can't tell. Closing stdin ends it.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gst from "gi://Gst?version=1.0";
import GstPbutils from "gi://GstPbutils?version=1.0";

Gst.init(null);

const input = new Gio.DataInputStream({ base_stream: Gio.File.new_for_path("/dev/stdin").read(null) });
const out = Gio.File.new_for_path("/dev/stdout").append_to(Gio.FileCreateFlags.NONE, null);
const reader = GstPbutils.Discoverer.new(4 * Gst.SECOND);

for (;;) {
    const [line] = input.read_line_utf8(null);
    if (line === null)
        break;
    let seconds = 0;
    try {
        const about = reader.discover_uri(GLib.filename_to_uri(line, null));
        seconds = Math.round(about.get_duration() / Gst.SECOND);
    } catch {
        // Not something with a length.
    }
    out.write_all(`${JSON.stringify({ path: line, seconds })}\n`, null);
}
