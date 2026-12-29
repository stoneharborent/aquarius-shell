// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// ear.js: records what the microphone hears, for a voice note
// =============================================================================
// A program of its own (gjs -m ear.js FILE), which voice.js starts. So a microphone that hangs
// can't take the notes with it, and Notes only needs the room for all this while somebody
// talks. The file is one that every phone and computer can play, and what was said a few
// seconds ago can be played even if the computer goes off in the middle of it.
//
//   hears  the end of its input                 what was said is saved
//   says   {"ready": true}                     it begins to listen
//          {"loud": 0 to 1, "long": seconds}   twenty times a second
//          {"saved": seconds, "why": ""}       or why it ended by itself: "full", "gone"
//          {"wrong": why}                      nothing is saved: "none" (nothing to hear with),
//                                              "full", "" if it was stopped at once, or what
//                                              GStreamer says
// =============================================================================
import GLib from "gi://GLib";
import GObject from "gi://GObject";
import Gst from "gi://Gst?version=1.0";
import System from "system";

import { hear, say } from "../talk.js";

// See miracle/record.js: a helper of GStreamer can fall over on Arm, its plain version doesn't.
if (!GLib.getenv("ORC_CODE"))
    GLib.setenv("ORC_CODE", "backup", true);
Gst.init(null);

const [path] = ARGV;
const source = Gst.ElementFactory.make("pipewiresrc", null);
const knows = name => source && GObject.Object.find_property.call(source.constructor, name);
// It doesn't set the pace, and what it hears is copied right away: see miracle/record.js. The
// tests have a pretend one.
const EAR = GLib.getenv("MIRACLE_MICROPHONE") || `pipewiresrc do-timestamp=true ${knows("provide-clock") ? "provide-clock=false" : ""} ${knows("always-copy") ? "always-copy=true" : ""}`;
const CODER = ["fdkaacenc", "avenc_aac", "voaacenc"].find(name => Gst.ElementFactory.find(name) !== null);
const QUIET = 60;                       // so many decibels below the loudest there is nothing to hear
const round = value => Math.round(value * 100) / 100;

let long = 0, line = null, stopping = false, why = "", late = 0, since = 0;
function over(what) {
    soon(0);
    down();
    say(what);
    // If the microphone isn't there, PipeWire can need half a minute to put everything away.
    // voice.js doesn't wait for that.
    line?.set_state(Gst.State.NULL);
    System.exit(0);
}
// Only one of these at a time. The next takes its place, and 0 ends it.
function soon(seconds, then) {
    if (late)
        GLib.source_remove(late);
    late = seconds && GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
        late = 0;
        then();
        return GLib.SOURCE_REMOVE;
    });
}
// Right down to the disk, where it still is when the battery is empty.
function down() {
    try {
        const file = GLib.open(path, 0, 0);
        GLib.fsync(file);
        GLib.close(file);
    } catch {
        // It isn't there yet.
    }
}

function begin() {
    if (!CODER)
        return over({ wrong: "nothing here can write sound" });
    try {
        line = Gst.parse_launch(`${EAR} ! audio/x-raw ! queue max-size-buffers=0 max-size-bytes=0 max-size-time=10000000000 ! audioconvert ! audioresample ` +
            `! audio/x-raw,format=F32LE,rate=48000,channels=1 ! level name=ear interval=50000000 ! valve name=gate drop-mode=forward-sticky-events ` +
            `! audioconvert ! ${CODER} bitrate=128000 ! aacparse ! mp4mux fragment-duration=1000 fragment-mode=first-moov-then-finalise ! filesink name=file buffer-mode=unbuffered`);
    } catch (error) {
        return over({ wrong: error.message });
    }
    line.get_by_name("file").location = path;
    // After an update GStreamer first looks through all its parts, and that takes a while.
    say({ ready: true });
    since = GLib.get_monotonic_time();
    const bus = line.get_bus();
    bus.add_signal_watch();
    bus.connect("message", (_bus, message) => told(message));
    line.set_state(Gst.State.PLAYING);
    // A microphone says something at once, even if nobody talks.
    soon(5, () => over({ wrong: "none" }));
    GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
        down();
        return GLib.SOURCE_CONTINUE;
    });
}
function told(message) {
    if (message.type === Gst.MessageType.ELEMENT && message.get_structure()?.get_name() === "level" && !stopping) {
        const facts = message.get_structure(), power = facts.get_value("rms").get_nth(0), end = facts.get_value("endtime") / 1e9;
        if (end > 1e9)
            return;                     // it ended before anything was heard, and that is its "never"
        long = end;
        say({ loud: round(Math.max(0, Math.min(1, 1 + power / QUIET))), long: round(long) });
        // Somebody pulled it out, and nothing says so.
        soon(5, () => stop("gone"));
    } else if (message.type === Gst.MessageType.ERROR) {
        const [error, more] = message.parse_error(), isFull = error.matches(Gst.ResourceError, Gst.ResourceError.NO_SPACE_LEFT);
        printerr(`${error.message} ${more}`);
        if (long === 0)
            over({ wrong: isFull ? "full" : EAR.startsWith(message.src?.get_factory?.()?.get_name() ?? "?") ? "none" : error.message });
        else if (isFull)
            over({ saved: round(long), why: "full" });
        else
            stop("gone");
    } else if (message.type === Gst.MessageType.EOS) {
        over(long === 0 ? { wrong: "none" } : { saved: round(long), why: stopping ? why : "gone" });
    }
}
function stop(reason) {
    if (stopping)
        return;
    stopping = true;
    why = reason;
    if (long === 0)
        return over({ wrong: GLib.get_monotonic_time() - since < 1000000 ? "" : "none" });
    // Right behind the place where it is measured: a microphone that hangs would never let the
    // end through. And what is written already can be played, so nobody has to wait long.
    const gate = line.get_by_name("gate");
    gate.drop = true;
    gate.get_static_pad("src").push_event(Gst.Event.new_eos());
    soon(5, () => over({ saved: round(long), why }));
}

begin();
// Whoever wants it to end closes our input. Then it takes a moment until over() is called.
await hear({}, () => {
    stop("");
    return new Promise(() => {});
});
