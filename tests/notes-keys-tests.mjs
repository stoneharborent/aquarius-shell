// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/notes/keys.js, actually run: do the keys do what they do on a Mac?
// =============================================================================
// First one key after the other, each with what is there before it and after it. Then a
// window that is as simple as can be, and somebody who presses any key at any time. No word
// may vanish that wasn't selected, and Cmd Z has to find the way back. Run it with:
//   node tests/notes-keys-tests.mjs            a new number each time makes other stories:
//   node tests/notes-keys-tests.mjs 7 5000     story 7, and 5000 more
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const load = path => {
    const box = vm.createContext({});
    vm.runInContext(readFileSync(join(root, path), "utf8").replace(/^\.pragma library$/m, ""), box, { filename: path });
    return box;
};
const note = load("apps/notes/note.js"), both = load("apps/notes/both.js"), places = load("miracle/places.js"), { keys, memory } = load("apps/notes/keys.js");
const k = keys(text => note.pieces(text, path => places.kindOfEnding(places.ending(path))));

let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}

// --- one key ---------------------------------------------------------------------------------
// "|" is the cursor, and what is selected stands in « ». "~" is the room below a last line.
const read = words => {
    const marks = [...words.matchAll(/[|«»]/g)].map((mark, n) => mark.index - n);
    return { text: words.replace(/[|«»~]/g, ""), from: marks[0], at: marks.at(-1) };
};
const show = now => {
    if (now === null)
        return "the field does it";
    const from = Math.min(now.from, now.at), until = Math.max(now.from, now.at), text = now.text.padEnd(until, "~");
    return from === until ? `${text.slice(0, from)}|${text.slice(from)}` : `${text.slice(0, from)}«${text.slice(from, until)}»${text.slice(until)}`;
};
function press(what, key, ways, ...more) {
    check(what, ways.map(([before]) => show(k[key](read(before), ...more))), ways.map(([, after]) => after));
}
const PICTURE = "![](Tower.jpg)", ALONE = "the field does it";

press("Return makes the next one", "enter", [["- [ ] Lens|", "- [ ] Lens\n- [ ] |"], ["- [x] Lens|", "- [x] Lens\n- [ ] |"], ["\t- [ ] Lens|", "\t- [ ] Lens\n\t- [ ] |"], ["- Lens|", "- Lens\n- |"], ["9. Lens|", "9. Lens\n10. |"], ["a|b", "a\n|b"]]);
press("in the middle it takes the rest along", "enter", [["- [x] Lens| and tripod", "- [x] Lens\n- [ ] |and tripod"], ["- [ ] a«b\n- [ ] c»d", "- [ ] a\n- [ ] |d"]]);
press("in front of the first word there comes one above", "enter", [["- [x] |Lens", "- [ ] \n- [x] |Lens"], ["# |Tower", "\n# |Tower"], ["|- Lens", "\n|- Lens"]]);
press("on an empty one the list ends", "enter", [["- [ ] a\n- [ ] |\nb", "- [ ] a\n|\nb"], ["- [ ] a\n\t- [ ] |", "- [ ] a\n- [ ] |"], ["- |", "|"], ["> |", "|"]]);
press("below a title there are plain words", "enter", [["# Tower|", "# Tower\n|"], ["## Tow|er", "## Tow\n|er"], ["# |", "\n# |"]]);
press("below a picture, too", "enter", [[`a\n\n«${PICTURE}»\n\nb`, `a\n\n${PICTURE}\n|\n\nb`], [`«${PICTURE}»`, `${PICTURE}\n|`], ["https://frame.io|", "https://frame.io\n|"]]);
press("with Shift it isn't one more", "enter", [["- [ ] Lens|", "- [ ] Lens\n|"], ["- [ ] Le|ns", "- [ ] Le\n|ns"]], true);
press("and in code it's only a new line", "enter", [["```\n- a|\n```", "```\n- a\n|\n```"]]);

