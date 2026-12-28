// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// record.js: makes a video of the screen, with you in it if you like
// =============================================================================
// A program of its own (gjs -m record.js), so that a video that goes wrong can
// never take the desktop with it. It hears what to do in one line of JSON:
//
//   { "file": "/home/…/Videos/name",     without .mp4, that depends
//     "area": [x, y, width, height],     in the desktop's points, or
//     "window": 1234,                    the engine's number of a window
//     "size": [width, height],           in pixels
//     "microphone": true,
//     "camera": "name of the camera",    "" or nothing: without
//     "layout": "classic", "pan": 0.5,   see record-plan.js
//     "apart": true }                    the screen and the camera as files too
//
// It says what happens in lines of JSON: {"started": file}, {"saved": [files]},
// {"wrong": why}. The line "stop" ends the video, and so does closing stdin.
//
// The engine hands over the screen through PipeWire, the camera comes from there
// too, because the cameras of Macs are only found there. The graphics card puts
// them together, the way Record does it.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import GObject from "gi://GObject";
import Gst from "gi://Gst?version=1.0";
// Not used by name, but without it the pads of a mixer can't be asked.
import "gi://GstVideo?version=1.0";
import System from "system";

// GStreamer writes small bits of machine code while it runs, with a helper called
// ORC. Its version for Arm loses count where a picture lies across a 4 GB border in
// memory, and then the program falls, about once in twenty videos in our test. The
// helper's plain version doesn't. (neon_add_strides in ORC up to 0.4.44 at least: it
// adds the stride to the lower half of the address only.)
if (!GLib.getenv("ORC_CODE"))
    GLib.setenv("ORC_CODE", "backup", true);
Gst.init(null);

// print() keeps its words to itself for a while when a program is listening.
const out = Gio.File.new_for_path("/dev/stdout").append_to(Gio.FileCreateFlags.NONE, null);
const say = what => out.write_all(`${JSON.stringify(what)}\n`, null);
const has = name => Gst.ElementFactory.find(name) !== null;
const planner = (() => {
    const here = Gio.File.new_for_uri(import.meta.url).get_parent().get_child("record-plan.js");
    const text = new TextDecoder().decode(here.load_contents(null)[1]).replace(/^\.pragma library$/m, "");
    return new Function(`${text}; return { plan };`)();
})();

// Rounds the camera's corners and draws the thin white edge. The same as in
// Record. The numbers are parts of its height.
const SHAPE = `#version 100
#ifdef GL_ES
precision mediump float;
#endif
varying vec2 v_texcoord;
uniform sampler2D tex;
uniform float radius;
uniform float aspect;
uniform float border;
void main () {
  vec2 p = (v_texcoord - 0.5) * vec2(aspect, 1.0);
  vec2 q = abs(p) - (vec2(aspect, 1.0) * 0.5 - vec2(radius));
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
  float soft = 0.003;
  float inside = 1.0 - smoothstep(-soft, soft, d);
  float edge = border > 0.0 ? smoothstep(-border - soft, -border + soft, d) : 0.0;
  gl_FragColor = vec4(mix(texture2D(tex, v_texcoord).rgb, vec3(1.0), edge) * inside, inside);
}`;

// The sound must not set the pace, or the pictures would stop with it. Older
// versions never do, and don't know the word.
const ear = Gst.ElementFactory.make("pipewiresrc", null);
const knows = name => ear && GObject.Object.find_property.call(ear.constructor, name);
// And it is copied right away. Without that the piece of memory it came in can be
// gone before it is written.
// A pretend one for the tests: one that never says anything.
const EAR = GLib.getenv("MIRACLE_MICROPHONE") || `pipewiresrc do-timestamp=true ${knows("provide-clock") ? "provide-clock=false" : ""} ${knows("always-copy") ? "always-copy=true" : ""}`;

// Pictures a second. Without a chip for it, more than this many dots go at half
// that, because an even 30 looks better than a 60 that stumbles.
const RATE = 60;
const SOFT = 1920 * 1200;
// How long a picture may be on its way before it goes into the video, in
// billionths of a second. One that comes later is left out.
const LATENCY = 300000000;
const NEVER = 0xffffffffffffffffn;
const threads = Math.min(16, GLib.get_num_processors());

