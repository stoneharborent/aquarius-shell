// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pen.js and worker.js together, actually run: from the keys to the file
// =============================================================================
// notes-pen-tests.mjs tells thousands of stories in a second, but there the helper is only
// pretended. Here it is the real one with real files, so everything takes its time. Somebody
// types ten times as fast as a person, in one note and then in another, moves them and throws
// them away. Meanwhile the helper is ended in the middle of its work, or the window with it, as
// if the computer went off. The drive comes and goes, and other apps write in the same notes.
//
//   node tests/notes-typing-tests.mjs         one story of each kind, eight seconds each
//   node tests/notes-typing-tests.mjs 7 30    story 7, for thirty seconds
//
// It needs what notes-worker-tests.mjs needs.
// =============================================================================
import fs from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { all, ask, away, check, copies, copy, cut, desk, drive, end, film, finish, fresh, helper, home, known, loose, pause, plug, put, start, tell, text, unplug } from "./pretend-notes.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
function load(path) {
    const box = vm.createContext({});
    vm.runInContext(fs.readFileSync(join(root, path), "utf8").replace(/^\.pragma library$/m, ""), box, { filename: path });
    return box;
}
const { merge } = load("apps/notes/both.js"), quick = load("apps/notes/pen.js");
Object.assign(quick, { REST: 50, MOST: 300, LATE: 200, AGAIN: 500 });

let seed = +(process.argv[2] ?? 1);
const dice = most => (seed = (seed * 48271) % 2147483647) % most;
for (let n = 0; n < 5; n++)
    dice(2);
const long = +(process.argv[3] ?? 8) * 1000, trash = join(process.env.XDG_DATA_HOME, "Trash/files");

// --- somebody else -------------------------------------------------------------------------------
// All that lies in these folders, as [path, words].
const isNote = name => /\.md$/.test(name) && !/(^|\/)\./.test(name);
const notesOf = folder => all(folder).filter(isNote).map(name => [join(folder, name), text(join(folder, name))]);
const wordsIn = words => words?.match(/\b[mp]\d+\b/g) ?? [];
const deskNow = () => fs.existsSync(drive) ? desk : join(away, "Film/Notes");
const inTheEnd = () => [join(cut, "Notes"), loose, deskNow(), trash].flatMap(notesOf);
const parked = () => all(join(copies, ".unsaved")).map(name => text(join(copies, ".unsaved", name)));

let mine = null, page = null, open = "", isUp = false, count = 0, longest = 0;
const typed = new Map(), lost = new Set(), wrong = [];        // `lost` was taken out on purpose
const word = who => {
    typed.set(`${who}${++count}`, Date.now());
    return `${who}${count}`;
};
// A new window, and a new file for what it can't bring to its notes in time.
function window() {
    const path = join(copies, ".unsaved", `${open = dice(1 << 30).toString(16)}.json`);
    page = null;
    mine = quick.pen({
        tell: order => isUp && tell(order), merge,
        park: list => fs.renameSync(put(join(copies, ".unsaved", ".new"), JSON.stringify(list)), path),
        say: (what, one) => {
            if (what === "gone" && one === page)
                page = null;
        }
    });
}
function begin() {
    const whose = mine;
    start(undefined, { open, told: line => whose === mine && mine.hear(line, Date.now()) });
    isUp = true;
}
async function kill() {
    const over = new Promise(next => helper.on("close", next));
    isUp = false;
    helper.kill("SIGKILL");
    await over;
    if (helper.errors.split("\n").some(line => /JS ERROR|Error/.test(line)))
        wrong.push(`the helper complained: ${helper.errors.slice(0, 300)}`);
}
// The computer goes off. Only what was typed a moment ago may be missing.
async function goesOff() {
    const now = Date.now();
    await kill();
    const there = new Set([...inTheEnd(), ...notesOf(join(copy(), "Notes"))].flatMap(([, words]) => wordsIn(words)).concat(parked().flatMap(wordsIn)));
    for (const [one, since] of typed)
        if (!there.has(one) && !lost.has(one)) {
            longest = Math.max(longest, now - since);
            lost.add(one);
        }
    window();
    begin();
}

