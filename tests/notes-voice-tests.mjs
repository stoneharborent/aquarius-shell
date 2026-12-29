// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Voice notes, actually recorded: does everything that somebody said get into a note?
// =============================================================================
// The microphone is a pretend one that hums. Somebody records with the drive here and with
// the drive away, the window closes in the middle of it, the helper is killed, and the whole
// computer goes off. Every sound has to be in a note of its project after that.
//
//   node tests/notes-voice-tests.mjs
//
// It needs gjs, dbus, gvfs, ffmpeg, and GStreamer with its good, bad and libav (or fdkaac) parts.
// LOUD=1 shows what they all say.
// =============================================================================
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

import { all, base, check, copies, copy, cut, desk, end, film, finish, fresh, hear, helper, home, keep, known, loose, make, notesIn, pause, plug, projects, put, read, saveProjects, start, tell, text, unplug } from "./pretend-notes.mjs";

const hum = { MIRACLE_MICROPHONE: "audiotestsrc is-live=true wave=sine freq=300 volume=0.3" };
const talks = join(copies, ".recording"), ROW = /^!\[\]\(Media\/Voice%20\d{4}-\d\d-\d\d%20\d\d\.\d\d(%20\d+)?\.m4a\)$/;
const program = (...line) => spawnSync(line[0], line.slice(1), { encoding: "utf8" });
const secondsOf = path => Number(program("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path).stdout) || 0;
const isAbout = (value, wanted, far = 0.4) => Math.abs(value - wanted) <= far || value;

// Begins one, and waits until so much of it is there.
let count = 0;
async function record(to, time) {
    const tag = `voice ${++count}`;
    tell({ record: to, tag });
    return { tag, said: await hear(one => one.recording === to && one.tag === tag && one.long >= time, `${time} s of a recording`, 30000) };
}
async function stop({ tag }, how = "stop") {
    tell({ [how]: true });
    return hear(one => one.tag === tag && !("recording" in one), "the end of a recording");
}

// --- one that says nothing at all. It takes five seconds to find out, so that goes on beside the rest.
const silent = new Promise(next => {
    const ear = spawn("gjs", ["-m", fileURLToPath(new URL("../apps/notes/ear.js", import.meta.url)), join(base, "silent.m4a")], { stdio: ["pipe", "pipe", "ignore"], env: { ...process.env, MIRACLE_MICROPHONE: "appsrc is-live=true" } });
    let words = "";
    ear.stdout.on("data", part => words += part);
    ear.on("close", () => next(words.trim().split("\n").map(line => JSON.parse(line))));
});

// --- the usual way ---------------------------------------------------------------------------------
start(undefined, { env: hum });
await fresh();
let talk = await record("film", 1.2);
check("it says how loud it is", isAbout(talk.said.loud, 0.78, 0.02), true);
const radio = await make("film", "Start with the radio");
check("somebody can write meanwhile", radio, "film/Start with the radio.md");
tell({ record: "cut", tag: "second" });
check("only one at a time", (await hear(one => one.tag === "second", "an answer to the second one")).why, "busy");
let sound = await stop(talk);
check("it is saved", [ROW.test(sound.recorded.row), sound.recorded.kind, sound.why, isAbout(sound.seconds, 1.4)], [true, "audio", "", true]);
check("and lies with the other sounds of its project", [sound.recorded.path.startsWith(join(copy(), "Notes/Media/Voice ")), isAbout(secondsOf(sound.recorded.path), sound.seconds, 0.15)], [true, true]);
const name = basename(sound.recorded.path);
let kept = await keep(radio, `Start with the radio\n\n${sound.recorded.row}\n`, (await read(radio)).print);
await fresh();
check("the note shows it", known.get(radio).audios.map(one => basename(one.path)), [name]);
check("and the drive has it, too", fs.readFileSync(join(desk, "Media", name)).equals(fs.readFileSync(join(copy(), "Notes/Media", name))), true);
talk = await record("cut", 0.5);
check("one that nobody wants", await stop(talk, "drop"), { dropped: "cut", tag: talk.tag });
check("goes away", [all(talks), all(join(cut, "Notes"))], [[], []]);
tell({ record: "cut", tag: "short" });
tell({ stop: true });
check("and so does one that was stopped at once", [await hear(one => one.tag === "short", "the end of a very short one"), all(talks)], [{ dropped: "cut", tag: "short" }, []]);

// --- what it looks like ------------------------------------------------------------------------------
const wav = join(film, "Sound/One: 100%, a lamp.wav"), clip = join(film, "Footage/Clip.mp4"), broken = put(join(film, "Sound/Broken.wav"), "no sound");
fs.mkdirSync(join(film, "Footage"), { recursive: true });
program("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=300:duration=4:sample_rate=44100,volume='if(between(t,1,2),4,0)':eval=frame", "-ac", "2", `file:${wav}`);
program("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=gray:s=320x180:d=2:r=10", clip);
async function about(path) {
    tell({ about: [path] });
    let one;
    do
        one = await hear(each => each.about === path, `what ${path} looks like`);
    while (one.seconds === 0 && path === clip);
    return one;
}
const wave = await about(wav);
check("a sound has a length and a wave", [wave.seconds, wave.wave.length, /^0{29,31}[q-t]{29,33}0{56,62}$/.test(wave.wave) || wave.wave], [4, 120, true]);
check("one that can't be played has none", await about(broken).then(one => [one.seconds, one.wave]), [0, ""]);
check("and a clip has a length", (await about(clip)).seconds, 2);
const heard = (await about(join(copy(), "Notes/Media", name))).wave;
check("the recording looks like what was heard", heard.replace(/[qrs]/g, "").length < 6 || heard, true);
await pause(2500);
check("nobody has to listen to it twice", Object.keys(JSON.parse(text(join(process.env.XDG_CACHE_HOME, "miracleos/waves.json")))).sort(), [join(copy(), "Notes/Media", name), broken, wav].sort());

// --- without the drive ----------------------------------------------------------------------------------
unplug();
await fresh();
talk = await record("film", 0.6);
sound = await stop(talk);
const couch = await make("film", `Said on the couch\n\n${sound.recorded.row}`);
await fresh();
check("on the couch it waits here", [fs.existsSync(sound.recorded.path), fs.existsSync(film)], [true, false]);
plug();
await fresh();
check("and goes to the drive with its note", [text(join(desk, basename(couch))).includes(sound.recorded.row), fs.existsSync(join(desk, "Media", basename(sound.recorded.path)))], [true, true]);

// --- the window closes in the middle of it -------------------------------------------------------------------
const lamp = await make("cut", "One lamp\r\n\r\nand a chair");
await record(lamp, 0.6);
check("the window goes away in the middle of it", await end(), [0, []]);
const shown = path => /!\[\]\((Media\/.*?)\)/.exec(text(path) ?? "")?.[1] ?? "";
const inCut = decodeURIComponent(shown(join(cut, "Notes/One lamp.md")));
check("then it is in its note", [text(join(cut, "Notes/One lamp.md")).replace(shown(join(cut, "Notes/One lamp.md")), "X"), secondsOf(join(cut, "Notes", inCut)) > 0.5], ["One lamp\r\n\r\nand a chair\r\n\r\n![](X)\r\n", true]);
start(undefined, { env: hum });
await fresh();
let before = notesIn("talk");
await record("talk", 0.6);
await end();
start(undefined, { env: hum });
await fresh();
check("or in one of its own", [notesIn("talk").length - before.length, /^\d{4}-\d\d-\d\d \d\d\.\d\d\.md$/.test(notesIn("talk")[0]), secondsOf(known.get(`talk/${notesIn("talk")[0]}`).audios[0].path) > 0.5], [1, true, true]);

// --- everything ends in the middle of it -----------------------------------------------------------------------
// The first time only the helper: then the recorder finishes the file. The second time both, as if
// the battery was empty. What was written until then can be heard.
const died = () => new Promise(next => helper.on("exit", next));
const childrenOf = number => fs.readdirSync("/proc").filter(one => /^\d+$/.test(one) && (text(join("/proc", one, "stat")) ?? "").split(") ").pop().split(" ")[1] === String(number));
await record("film", 0.6);
helper.kill("SIGKILL");
await died();
start(["cut"], { env: hum });
await record(lamp, 2.4);
for (const child of childrenOf(helper.pid))
    process.kill(Number(child), "SIGKILL");
helper.kill("SIGKILL");
await died();
// One of a project that has gone, and one that is too large to be copied to a note by hand.
put(join(talks, "00000001/to.json"), JSON.stringify({ to: "gone/Old.md", moment: "2026-12-01 10.00" }));
put(join(talks, "00000001/Voice 2026-12-01 10.00.m4a"), "a sound");
put(join(talks, "00000002/to.json"), JSON.stringify({ to: "cut", moment: "2026-12-01 11.00" }));
fs.truncateSync(put(join(talks, "00000002/Voice 2026-12-01 11.00.m4a")), 210 * 1000 * 1000);
fs.mkdirSync(join(talks, "00000003"));
before = [notesIn("film"), notesIn("cut")];
start(undefined, { env: hum });
const saved = [];
for (let n = 0; n < 4; n++)
    saved.push((await hear(one => one.rescued, "a recording from the last time", 20000)).rescued);
await fresh();
const fromFilm = saved.find(one => one.startsWith("film/")), last = text(join(cut, "Notes/One lamp.md")).match(/Media\/[^)]*/g).map(decodeURIComponent);
check("everything from the last time is in a note", saved.map(one => one.replace(/film\/.*/, "film")).sort(), ["/2026-12-01 10.00.md", "cut/2026-12-01 11.00.md", lamp, "film"].sort());
check("it can be heard", [secondsOf(known.get(fromFilm).audios[0].path) > 0.5, last.length, secondsOf(join(cut, "Notes", last[1])) >= 1], [true, 2, true]);
check("one of a project that has gone is a loose idea", text(join(loose, "Media/Voice 2026-12-01 10.00.m4a")), "a sound");
check("and a long one is as good as a short one", fs.statSync(join(cut, "Notes/Media/Voice 2026-12-01 11.00.m4a")).size, 210 * 1000 * 1000);
check("nothing is left behind", fs.readdirSync(talks), []);
await end();

// --- a microphone that isn't there, or goes away ------------------------------------------------------------------
start([""], { env: { MIRACLE_MICROPHONE: "audiotestsrc is-live=true num-buffers=0" } });
tell({ record: "", tag: "none" });
check("no microphone", await hear(one => one.tag === "none", "what is wrong"), { wrong: "record", why: "none", on: "", tag: "none" });
check("leaves nothing behind", fs.readdirSync(talks), []);
await end();
start([""], { env: { MIRACLE_MICROPHONE: "audiotestsrc is-live=true num-buffers=40 volume=0.3" } });
tell({ record: "", tag: "gone" });
sound = await hear(one => one.recorded, "the end of what it heard");
check("one that is pulled out: what it heard is saved", [sound.why, isAbout(secondsOf(sound.recorded.path), 40 * 1024 / 44100, 0.15)], ["gone", true]);
await end();
check("and is in a note, although the window never put it into one", all(loose).filter(one => /^[^/]+\.md$/.test(one)).filter(one => text(join(loose, one)).includes(sound.recorded.row)).length, 1);
check("one that never says a word", await silent, [{ ready: true }, { wrong: "none" }]);

// --- a full drive ------------------------------------------------------------------------------------------------------
const card = join(base, "drives/CARD");
fs.mkdirSync(card);
if (program("mount", "-t", "tmpfs", "-o", "size=3m", "card", card).status === 0) {
    projects.shoot = { name: "Shoot", folder: join(card, "Shoot") };
    fs.mkdirSync(projects.shoot.folder);
    saveProjects();
    put(join(talks, "00000004/to.json"), JSON.stringify({ to: "shoot", moment: "2026-12-01 12.00" }));
    fs.truncateSync(put(join(talks, "00000004/Voice 2026-12-01 12.00.m4a")), 21 * 1000 * 1000);
    start(["shoot"], { env: hum });
    const note = (await hear(one => one.rescued, "a recording for a full drive", 20000)).rescued;
    await fresh();
    check("on a full drive it waits here, and its note knows where it is", [note, known.get(note).audios[0].path.startsWith(copies), fs.statSync(known.get(note).audios[0].path).size, all(card).filter(one => !one.endsWith(".md"))], ["shoot/2026-12-01 12.00.md", true, 21 * 1000 * 1000, []]);
    program("mount", "-o", "remount,size=40m", card);
    await fresh();
    check("until there is room", fs.statSync(join(card, "Shoot/Notes/Media/Voice 2026-12-01 12.00.m4a")).size, 21 * 1000 * 1000);
    await end();
    program("umount", "-l", card);
}
finish("voice notes");