// The best one first. The next is tried when one won't start.
const MP4 = "mp4mux fragment-duration=2000 fragment-mode=first-moov-then-finalise";
const ENCODERS = [
    { needs: "vah264enc", end: "mp4", mux: MP4, enc: (kbps, rate) => `vah264enc rate-control=vbr bitrate=${kbps} key-int-max=${rate * 2} ! h264parse` },
    { needs: "v4l2h264enc", end: "mp4", mux: MP4, enc: (kbps, rate) => `v4l2h264enc extra-controls="controls,video_bitrate=${kbps * 1000}" ! video/x-h264,level=(string)5.1 ! h264parse` },
    { needs: "x264enc", end: "mp4", mux: MP4, soft: true, enc: (kbps, rate) => `x264enc speed-preset=superfast bitrate=${kbps} threads=${threads} key-int-max=${rate * 2} ! video/x-h264,profile=high ! h264parse` },
    { needs: "openh264enc", end: "mp4", mux: MP4, soft: true, enc: (kbps, rate) => `openh264enc rate-control=bitrate bitrate=${kbps * 1000} complexity=low multi-thread=${threads} slice-mode=auto gop-size=${rate * 2} ! h264parse` },
    { needs: "vp8enc", end: "webm", mux: "webmmux offset-to-zero=true", soft: true, enc: (kbps, rate) => `vp8enc cpu-used=8 deadline=1 target-bitrate=${kbps * 1000} threads=${threads} keyframe-max-dist=${rate * 2}` }
].filter(kind => has(kind.needs));
const SOUND = {
    mp4: ["fdkaacenc bitrate=192000 ! aacparse", "avenc_aac bitrate=192000 ! aacparse"],
    webm: ["opusenc bitrate=160000", "vorbisenc"]
};
// About what YouTube asks for: 1080p60 gets 12 million a second.
const kbpsFor = (size, rate) => Math.round(Math.max(6000, Math.min(60000, size.width * size.height * rate * 0.0001)));

class Video {
    constructor(ask, node) {
        this.ask = ask;
        this.node = node;
        this.plan = planner.plan({ width: ask.size[0], height: ask.size[1] }, ask.camera ? ask.layout : "", ask.pan);
        this.tries = ENCODERS.flatMap(kind => (has("glvideomixer") ? [true, false] : [false]).map(gl => ({ kind, gl })));
        this.playing = false;
    }