press("Backspace makes it words again", "back", [["- [x] |Lens", "|Lens"], ["# |Tower", "|Tower"], ["- a\n- |b", "- a\n|b"], ["- [ ] a\n\t- [ ] |b", "- [ ] a\n- [ ] |b"], ["> - |b", "> |b"], ["- [ ]|", "|"]]);
press("after that both lines become one", "back", [["- [ ] a\n|b", "- [ ] a|b"], ["# T\n|b", "# T|b"], ["- [ ] a\n|\nb", "- [ ] a|\nb"], ["- [ ] a\n|", "- [ ] a|"]]);
press("in its words the field does it", "back", [["a|b", ALONE], ["a\n|b", ALONE], ["- [ ] a|", ALONE], ["```\n|a\n```", ALONE], ["```\n- |a\n```", ALONE]]);
press("what is selected goes", "back", [["a«b\n- [ ] c»d", "a|d"], ["- [ ] «a\n- [ ] b»\nc", "- [ ] |\nc"], ["«a»", "|"]]);
press("a picture is selected first", "back", [[`a\n\n${PICTURE}\n|b`, `a\n\n«${PICTURE}»\nb`], [`a\n\n${PICTURE}\n|\nb`, `a\n\n«${PICTURE}»\nb`], [`${PICTURE}\n|`, `«${PICTURE}»`]]);
press("and goes the second time, with an empty line", "back", [[`a\n\n«${PICTURE}»\n\nb`, "a\n|\nb"], [`a\n«${PICTURE}»\nb`, "a\n|\nb"], [`«${PICTURE}»`, "|"]]);
press("above it all there is nothing to take", "back", [["|a", "|a"], ["---\ntitle: x\n---\n|a", "---\ntitle: x\n---\n|a"]]);
press("code stays in one piece", "back", [["```\nx\n```\n|b", "```\nx\n```|\nb"], ["```\nx\n```\n|\nb", "```\nx\n```|\nb"]]);
press("the other way it takes the next sign along", "ahead", [["- [ ] a|\n- [ ] b", "- [ ] a|b"], ["a|\n- b", "a|b"], ["- [ ] a|\nb", "- [ ] a|b"], ["- [ ] a\n|\n- [ ] b", "- [ ] a\n- [ ] |b"], ["a|b", ALONE], ["a|", "a|"], ["- [ ]|", "- [ ]|"]]);
press("and a picture is selected first, too", "ahead", [[`a|\n${PICTURE}\nb`, `a\n«${PICTURE}»\nb`], [`a\n|\n${PICTURE}`, `a\n«${PICTURE}»`]]);

press("Tab goes one deeper", "tab", [["- a\n- |b", "- a\n\t- |b"], ["- a\n- «b\n- c»", "- a\n\t- «b\n\t- c»"], ["- a\n  - b\n- [ ] c|", "- a\n  - b\n  - [ ] c|"], ["> - [ ] a\n> - [ ] |b", "> - [ ] a\n> \t- [ ] |b"]]);
press("but only below another one", "tab", [["- |a", "- |a"], ["- a\n\t- |b", "- a\n\t- |b"], ["words\n- |b", "words\n- |b"], ["a|b", ALONE]]);
press("and with Shift back again", "tab", [["- a\n\t- |b", "- a\n- |b"], ["- |a", "- |a"], ["- a\n    - |b", "- a\n- |b"]], true);

press("words become a to-do", "turn", [["|", "- [ ] |"], ["Le|ns", "- [ ] Le|ns"], ["- Le|ns", "- [ ] Le|ns"], ["# |Lens", "- [ ] |Lens"], ["«a\n\nb»", "- [ ] «a\n\n- [ ] b»"], ["- [x] «a\nb»", "- [x] «a\n- [ ] b»"]], "todo");
press("and words again, the second time", "turn", [["- [x] Le|ns", "Le|ns"], ["- [ ] «a\n\n- [x] b»", "«a\n\nb»"]], "todo");
press("a title", "turn", [["Tow|er\nb", "# Tow|er\nb"], ["## Tow|er", "# Tow|er"], ["\t- [ ] Tow|er", "# Tow|er"], ["# Tow|er", "Tow|er"]], "title");
press("a list, but pictures stay what they are", "turn", [[`«a\n${PICTURE}\nb»`, `- «a\n${PICTURE}\n- b»`], [`«${PICTURE}»`, `«${PICTURE}»`], ["```\n|a\n```", "```\n|a\n```"]], "list");
press("plain words", "turn", [["1. a|b", "a|b"], ["a|b", "a|b"], ["> - a|b", "> a|b"]], "words");
press("a tick, and none if all have one", "tick", [["- [ ] a|", "- [x] a|"], ["- [ ] «a\n- [x] b»", "- [x] «a\n- [x] b»"], ["- [x] «a\n- [x] b»", "- [ ] «a\n- [ ] b»"], ["a|", ALONE]]);
press("a box is a to-do", "expand", [["[] |", "- [ ] |"], ["a\n[ ] |b", "a\n- [ ] |b"], ["- [] |", "- [ ] |"], ["a [] |", ALONE], ["- [ ] |", ALONE], ["[]|", ALONE]]);