function writes() {
    const lines = page.text.split("\n"), at = dice(lines.length), what = dice(20);
    if (what < 12) {
        // Mostly at the end of the last line.
        const where = what < 9 ? lines.length - 1 : at;
        lines[where] = `${lines[where]} ${word("m")}`.trimStart();
    } else if (what < 16) {
        lines.splice(at + 1, 0, word("m"));
    } else if (what < 18) {
        const [out] = wordsIn(page.text);
        if (!out)
            return;
        lost.add(out);
        lines.splice(0, lines.length, ...page.text.replace(new RegExp(` ?\\b${out}\\b`), "").split("\n"));
    } else {
        lines.push(word("m"));
    }
    mine.type(page, lines.join("\n"), Date.now());
}
const KEYS = ["cut", "film", "talk", ""];
function does() {
    const now = Date.now(), notes = [...known.keys()], one = notes[dice(notes.length || 1)], what = dice(40);
    if (!page || what === 0) {
        if (page)
            mine.leave(page, now);
        page = dice(4) === 0 || one === undefined ? mine.begin(KEYS[dice(4)]) : mine.open(one);
    } else if (page.text === null) {
        return;
    } else if (what === 1 && page.note !== "") {
        mine.order({ move: [page.note], to: KEYS[dice(4)] }, now);
    } else if (what === 2 && page.note !== "" && dice(3) === 0) {
        mine.order({ bin: [page.note] }, now);
        page = null;
    } else if (what === 3 && page.note !== "" && isUp) {
        tell({ name: page.note, words: `Name ${dice(5)}` });
    } else {
        writes();
    }
}
// Another app. The helper is held meanwhile, because these are two steps, and it isn't done if the
// helper has just finished writing itself: notes-worker-tests.mjs has that.
function otherWrites() {
    const folder = dice(3) === 0 && fs.existsSync(drive) ? desk : join(cut, "Notes");
    helper.kill("SIGSTOP");
    const notes = notesOf(folder), [path, words] = notes[dice(notes.length || 1)] ?? [], what = dice(12);
    if (path && !all(folder).some(name => /(^|\/)\.miracle-/.test(name))) {
        const lines = words.split("\n"), at = dice(lines.length);
        if (what < 5)
            lines.splice(at, 0, word("p"));
        else if (what < 8)
            lines[at] += ` ${word("p")}`;
        else if (what < 10)
            wordsIn(lines.splice(at, 1)[0]).forEach(gone => lost.add(gone));
        const to = join(dirname(path), what === 10 ? `By phone ${dice(100)}.md` : ".theirs");
        if (what === 11 && dice(3) === 0) {
            wordsIn(words).forEach(gone => lost.add(gone));
            fs.rmSync(path);
        } else if (what < 10) {
            fs.renameSync(put(to, lines.join("\n")), path);
        } else if (what === 10 && !fs.existsSync(to)) {
            fs.renameSync(path, to);
        }
    }
    helper.kill("SIGCONT");
}

// --- a story ----------------------------------------------------------------------------------------
async function story(what, { others = false, falls = false, off = false, drives = false }) {
    wrong.length = longest = 0;
    window();
    begin();
    const until = Date.now() + long;
    for (let turn = 1; Date.now() < until; turn++) {
        does();
        if (others && dice(12) === 0)
            otherWrites();
        if (drives && dice(60) === 0)
            fs.existsSync(drive) ? unplug() : plug();
        if (falls && dice(50) === 0) {
            await kill();
            does();
            begin();
            mine.again(Date.now());
        }
        if (off && dice(120) === 0)
            await goesOff();
        const rest = Date.now() + [6, 12, 25, 70, 250][dice(5)] * (1 + dice(2));
        do {
            await pause(Math.min(25, Math.max(1, rest - Date.now())));
            if (mine.isBusy())
                mine.rest(Date.now());
        } while (Date.now() < rest);
    }
    if (!fs.existsSync(drive))
        plug();
    // The window closes, and the next one opens.
    mine.finish(Date.now());
    for (const late = Date.now() + 10000; !mine.isDone() && Date.now() < late; await pause(20))
        mine.rest(Date.now());
    if (!mine.isDone())
        wrong.push(`there was no end: ${JSON.stringify(mine.waiting()).slice(0, 300)}`);
    mine.giveUp(Date.now());
    isUp = false;
    const [code, errors] = await end();
    if (code !== 0 || errors.length > 0)
        wrong.push(`the helper ended with ${code}: ${errors.join(" ").slice(0, 300)}`);
    window();
    begin();
    await fresh();
    await fresh();
    const last = inTheEnd(), there = new Map(last.flatMap(([, words]) => wordsIn(words)).map(one => [one, []])), names = last.map(([path]) => path);
    // What was thrown away may be there in another version as well.
    last.filter(([path]) => !path.startsWith(trash)).forEach(([path, words]) => wordsIn(words).forEach(one => there.get(one).push(path.replace(/^.*?\/(?=Cut|Documents|Film)/, ""))));
    const missing = [...typed.keys()].filter(one => !there.has(one) && !lost.has(one)), doubled = [...there].filter(([, paths]) => paths.length > 1);
    if (missing.length > 0)
        wrong.push(`lost: ${missing.join(" ")}`);
    if (!others && names.some(name => /conflict/.test(name)))
        wrong.push(`two versions, and nobody else was there: ${names.filter(name => /conflict/.test(name)).join(", ")}`);
    if (!others && doubled.length > 0)
        wrong.push(`twice: ${doubled[0][0]} is in ${doubled[0][1].join(" and ")}, and ${doubled.length - 1} more`);
    if (longest > 1500)
        wrong.push(`the computer went off, and what was typed ${longest} ms before that was gone`);
    const here = notesOf(join(copy(), "Notes")).map(([path, words]) => [path.slice(copy().length), words]), over = notesOf(desk).map(([path, words]) => [path.slice(film.length), words]);
    if (JSON.stringify(here) !== JSON.stringify(over))
        wrong.push(`the drive has others than the couch: ${here.map(([name]) => name)} and ${over.map(([name]) => name)}`);
    if (parked().some(list => list !== "[]"))
        wrong.push(`something still waits: ${parked()}`);
    check(`${what}: ${count} words, and all are where they belong`, wrong, []);
    // The next story begins with nothing.
    isUp = false;
    await end();
    typed.clear();
    lost.clear();
    count = 0;
    for (const folder of [join(cut, "Notes"), loose, desk, trash, copies])
        fs.rmSync(folder, { recursive: true, force: true });
}

const kinds = {
    "somebody types": {}, "and the helper falls over": { falls: true }, "and the computer goes off": { off: true }, "and the drive comes and goes": { drives: true },
    "and other apps write, too": { others: true }, "all of that at once": { others: true, falls: true, off: true, drives: true }
};
for (const [what, kind] of Object.entries(kinds))
    await story(what, kind);
finish("words from the keys to the file");