    words({ kind, gl }) {
        const { canvas, screen, camera } = this.plan;
        const { ask } = this;
        const holds = "queue leaky=downstream max-size-buffers=4 max-size-bytes=0 max-size-time=0";
        const wait = "queue max-size-buffers=0 max-size-bytes=0 max-size-time=3000000000";
        // Sound is small, so a lot of it can wait for pictures that are late.
        const long = "queue max-size-buffers=0 max-size-bytes=0 max-size-time=60000000000";
        // When the computer can't keep up, pictures are left out here. Otherwise the
        // file would fall further and further behind, and saving would take forever.
        const skips = "queue leaky=downstream max-size-buffers=12 max-size-bytes=0 max-size-time=0";
        const few = "queue max-size-buffers=3 max-size-bytes=0 max-size-time=0";
        // Shut until there is something to see, or the video would begin in black.
        const gate = name => {
            this.gates.push(name);
            return `valve name=${name} drop=true drop-mode=forward-sticky-events`;
        };
        const rate = kind.soft && canvas.width * canvas.height > SOFT ? RATE / 2 : RATE;
        const up = gl ? "glupload ! glcolorconvert" : `videoconvert n-threads=${threads}`;
        const down = gl ? "gldownload ! " : "";
        const picture = `video/x-raw${gl ? "(memory:GLMemory)" : ""}`;
        const sound = SOUND[kind.end].find(chain => has(chain.split(" ")[0]));
        this.gates = [];
        const files = this.files = [`${ask.file}.${kind.end}`];
        const places = [[0, screen], ...camera ? [[1, camera]] : []]
            .map(([n, r]) => `sink_${n}::xpos=${r.x} sink_${n}::ypos=${r.y} sink_${n}::width=${r.width} sink_${n}::height=${r.height} sink_${n}::zorder=${n}`).join(" ");
        const write = (n, size) => `${gate(`video${n}`)} ! ${skips} ! videoconvert n-threads=${threads} ! ${few} ! ${kind.enc(kbpsFor(size, rate), rate)} ! ${wait} ! ${kind.mux} name=file${n} ! filesink name=out${n} `;
        // A copy of a picture as a file of its own. It goes through a mixer too,
        // because that keeps the rate, also when a still screen sends nothing, and
        // because all files then begin at the same moment.
        const apart = (tee, n, what, size) => {
            files.push(`${ask.file}, ${what}.${kind.end}`);
            const shape = `video/x-raw,width=${even(size.width)},height=${even(size.height)},pixel-aspect-ratio=1/1`;
            return `${tee}. ! ${holds} ! ${gl && tee === "s" ? "glupload ! glcolorconvert ! gldownload ! " : ""}videoconvertscale add-borders=true ! ${shape} ! ` +
                `compositor name=mix${n} latency=${LATENCY} background=black ! ${shape},framerate=${rate}/1 ! ${write(n, size)}`;
        };
        const even = value => Math.max(2, Math.round(value / 2) * 2);

        let words = `${gl ? "glvideomixer" : "compositor"} name=mix0 latency=${LATENCY} background=black ${places} ` +
            `! ${picture},width=${canvas.width},height=${canvas.height},framerate=${rate}/1 ! ${down}${write(0, canvas)}` +
            `pipewiresrc name=screen ${this.node} do-timestamp=true keepalive-time=1000 resend-last=true ! tee name=s ` +
            `s. ! ${holds} ! ${up} ! mix0.sink_0 `;
        if (camera) {
            const shape = gl && camera.radius > 0 ? "! video/x-raw(memory:GLMemory),format=RGBA ! glshader name=shape " : "";
            // A pretend camera for the tests, because there is none in there.
            const lens = GLib.getenv("MIRACLE_CAMERA") || `pipewiresrc target-object="${ask.camera.replace(/["\\]/g, "")}" do-timestamp=true`;
            words += `${lens} ! decodebin ! videoconvert ! videoflip method=horizontal-flip ! tee name=c ` +
                `c. ! ${holds} ! aspectratiocrop aspect-ratio=${Math.round(camera.width)}/${Math.round(camera.height)} ! ${up} ${shape}! mix0.sink_1 `;
            if (ask.apart)
                words += apart("s", 1, "screen", { width: ask.size[0], height: ask.size[1] }) + apart("c", 2, "camera", { width: 1920, height: 1080 });
        }
        if (ask.microphone) {
            if (!sound)
                throw new Error(`nothing here can write sound into ${kind.end}`);
            // Silence underneath. A microphone can say nothing for a while, or at
            // all, and the file would wait for it, pictures and everything. Don't use
            // ignore-inactive-pads here: if nobody has spoken by its first turn, the
            // mixer takes that for the end, and the file never gets its sound.
            const heard = "audio/x-raw,format=F32LE,rate=48000,channels=2";
            words += `audiomixer name=ears latency=100000000 ! ${heard} ! ${gate("audio")} ! ${long} ! audioconvert ! ${sound} ! ${long} ! file0. ` +
                `audiotestsrc is-live=true wave=silence ! ${heard} ! ears. ${EAR} ! audio/x-raw ! audioconvert ! audioresample ! ${heard} ! ${holds} ! ears. `;
        }
        return words;
    }