press("one line that is pasted", "write", [["- [ ] Le|ns", "- [ ] Le- 5|ns"], ["a«b\n- [ ] c»d", "a- 5|d"], [`a\n«${PICTURE}»\nb`, `a\n${PICTURE}\n- 5|\nb`], ["- [ ]|", "- 5|"]], "- 5");
press("several lines are several to-dos", "write", [["- [x] |", "- [x] a\n- [ ] b|"], ["- [x] Le|ns", "- [x] Lea\n- [ ] b|ns"], ["2. |", "2. a\n3. b|"], ["x|", "xa\nb|"], ["# |", "# a\nb|"]], "a\n\nb".replace("\n\n", "\n"));
press("an empty line isn't one", "write", [["- [ ] |", "- [ ] a\n- [ ] b|"], ["|", "a\n\nb\n|"]], "a\n\nb\n");
press("a list that comes in stays as it is", "write", [["- [ ] |", "- [x] a\n- [ ] b|"], ["|", "- [x] a\n- [ ] b|"], ["- [ ] Lens |", "- [ ] Lens a\n- [ ] b|"], ["```\n|\n```", "```\n- [x] a\n- [ ] b|\n```"]], "- [x] a\n- [ ] b");
press("a picture has an empty line above and below", "insert", [["|", `${PICTURE}\n|`], ["a|", `a\n\n${PICTURE}\n|`], ["a|b\nc", `ab\n\n${PICTURE}\n|\nc`], ["a\n|\nb", `a\n\n${PICTURE}\n|\nb`], ["a\n\n|\n\nb", `a\n\n${PICTURE}\n|\nb`], ["- [ ] a|\n- [ ] b", `- [ ] a\n\n${PICTURE}\n|\n- [ ] b`]], PICTURE);
press("above the line if the cursor is in front of it", "insert", [["a\n|b", `a\n\n${PICTURE}\n|\nb`], ["- [ ] |a", `${PICTURE}\n|\n- [ ] a`], ["---\ntitle: x\n---\n|a", `---\ntitle: x\n---\n\n${PICTURE}\n|\na`]], PICTURE);
press("and never into another one, or into code", "insert", [["a\n\n«![](b.jpg)»", `a\n\n![](b.jpg)\n\n${PICTURE}\n|`], ["```\nx|\n```\nb", `\`\`\`\nx\n\`\`\`\n\n${PICTURE}\n|\nb`]], PICTURE);

press("to the right, over a picture", "step", [["a|\n- [ ] b", "a\n- [ ] |b"], [`a|\n${PICTURE}\nb`, `a\n«${PICTURE}»\nb`], [`a\n«${PICTURE}»\nb`, `a\n${PICTURE}\n|b`], [`«${PICTURE}»`, `${PICTURE}~|`], ["a|b", ALONE], ["a|", "a|"], ["a«b\n- [ ] c»d", "ab\n- [ ] c|d"]], 1);
press("to the left", "step", [["a\n- [ ] |b", "a|\n- [ ] b"], [`a\n${PICTURE}\n|b`, `a\n«${PICTURE}»\nb`], [`a\n«${PICTURE}»\nb`, `a|\n${PICTURE}\nb`], ["---\ntitle: x\n---\n|a", "---\ntitle: x\n---\n|a"], ["a«b\n- [ ] c»d", "a|b\n- [ ] cd"]], -1);
press("with Shift, what is selected grows", "step", [[`a|\n${PICTURE}\nb`, `a«\n${PICTURE}»\nb`], [`a«\n${PICTURE}»\nb`, `a«\n${PICTURE}\n»b`], ["a«\n- [ ] »b", ALONE]], 1, true);

