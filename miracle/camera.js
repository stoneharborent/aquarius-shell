// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// camera.js: which cameras there are, and what one of them sees
// =============================================================================
// For the panel that shows a video before it is made (VideoPanel.qml). A program
// of its own (gjs -m camera.js), like record.js, and it finds cameras the same
// way: through PipeWire, because the cameras of Macs are only found there.
//
// It hears one line of JSON: {"folder": where, "camera": name, or "" for the
// first}. It says {"cameras": [{"name", "title"}]} each time that changes,
// {"using": name}, {"frame": file} for every small picture, and {"wrong": why}.
// Closing stdin, or a line, ends it, and takes the pictures away.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gst from "gi://Gst?version=1.0";
import System from "system";

// See record.js: without this it can fall on a Mac.
if (!GLib.getenv("ORC_CODE"))
    GLib.setenv("ORC_CODE", "backup", true);
Gst.init(null);

const out = Gio.File.new_for_path("/dev/stdout").append_to(Gio.FileCreateFlags.NONE, null);
const loop = new GLib.MainLoop(null, false);
function say(what) {
    try {
        out.write_all(`${JSON.stringify(what)}\n`, null);
    } catch {
        loop.quit();                    // nobody listens any more
    }
}
const input = new Gio.DataInputStream({ base_stream: Gio.File.new_for_path("/dev/stdin").read(null) });
const ask = JSON.parse(input.read_line_utf8(null)[0]);
const PRETEND = GLib.getenv("MIRACLE_CAMERA");
const PICTURES = 15;                    // a second

GLib.mkdir_with_parents(ask.folder, 0o700);

let line = null;
let using = "";
function end() {
    line?.set_state(Gst.State.NULL);
    line = null;
    using = "";
}
function begin(name) {
    end();
    using = name;
    const lens = PRETEND || `pipewiresrc target-object="${name.replace(/["\\]/g, "")}" do-timestamp=true`;
    line = Gst.parse_launch(`${lens} ! decodebin ! queue leaky=downstream max-size-buffers=1 ! videorate drop-only=true max-rate=${PICTURES} ` +
        "! videoconvertscale ! video/x-raw,height=360,pixel-aspect-ratio=1/1 ! videoflip method=horizontal-flip ! jpegenc quality=80 " +
        "! multifilesink name=out post-messages=true max-files=6 sync=false");
    line.get_by_name("out").location = `${ask.folder}/camera-%06d.jpg`;
    const bus = line.get_bus();
    bus.add_signal_watch();
    bus.connect("message", (_bus, message) => {
        if (message.type === Gst.MessageType.ELEMENT && message.get_structure()?.get_name() === "GstMultiFileSink") {
            say({ frame: message.get_structure().get_string("filename") });
        } else if (message.type === Gst.MessageType.ERROR) {
            const [error, more] = message.parse_error();
            printerr(`${error.message} ${more}`);
            say({ wrong: error.message });
            end();
        }
    });
    say({ using: name });
    line.set_state(Gst.State.PLAYING);
}

// --- which there are ------------------------------------------------------------
const finder = new Gst.DeviceMonitor();
let told = "";
function look() {
    const cameras = PRETEND ? [{ name: "pretend", title: "Pretend camera" }] : (finder.get_devices() ?? []).map(device => ({
        name: device.get_properties()?.get_string("node.name") ?? "", title: device.get_display_name()
    })).filter(camera => camera.name !== "");
    if (JSON.stringify(cameras) === told)
        return;
    told = JSON.stringify(cameras);
    say({ cameras });
    // The one in use was pulled out, or this is the first.
    if (!cameras.some(camera => camera.name === using)) {
        const next = cameras.find(camera => camera.name === ask.camera) ?? cameras[0];
        if (next)
            begin(next.name);
        else
            end();
    }
}
if (!PRETEND) {
    finder.add_filter("Video/Source", null);
    const bus = finder.get_bus();
    bus.add_signal_watch();
    bus.connect("message", () => look());
    finder.start();
}

input.read_line_async(GLib.PRIORITY_DEFAULT, null, () => loop.quit());
try {
    look();
    loop.run();
} catch (error) {
    say({ wrong: error.message });
}
end();
if (!PRETEND)
    finder.stop();
const folder = Gio.File.new_for_path(ask.folder);
for (const file of folder.enumerate_children("standard::name", Gio.FileQueryInfoFlags.NONE, null)) {
    if (/^camera-\d+\.jpg$/.test(file.get_name()))
        folder.get_child(file.get_name()).delete(null);
}
System.exit(0);