    // Tries one way after another until pictures are being written.
    start() {
        const way = this.tries.shift();
        if (!way) {
            this.over(this.why || "no part of this computer can make a video");
            return;
        }
        try {
            this.line = Gst.parse_launch_full(this.words(way), null, Gst.ParseFlags.FATAL_ERRORS);
        } catch (error) {
            this.why = error.message;
            this.start();
            return;
        }
        this.files.forEach((file, n) => { this.line.get_by_name(`out${n}`).location = file; });
        const shape = this.line.get_by_name("shape");
        if (shape) {
            const { width, height, radius } = this.plan.camera;
            shape.fragment = SHAPE;
            shape.uniforms = Gst.Structure.new_from_string(`uniforms, radius=(float)${(radius / height).toFixed(5)}, aspect=(float)${(width / height).toFixed(5)}, border=(float)0.012;`)[0] ??
                Gst.Structure.from_string(`uniforms, radius=(float)${(radius / height).toFixed(5)}, aspect=(float)${(width / height).toFixed(5)}, border=(float)0.012;`)[0];
        }
        const bus = this.line.get_bus();
        bus.add_signal_watch();
        this.heard = bus.connect("message", (_bus, message) => this.hear(message));
        this.open = this.opening = false;
        this.clock = Gst.SystemClock.obtain();
        this.line.use_clock(this.clock);
        // Its zero is now. Left to itself it chooses that at the last moment, and a
        // mixer that is quicker takes the computer's start for zero, and runs ahead.
        this.line.set_start_time(NEVER);
        this.line.set_base_time(this.clock.get_time());
        this.line.set_state(Gst.State.PLAYING);
        // "Playing" only says that nothing stands in the way. This is the proof.
        this.pace = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
            this.keepUp();
            return GLib.SOURCE_CONTINUE;
        });
        this.late = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 8000, () => {
            this.late = 0;
            this.next("it did not begin");
            return GLib.SOURCE_REMOVE;
        });
    }

    // On a slow computer putting the pictures together takes longer than they last.
    // This tells it to go on with the picture of now, and leave out the rest.
    keepUp() {
        for (const name of this.gates.filter(gate => gate.startsWith("video")).map(gate => gate.replace("video", "mix"))) {
            const at = this.reached(name), behind = at > 0 ? this.time() - LATENCY - at : 0;
            if (behind > LATENCY)
                this.line.get_by_name(name).get_static_pad("src").send_event(Gst.Event.new_qos(Gst.QOSType.UNDERFLOW, 1.5, Math.round(behind / 2), at));
        }
        if (this.open)
            return;
        if (this.gates.filter(gate => gate.startsWith("video")).every(gate => this.filled(gate.replace("video", "mix")))) {
            this.open = this.opening = true;
            this.turn(false, () => {
                this.opening = false;
                if (this.stopping)
                    this.stop();
            });
        } else if (this.stopping && this.time() > this.asked + 25 * LATENCY) {
            this.over("no picture came in");
        }
    }

    // Everything that belongs in the picture is in it. That a picture is on its way
    // is not enough: a slow computer needs a while to take it in, and until then
    // its place is black.
    filled(name) {
        const mix = this.line.get_by_name(name);
        for (let n = 0; mix.get_static_pad(`sink_${n}`); n++) {
            const door = mix.get_static_pad(`sink_${n}`);
            // The mixer for the graphics card is a box with the real one inside,
            // behind a few others. This walks through them, up to its door.
            let pad = door;
            while (pad && !pad.has_current_buffer)
                pad = pad.get_target ? pad.get_target() : pad.get_parent_element()?.get_static_pad("src")?.get_peer();
            if (!(pad ? pad.has_current_buffer() : door.get_current_caps()))
                return false;
        }
        return true;
    }

    // Opens or shuts the way into the files. Every mixer turns its own when it
    // has got as far as this moment, so that pictures and sound, and all files,
    // begin and end together, also when one of them has more to do.
    turn(drop, then = () => {}) {
        // One that is stuck may not hold up the end. The beginning can wait longer,
        // because a mixer that has not even begun would only give black.
        const at = this.time(), last = at + (drop ? 10 : 50) * LATENCY;
        const set = name => { this.line.get_by_name(name).drop = drop; };
        let left = [...this.gates];
        if (this.soon)
            GLib.source_remove(this.soon);
        this.soon = GLib.timeout_add(GLib.PRIORITY_HIGH, 4, () => {
            const there = left.filter(name => this.reached(name === "audio" ? "ears" : name.replace("video", "mix")) >= at || this.time() > last);
            there.forEach(set);
            left = left.filter(name => !there.includes(name));
            if (left.length > 0)
                return GLib.SOURCE_CONTINUE;
            this.soon = 0;
            then();
            return GLib.SOURCE_REMOVE;
        });
    }
    time() {
        return this.clock.get_time() - this.line.get_base_time();
    }
    reached(name) {
        const [known, at] = this.line.get_by_name(name).query_position(Gst.Format.TIME);
        // Minus one before its first picture.
        return known ? Math.max(0, at) : 0;
    }

    hear(message) {
        if (message.type === Gst.MessageType.STATE_CHANGED && message.src === this.line && !this.playing) {
            if (message.parse_state_changed()[1] !== Gst.State.PLAYING)
                return;
            this.playing = true;
            GLib.source_remove(this.late);
            this.late = 0;
            say({ started: this.files[0] });
            if (this.stopping)
                this.stop();
        } else if (message.type === Gst.MessageType.ERROR) {
            const [error, more] = message.parse_error();
            printerr(`${error.message} ${more}`);
            if (this.playing)
                this.over(error.matches(Gst.ResourceError, Gst.ResourceError.NO_SPACE_LEFT) ? "the disk is full" : error.message);
            else
                this.next(error.message);
        } else if (message.type === Gst.MessageType.EOS) {
            this.close();
            say({ saved: this.files });
            loop.quit();
        }
    }

    close() {
        GLib.source_remove(this.pace);
        if (this.soon)
            GLib.source_remove(this.soon);
        if (this.late)
            GLib.source_remove(this.late);
        if (this.waits)
            GLib.source_remove(this.waits);
        this.late = this.waits = this.soon = 0;
        const bus = this.line.get_bus();
        bus.disconnect(this.heard);
        bus.remove_signal_watch();
        this.line.set_state(Gst.State.NULL);
    }
    next(why) {
        this.why = why;
        this.close();
        for (const file of this.files)
            GLib.unlink(file);
        this.start();
    }
    over(why) {
        say({ wrong: why });
        if (this.playing)
            this.close();
        code = 1;
        loop.quit();
    }
    stop() {
        this.stopping = true;
        if (!this.playing)
            return;
        // Nothing is in it yet. A file without a picture is none, so first it begins.
        this.asked = this.time();
        if (this.open && !this.opening)
            this.turn(true, () => {
                // Straight into the files. From the start of the line the end would
                // never get here if a camera or a microphone hangs. The pictures
                // first: where they are late, the sound can be waiting for them, and
                // then its end has to wait as well.
                for (const name of this.gates)
                    this.line.get_by_name(name).get_static_pad("src").push_event(Gst.Event.new_eos());
                this.patience();
            });
    }

    // A slow computer may need a while for what is left. But when nothing has been
    // written for half a minute, nothing will be, and that is better said.
    patience() {
        let size = -1, still = 0;
        this.waits = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            const now = this.files.reduce((all, file) => all + Gio.File.new_for_path(file).query_info("standard::size", Gio.FileQueryInfoFlags.NONE, null).get_size(), 0);
            still = now === size ? still + 1 : 0;
            size = now;
            if (still < 30)
                return GLib.SOURCE_CONTINUE;
            this.waits = 0;
            this.over("the end of it could not be written");
            return GLib.SOURCE_REMOVE;
        });
    }
}