// Where the cursor can be, and what a field says after somebody has typed in it.
const settled = (text, from, at = from) => show(k.settle({ text, from, at }));
check("not above the note, not in a sign, and below everything there is room", [settled("---\ntitle: x\n---\n# T", 0), settled("a\n- [ ] b", 4), settled(`a\n${PICTURE}`, 999), settled("---\ntitle: x\n---", 0), settled("", 5)],
    ["---\ntitle: x\n---\n# |T", "a\n- [ ] |b", `a\n${PICTURE}~|`, "---\ntitle: x\n---~|", "|"]);
check("a picture is selected as a whole", [settled(`a\n${PICTURE}\nb`, 0, 5), settled(`a\n${PICTURE}\nb`, 5, 0).length], [`«a\n${PICTURE}»\nb`, 20]);
check("but not one that only begins there", [settled(`a\n${PICTURE}\nb`, 0, 2), settled(`a\n${PICTURE}\nb`, 16, 18)], [`«a»\n${PICTURE}\nb`, `a\n${PICTURE}\n«b»`]);
check("an address that is being typed is still words", ["a\nhttps://f|\nb", "a\nhttps://f\n|b"].map(words => k.rows(read(words)).map(row => row.kind)), [["text"], ["text", "page", "text"]]);
const typing = (before, n, words, at = words.length) => show(k.fill(read(before), n, words, at, at));
check("typed in its field", [typing("a\n- [ ] |b\nc", 1, "bx"), typing("- [ ]|", 0, "a"), typing(`${PICTURE}~|`, 1, "a"), typing("|\nb", 0, "# \nb", 2), typing("a|", 0, "https://f"), typing("- [ ] |a", 0, " a", 1), typing("a", 0, " a", 1)], ["a\n- [ ] bx|\nc", "- [ ] a|", `${PICTURE}\na|`, "# |\nb", "https://f|", "- [ ] |a", " |a"]);
check("on the clipboard", ["- [ ] «a\n- [ ] b»", "- [ ] «a»\nb", "- [ ] x«a\n- [ ] b»"].map(words => k.copy(read(words))), ["- [ ] a\n- [ ] b", "a", "a\n- [ ] b"]);
check("somebody else's words, and the cursor stays in its own", [["a\nb|", "a\nnew\nb"], ["a|\nb", "a\nnew\nb"], ["|b", "new\nb"], ["a\nold b|", "a\nb"], ["a\nlens|", "a\n"], ["le|ns\na", "BOAT\na"]].map(([before, text]) => show(k.follow(read(before), both.steps(read(before).text, text)))),
    ["a\nnew\nb|", "a|\nnew\nb", "new\n|b", "a\nb|", "a\n|", "BO|AT\na"]);

// --- what Cmd Z brings back ------------------------------------------------------------------------
// The keys of a window that is as simple as can be. What k gives back as null, its field does.
class Window {
    constructor(text) {
        this.now = k.settle({ text, from: 0, at: 0 });
        this.steps = memory(both.rimOf);
        this.time = 0;
        // Every text that was there, and which of them it is now.
        this.texts = [this.now.text];
        this.at = 0;
    }
    take(next, isOwn = false) {
        this.steps.did(this.now, next, this.time, isOwn);
        if (next.text !== this.now.text)
            this.texts.splice(++this.at, Infinity, next.text);
        this.now = next;
    }
    press(key, ...more) {
        const next = k[key](this.now, ...more);
        if (next !== null)
            this.take(next, !["enter", "back", "ahead", "cut"].includes(key));
        else if (key === "back" || key === "ahead" || key === "step")
            this.field(key, ...more);
    }
    // One sign further in a field, and an emoji is one sign.
    field(key, by = key === "back" ? -1 : 1, isShift = false) {
        const n = k.rowAt(this.now, this.now.at), row = k.rows(this.now)[n], words = this.now.text.slice(row.start, row.until), at = this.now.at - row.start;
        if (key === "step" && this.now.from !== this.now.at && !isShift) {
            const place = by < 0 ? Math.min(this.now.from, this.now.at) : Math.max(this.now.from, this.now.at);
            return this.take(k.settle({ ...this.now, from: place, at: place }));
        }
        const wide = (by < 0 ? /[\ud800-\udbff][\udc00-\udfff]$/.test(words.slice(0, at)) : /^[\ud800-\udbff][\udc00-\udfff]/.test(words.slice(at))) ? 2 : 1, to = at + by * wide;
        if (key === "step")
            this.take(k.settle({ ...this.now, from: isShift ? this.now.from : row.start + to, at: row.start + to }));
        else
            this.take(k.fill(this.now, n, words.slice(0, Math.min(at, to)) + words.slice(Math.max(at, to)), Math.min(at, to), Math.min(at, to)));
    }
    type(words) {
        for (const letter of words) {
            const from = Math.min(this.now.from, this.now.at), until = Math.max(this.now.from, this.now.at), n = k.rowAt(this.now, from), row = k.rows(this.now)[n];
            if (letter === "\n")
                this.press("enter");
            else if (row.isWhole || until > row.until)
                this.take(k.write(this.now, letter));
            else
                this.take(k.fill(this.now, n, this.now.text.slice(row.start, from) + letter + this.now.text.slice(until, row.until), from - row.start + letter.length, from - row.start + letter.length));
            if (letter === " ")
                this.press("expand");
            this.time += 100;
        }
    }
    undo() {
        const next = this.steps.undo(this.now);
        this.now = next === null ? this.now : k.settle(next);
        return next !== null;
    }
    redo() {
        const next = this.steps.redo(this.now);
        this.now = next === null ? this.now : k.settle(next);
        return next !== null;
    }
    // Another computer changed the note as well.
    theirs(text) {
        const steps = both.steps(this.now.text, text);
        this.steps.theirs(steps);
        this.now = k.follow(this.now, steps);
    }
    // All that Cmd Z shows, one after the other.
    way() {
        const out = [];
        while (this.undo())
            out.push(show(this.now));
        return out;
    }
}
const after = (text, story) => {
    const one = new Window("");
    one.now = read(text);
    story(one);
    return one;
};
check("one to-do after the other", after("|", one => one.type("[] Lens\nTripod")).way(), ["- [ ] Lens|", "- [ ] |", "[] |", "|"]);
check("what somebody corrects while typing belongs to it", after("|", one => { one.type("The towr"); one.press("back"); one.type("er"); }).way(), ["|"]);
check("and if nothing is left of it, there is nothing to take back", after("a|", one => { one.type("b"); one.press("back"); }).way(), []);
check("a pause parts it", after("|", one => { one.type("The"); one.time += 2000; one.type(" tower"); }).way(), ["The|", "|"]);
check("and so does a long line", after("|", one => one.type("word ".repeat(40))).way().map(text => text.length), [196, 131, 66, 1]);
check("Backspace takes back as much as it took", after("The tower at night|", one => { for (let n = 0; n < 9; n++) one.press("back"); }).way(), ["The tower at night|"]);
check("a word typed over another one", after("The \u00abtower\u00bb at night", one => one.type("old lamp")).way(), ["The \u00abtower\u00bb at night"]);
check("a tick, a turn and a picture are one step each", after("a|", one => { one.press("turn", "todo"); one.press("tick"); one.press("insert", PICTURE); one.type("b"); }).way(), [`- [x] a\n\n${PICTURE}\n|`, "- [x] a|", "- [ ] a|", "a|"]);
check("and forward again", after("a|", one => { one.press("turn", "todo"); one.type("b"); one.way(); one.redo(); one.redo(); one.redo(); }).now, read("- [ ] ab|"));
check("then the next letter is a new step", after("|", one => { one.type("a"); one.undo(); one.redo(); one.type("b"); }).way(), ["a|", "|"]);
check("a note that isn't the same any more is left alone", after("a|", one => { one.type("b"); one.type("c"); one.now = read("other words|"); one.undo(); one.undo(); }).now, read("other words|"));
check("but not once something new is there", after("a|", one => { one.type("b"); one.undo(); one.type("c"); one.redo(); }).now, read("ac|"));
check("what somebody else wrote in the meantime stays", after("Lens\n|", one => { one.type("Tripod"); one.theirs("Fog\nLens, 40 mm\nTripod\nBoat"); }).way(), ["Fog\nLens, 40 mm\n|\nBoat"]);
check("a line that they changed stays as they left it, and the others go", after("|", one => { for (const line of ["Lens\n", "Tripod\n", "Boat"]) { one.type(line); one.time += 2000; } one.theirs("Lens\nTripod, the high one\nBoat"); }).way(),
    ["Lens\nTripod, the high one\n|", "\nTripod, the high one\n|"]);