// --- the screen, from the engine ----------------------------------------------------
const NAME = "org.gnome.Mutter.ScreenCast";
const bus = Gio.DBus.session;
const call = (path, place, method, args) => bus.call_sync(NAME, path, `${NAME}${place}`, method, args, null, Gio.DBusCallFlags.NONE, 10000, null);

function screen(ask, ready) {
    const [session] = call("/org/gnome/Mutter/ScreenCast", "", "CreateSession", new GLib.Variant("(a{sv})", [{}])).deepUnpack();
    const how = { "is-recording": new GLib.Variant("b", true), "cursor-mode": new GLib.Variant("u", 1) };
    const [stream] = (ask.window
        ? call(session, ".Session", "RecordWindow", new GLib.Variant("(a{sv})", [{ ...how, "window-id": new GLib.Variant("t", ask.window) }]))
        : call(session, ".Session", "RecordArea", new GLib.Variant("(iiiia{sv})", [...ask.area, how]))).deepUnpack();
    // Two ways to say which stream it is, right after each other. The second is the
    // one that can't be mistaken for another, but older engines only have the first,
    // so that one waits a moment. Whatever is said after that changes nothing: a
    // second video would write into the same files.
    let older = 0, known = false;
    const once = where => {
        if (known)
            return;
        known = true;
        if (older)
            GLib.source_remove(older);
        older = 0;
        ready(where);
    };
    bus.signal_subscribe(NAME, `${NAME}.Stream`, null, stream, null, Gio.DBusSignalFlags.NONE, (_bus, _from, _path, _place, name, values) => {
        if (name === "PipeWireStreamAdded" && !known && !older)
            older = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
                older = 0;
                once(`path=${values.deepUnpack()[0]}`);
                return GLib.SOURCE_REMOVE;
            });
        if (name === "PipeWireStreamAddedV2")
            once(`target-object=${values.recursiveUnpack()[0]["node-serial"]}`);
    });
    call(session, ".Session", "Start", null);
}

const loop = new GLib.MainLoop(null, false);
let code = 0;
let video = null;
const input = new Gio.DataInputStream({ base_stream: Gio.File.new_for_path("/dev/stdin").read(null) });
function listen() {
    input.read_line_async(GLib.PRIORITY_DEFAULT, null, (_input, result) => {
        const [line] = input.read_line_finish_utf8(result);
        if (line === null || line.trim() === "stop") {
            if (video)
                video.stop();
            else
                loop.quit();
            return;
        }
        listen();
    });
}
try {
    const ask = JSON.parse(input.read_line_utf8(null)[0]);
    GLib.mkdir_with_parents(GLib.path_get_dirname(ask.file), 0o755);
    screen(ask, node => {
        video = new Video(ask, node);
        video.start();
    });
    listen();
    loop.run();
} catch (error) {
    say({ wrong: error.message });
    code = 1;
}
System.exit(code);