check("and forward, too", after("Lens\n|", one => { one.type("Tripod"); one.undo(); one.theirs("Fog\nLens\n"); one.redo(); }).now, read("Fog\nLens\nTripod|"));

// --- any key, at any time -------------------------------------------------------------------------------
// Every word and every picture has a number, so it's easy to see which one is gone.
const SEED = +(process.argv[2] ?? 1), STORIES = +(process.argv[3] ?? 1500);
let seed = 1, number = 0;
const dice = most => (seed = (seed * 48271) % 2147483647) % most, one = list => list[dice(list.length)];
const word = () => `w${++number}e`, wordsIn = text => (text.match(/[wpt]\d+e/g) ?? []).join(" ");
const lines = [() => word(), () => `${word()} ${word()}`, () => "", () => "", () => `- [ ] ${word()}`, () => `- [x] ${word()} ${word()}`, () => `\t- [ ] ${word()}`, () => "- [ ] ", () => "- [ ]", () => `# ${word()}`, () => `## ${word()} ##`, () => "# ",
    () => `- ${word()}`, () => `  - ${word()}`, () => `3. ${word()}`, () => `> ${word()}`, () => `> - [ ] ${word()}`, () => `![](p${++number}e.jpg)`, () => `![[p${++number}e.m4a]]`, () => `https://a.b/p${++number}e`, () => "```", () => "---", () => "title: x", () => `  ${word()} \ud83c\udfac`];
const textOf = most => Array.from({ length: dice(most) }, () => one(lines)()).join("\n") + one(["", "\n"]);
const letters = ["x", " ", "-", "#", "[", "]", ">", "1", ".", "`", "\n", "\ud83c\udfac", "- ", "[] ", "# ", "```", "https://a.b/c"];
const press1 = { enter: [[], [true]], back: [[]], ahead: [[]], cut: [[]], tab: [[], [true]], turn: [["todo"], ["title"], ["list"], ["words"]], tick: [[]], step: [[1], [-1], [1, true], [-1, true]] };

function story(number1) {
    seed = number1 * 7919 + 1;
    number = 0;
    const own = new Window(textOf(12)), first = own.now.text, isAlone = dice(2) === 0, log = [], wrong = what => [what, JSON.stringify(first), ...log.slice(-6)].join("\n      ");
    const theirs = new Set(), gone = new Set();
    for (let turn = dice(60); turn >= 0; turn--) {
        const was = own.now, low = Math.min(was.from, was.at), high = Math.max(was.from, was.at), row = k.rows(was)[k.rowAt(was, low)], isPicked = row.isWhole && low === row.from && high === row.until;
        const kind = one(["key", "key", "key", "key", "type", "type", "write", "insert", "place", "place", "place", "undo", "redo", "theirs"]), key = one(Object.keys(press1)), more = one(press1[key]);
        own.time += one([50, 200, 2000]);
        // The parts that have to be there after it, and two halves of a word can meet again.
        let wanted = null;
        if (kind === "key") {
            log.push(`${key} ${more} at ${JSON.stringify(show(was))}`);
            own.press(key, ...more);
            const takes = key === "enter" ? !isPicked : ["back", "ahead", "cut"].includes(key) && low !== high;
            wanted = takes ? [was.text.slice(0, low), was.text.slice(high)] : key === "back" || key === "ahead" ? null : [was.text];
            if (key === "step" && own.now.text !== was.text)
                return wrong("an arrow key changed the note");
            // One letter less, and it wasn't one of a picture or of two words.
            if (wanted === null && Math.abs(wordsIn(was.text).split(" ").length - wordsIn(own.now.text).split(" ").length) > 1)
                return wrong("Backspace took more than a letter");
        } else if (kind === "type") {
            const words = one(letters);
            log.push(`types ${JSON.stringify(words)} at ${JSON.stringify(show(was))}`);
            own.type(words);
            wanted = isPicked || low === high ? null : [was.text.slice(0, low), words, was.text.slice(high)];
            if (isPicked && !wordsIn(own.now.text).includes(wordsIn(was.text.slice(low, high))))
                return wrong("a letter took a picture away");
        } else if (kind === "write" || kind === "insert") {
            const words = kind === "insert" ? `![](p${++number}e.jpg)` : textOf(4);
            log.push(`${kind} ${JSON.stringify(words)} at ${JSON.stringify(show(was))}`);
            own.press(kind, words);
            // A picture never goes into the middle of a line.
            if (kind === "write")
                wanted = [was.text.slice(0, isPicked ? high : low), wordsIn(words) && words, was.text.slice(high)];
            else if (wordsIn(own.now.text.replace(words, "")) !== wordsIn(was.text) || !own.now.text.includes(words))
                return wrong("something is gone after a picture came in");
        } else if (kind === "place") {
            const from = dice(was.text.length + 2);
            own.now = k.settle({ text: was.text, from, at: dice(2) ? from : dice(was.text.length + 2) });
            log.push(`goes to ${JSON.stringify(show(own.now))}`);
        } else if (kind === "theirs" && !isAlone) {
            const all = was.text.split("\n"), more = one([[], [`t${++number}e`], [`- [ ] t${++number}e`, `t${++number}e`]]);
            all.splice(dice(all.length + 1), dice(3) === 0 ? 1 : 0, ...more);
            own.theirs(all.join("\n"));
            wordsIn(more.join("\n")).split(" ").filter(word => word !== "").forEach(word => theirs.add(word));
            log.push(`somebody else makes ${JSON.stringify(show(own.now))}`);
            if (own.now.text !== all.join("\n"))
                return wrong("somebody else's words didn't come in");
        } else if (kind === "undo" || kind === "redo") {
            if (own[kind]() && isAlone) {
                // It is what was there before, or what was there after that.
                own.at = kind === "undo" ? own.texts.lastIndexOf(own.now.text, own.at - 1) : own.texts.indexOf(own.now.text, own.at + 1);
                if (own.at < 0)
                    return wrong(`${kind} shows something that never was: ${JSON.stringify(own.now.text)}`);
            }
            log.push(`${kind} makes ${JSON.stringify(show(own.now))}`);
            if ([...theirs].some(word => was.text.includes(word) && !own.now.text.includes(word) && !gone.has(word)))
                return wrong(`${kind} takes somebody else's words`);
        }
        if (wanted !== null && !["|", ""].some(between => wordsIn(wanted.join(between)) === wordsIn(own.now.text)))
            return wrong(`a word is gone: ${wordsIn(own.now.text)}, not ${wordsIn(wanted.join("|"))}`);
        if (JSON.stringify(k.settle(own.now)) !== JSON.stringify(own.now))
            return wrong(`the cursor is nowhere: ${JSON.stringify(show(own.now))}`);
        const rows = k.rows(own.now);
        if (rows.map(row => row.raw).join("") !== own.now.text || rows.at(-1).isWhole || rows.some(row => row.until < row.start && row.kind !== "top"))
            return wrong("the rows aren't the note");
        if (kind !== "theirs" && kind !== "undo" && kind !== "redo")
            wordsIn(was.text).split(" ").filter(word => !own.now.text.includes(word)).forEach(word => gone.add(word));
    }
    const last = own.texts.at(-1), all = own.now.text;
    while (own.undo())
        if ([...theirs].some(word => all.includes(word) && !gone.has(word) && !own.now.text.includes(word)))
            return wrong(`Cmd Z takes somebody else's words: ${JSON.stringify(own.now.text)}`);
    if (!isAlone)
        return "";
    if (own.now.text !== first)
        return wrong(`Cmd Z doesn't find the way back: ${JSON.stringify(own.now.text)}`);
    while (own.redo());
    return own.now.text === last ? "" : wrong(`and not the way forward: ${JSON.stringify(own.now.text)}, not ${JSON.stringify(last)}`);
}
const lost = [];
for (let turn = 0; turn < STORIES && lost.length < 5; turn++) {
    const wrong = story(SEED + turn);
    if (wrong !== "")
        lost.push(`story ${SEED + turn}: ${wrong}`);
}
lost.forEach(one => console.log(`    ${one}`));
check(`${STORIES} notes in which somebody presses any key`, lost.length, 0);

console.log(failed === 0 ? `  ${done} of ${done} checks on the keys in a note passed` : `  ${failed} of ${done} checks on the keys in a note FAILED`);
process.exit(failed === 0 ? 0 : 1);
