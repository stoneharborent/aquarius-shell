// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/notes/pen.js, actually run: does a word get lost between the keys and the file?
// =============================================================================
// Somebody types, goes from note to note, moves them and throws them away. The helper takes
// its time meanwhile, falls over in the middle of it, or the computer goes off. And somebody
// else writes in the same notes. At the end every word has to be there that nobody took out
// on purpose. The helper in here does with a few words in memory what worker.js does with
// files, and the time is made up as well. Run it with:
//   node tests/notes-pen-tests.mjs            the same stories each time
//   node tests/notes-pen-tests.mjs 7 5000     story 7, and 5000 more
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
function load(path) {
    const box = vm.createContext({});
    vm.runInContext(readFileSync(join(root, path), "utf8").replace(/^\.pragma library$/m, ""), box, { filename: path });
    return box;
}
const both = load("apps/notes/both.js"), { pen } = load("apps/notes/pen.js"), { nameFor } = load("apps/notes/note.js");

let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}

// --- one after the other ------------------------------------------------------------------
// A pen, and all that it tells. `answer` is a line from the helper.
function hand() {
    const all = { told: [], parked: [], said: [] };
    const mine = pen({ tell: order => all.told.push(order), park: list => all.parked.push(list), merge: both.merge, say: (what, page, old) => all.said.push(old === undefined ? what : `${what} ${old}`) });
    all.pen = mine;
    all.last = () => all.told[all.told.length - 1];
    all.opened = (note, words) => {
        const page = mine.open(note);
        mine.hear({ text: note, words, print: `#${words}`, tag: all.last().tag }, 0);
        all.told.length = all.said.length = 0;
        return page;
    };
    return all;
}
const short = orders => orders.map(({ tag, ...rest }) => rest);
{
    const h = hand(), page = h.opened("cut/Friday.md", "Friday\n");
    h.pen.type(page, "Friday\nT", 1000);
    h.pen.rest(1250);
    h.pen.type(page, "Friday\nTower", 1300);
    h.pen.rest(1700);
    check("nothing goes while somebody types", h.told.length, 0);
    h.pen.rest(1800);
    check("after a short rest it does", short(h.told), [{ keep: "cut/Friday.md", text: "Friday\nTower", was: "#Friday\n" }]);
    h.pen.type(page, "Friday\nTower, 5:30", 1900);
    h.pen.rest(3000);
    check("one at a time", h.told.length, 1);
    h.pen.hear({ kept: "cut/Friday.md", print: "#1", tag: h.last().tag }, 3100);
    check("and then what was typed in the meantime", short(h.told.slice(1)), [{ keep: "cut/Friday.md", text: "Friday\nTower, 5:30", was: "#1" }]);
    h.pen.hear({ changed: "cut", notes: [{ note: "cut/Friday.md", print: "#2" }], gone: [] }, 3200);
    h.pen.hear({ kept: "cut/Friday.md", print: "#2", tag: h.last().tag }, 3200);
    check("then it is quiet again", [h.pen.isBusy(), h.told.length, h.said, h.parked], [false, 2, [], []]);
    let now = 4000;
    for (; h.told.length === 2; now += 100)
        h.pen.type(page, `${page.text}.`, now) ?? h.pen.rest(now);
    check("somebody who never stops typing: after three seconds", now - 4000, 3100);
}
{
    const h = hand(), page = h.pen.begin("cut");
    h.pen.type(page, " \n", 0);
    h.pen.rest(9000);
    check("a new note without a word is none", [h.told, h.pen.isBusy()], [[], false]);
    h.pen.type(page, "Tower", 10000);
    h.pen.leave(page, 10010);
    check("with one it is made as soon as somebody leaves it", short(h.told), [{ make: "cut", text: "Tower" }]);
    check("coming back before it is there: it's still the same one", (h.pen.hear({ made: "cut/Tower.md", print: "#Tower", tag: h.last().tag }, 10050), h.said), ["name "]);
    check("and it may get another name now", short(h.told.slice(1)), [{ done: "cut/Tower.md" }]);
    check("and is forgotten", h.pen.isDone(), true);
}
{
    const h = hand(), page = h.opened("cut/A.md", "one\ntwo\nthree");
    h.pen.type(page, "one\ntwo\nthree, here", 0);
    h.pen.rest(500);
    h.pen.type(page, "one\ntwo\nthree, here and on", 600);
    h.pen.hear({ kept: "cut/A.md", print: "#x", text: "one, phone\ntwo\nthree, here", tag: h.last().tag }, 700);
    check("somebody else's words come in, and mine stay", [page.text, h.said], ["one, phone\ntwo\nthree, here and on", ["text"]]);
    h.pen.rest(1200);
    check("and what goes next stands on both", short(h.told.slice(1)), [{ keep: "cut/A.md", text: "one, phone\ntwo\nthree, here and on", was: "#x" }]);
    h.pen.type(page, "one, phone 7\ntwo\nthree, here and on", 1300);
    h.pen.hear({ kept: "cut/A.md", print: "#y", text: "one, phone 8\ntwo\nthree, here and on", tag: h.last().tag }, 1400);
    check("the same line twice: mine stays", [page.text, h.said], ["one, phone 7\ntwo\nthree, here and on", ["text"]]);
    h.pen.rest(1800);
    check("and the helper hears from when both began, so it keeps the other one", h.last().was, "#x");
    h.pen.hear({ kept: "cut/A.md", print: "#z", twin: "cut/A.conflict.md", tag: h.last().tag }, 1900);
    check("that is another note", h.said, ["text", "twin cut/A.conflict.md"]);
}
{
    const h = hand(), page = h.opened("film/A.md", "one");
    h.pen.type(page, "one two", 0);
    h.pen.rest(500);
    h.pen.rest(2400);
    check("a drive may take two seconds", h.parked, []);
    h.pen.rest(2500);
    const first = { to: "film/A.md", text: "one two", was: "#one", old: "one", sent: "one two" };
    check("after that everything is written down", h.parked, [[first]]);
    h.pen.type(page, "one two three", 2600);
    h.pen.rest(2750);
    h.pen.rest(3500);
    check("and what comes after it, once a second", h.parked, [[first], [{ ...first, text: "one two three" }]]);
    h.pen.hear({ kept: "film/A.md", print: "#b", tag: h.last().tag }, 9000);
    const next = { ...first, text: "one two three", was: "#b", old: "one two", sent: "one two three" };
    check("it did arrive. What goes next stays written down as well", [h.parked[2], short(h.told.slice(1))], [[next], [{ keep: "film/A.md", text: "one two three", was: "#b" }]]);
    h.pen.hear({ kept: "film/A.md", print: "#c", tag: h.last().tag }, 9100);
    check("until nothing waits any more", [h.parked[3], h.pen.isBusy()], [[], false]);
}
{
    const h = hand(), page = h.opened("cut/A.md", "one");
    h.pen.type(page, "one two", 0);
    h.pen.rest(500);
    h.pen.hear({ wrong: "keep", why: "full", on: "cut/A.md", tag: h.last().tag }, 600);
    check("a full disk: written down at once", [page.wrong, h.said, h.parked], ["full", ["wrong"], [[{ to: "cut/A.md", text: "one two", was: "#one", old: "one" }]]]);
    h.pen.rest(5500);
    check("and not tried again at once", h.told.length, 1);
    h.pen.rest(5600);
    h.pen.hear({ kept: "cut/A.md", print: "#b", tag: h.last().tag }, 5700);
    check("but after a while, and then all is well", [h.told.length, page.wrong, h.said, h.parked.at(-1)], [2, "", ["wrong", "wrong"], []]);
}
{
    const h = hand(), page = h.opened("cut/A.md", "one");
    h.pen.type(page, "one two", 0);
    const tag = h.pen.order({ move: ["cut/A.md"], to: "film" }, 10);
    check("into another project: the last words first", short(h.told), [{ keep: "cut/A.md", text: "one two", was: "#one" }]);
    h.pen.hear({ kept: "cut/A.md", print: "#b", tag: h.last().tag }, 20);
    h.pen.type(page, "one two three", 30);
    h.pen.rest(5000);
    check("and what is typed on the way waits", short(h.told.slice(1)), [{ move: ["cut/A.md"], to: "film" }]);
    h.pen.hear({ changed: "cut", notes: [], gone: ["cut/A.md"] }, 5010);
    h.pen.hear({ moved: [["cut/A.md", "film/A.md"]], tag }, 5010);
    check("for where it lives now", [page.key, h.said, short(h.told.slice(2))], ["film", ["name cut/A.md"], [{ keep: "film/A.md", text: "one two three", was: "#b" }]]);
    h.pen.hear({ kept: "film/A.md", print: "#c", tag: h.last().tag }, 5020);
    const bin = h.pen.order({ bin: ["film/A.md"] }, 5030);
    h.pen.hear({ binned: ["film/A.md"], tag: bin }, 5040);
    check("thrown away", [h.said, h.pen.isDone()], [["name cut/A.md", "gone"], true]);
}
{
    const h = hand(), page = h.opened("cut/A.md", "one"), tag = h.pen.order({ move: ["cut/A.md"], to: "film" }, 0);
    h.pen.type(page, "one two", 10);
    h.pen.hear({ named: ["cut/A.md", "cut/B.md"] }, 20);
    h.pen.again(30);
    check("somebody gives it another name on the way, and the helper falls over: asked for once more, as it is called now", short(h.told.slice(1)), [{ move: ["cut/B.md"], to: "film" }]);
    h.pen.hear({ named: ["cut/B.md", "cut/C.md"] }, 40);
    h.pen.hear({ moved: [["cut/B.md", "film/C.md"]], tag }, 50);
    h.pen.rest(600);
    check("and it is found again, whatever it is called", [page.note, short(h.told.slice(2))], ["film/C.md", [{ keep: "film/C.md", text: "one two", was: "#one", old: "one" }]]);
}
{
    const h = hand(), page = h.opened("cut/A.md", "one"), other = h.pen.begin("cut");
    h.pen.type(page, "one two", 0);
    h.pen.type(other, "new", 0);
    h.pen.rest(500);
    h.pen.again(700);
    check("the helper fell over: the new one hears it once more, and what it can't know", short(h.told.slice(2)), [{ keep: "cut/A.md", text: "one two", was: "#one", old: "one" }, { make: "cut", text: "new", again: true }]);
    h.pen.finish(800);
    check("the window closes: it waits for both", h.pen.isDone(), false);
    h.told.slice(2).forEach(({ keep, make, tag }) => h.pen.hear(keep ? { kept: keep, print: "#b", tag } : { made: "cut/new.md", print: "#new", tag }, 900));
    check("and is done", [h.pen.isDone(), short(h.told.slice(4))], [true, [{ done: "cut/A.md" }, { done: "cut/new.md" }]]);
}
{
    const h = hand(), page = h.opened("cut/A.md", "one");
    h.pen.type(page, "one two", 0);
    h.pen.finish(10);
    h.pen.giveUp(5000);
    check("no answer until the end: it is written down, whatever the time is", h.parked, [[{ to: "cut/A.md", text: "one two", was: "#one", old: "one", sent: "one two" }]]);
}
{
    const h = hand(), page = h.opened("cut/A.md", "one");
    h.pen.hear({ changed: "cut", notes: [{ note: "cut/A.md", print: "#two" }], gone: [] }, 0);
    h.pen.hear({ named: ["cut/A.md", "cut/B.md"] }, 0);
    h.pen.hear({ text: "cut/A.md", words: "two", print: "#two", tag: h.last().tag }, 10);
    check("changed by somebody else while nobody types here, and called something else", [page.note, page.text, h.said], ["cut/B.md", "two", ["name cut/A.md", "text"]]);
    h.pen.hear({ changed: "cut", notes: [], gone: ["cut/B.md"] }, 20);
    h.pen.hear({ text: "cut/B.md", words: null, print: "", tag: h.last().tag }, 30);
    check("and thrown away by them", h.said[2], "gone");
}

// --- the pretend helper ------------------------------------------------------------------------
const print = text => `#${text}`;
class Helper {
    // `files` are { "cut/Friday.md": text }, and they are there before and after it.
    constructor(files, trash, say) {
        Object.assign(this, { files, trash, say, seen: new Map(files), lately: new Map(), renamed: new Map(), thrown: new Set(), orders: [], bins: new Map(), at: 0, ours: new Set() });
    }
    nowOf(note) {
        for (let n = 0; n < 20 && !this.files.has(note) && this.renamed.has(note); n++)
            note = this.renamed.get(note);
        return note;
    }
    free(note) {
        const stem = note.replace(/\.md$/, "");
        for (let n = 1; ; n++) {
            const one = n === 1 ? note : `${stem} ${n}.md`;
            if (!this.files.has(one))
                return one;
        }
    }
    write(note, text) {
        this.files.set(note, text);
        this.lately.set(print(text), text);
        this.isHere(note);
    }
    // Whatever happened to one of this name before.
    isHere(note) {
        this.thrown.delete(note);
        this.renamed.delete(note);
    }
    rename(from, to) {
        const now = this.free(to);
        this.files.set(now, this.files.get(from));
        this.files.delete(from);
        this.renamed.set(from, now);
        this.isHere(now);
        this.seen.set(now, this.files.get(now));
        this.seen.delete(from);
        return now;
    }
    // Tells about all notes, as tell() in worker.js. After that only what is different.
    show() {
        for (const key of ["cut", "film"])
            this.say({ notes: key, all: [...this.files].filter(([note]) => note.startsWith(`${key}/`)).map(([note, text]) => ({ note, print: print(text) })) });
    }
    look() {
        const changed = [...this.files].filter(([note, text]) => this.seen.get(note) !== text).map(([note]) => note), gone = [...this.seen.keys()].filter(note => !this.files.has(note));
        changed.forEach(note => this.isHere(note));
        for (const old of gone) {
            const now = changed.filter(note => !this.seen.has(note) && this.files.get(note) === this.seen.get(old));
            if (now.length === 1) {
                this.renamed.set(old, now[0]);
                this.say({ named: [old, now[0]] });
            }
        }
        this.seen = new Map(this.files);
        for (const key of ["cut", "film"]) {
            const mine = all => all.filter(note => note.startsWith(`${key}/`));
            if (mine(changed).length + mine(gone).length > 0)
                this.say({ changed: key, notes: mine(changed).map(note => ({ note, print: print(this.files.get(note)) })), gone: mine(gone) });
        }
    }
    keep(note, words, was) {
        const to = this.nowOf(note), now = this.files.get(to);
        if (now === undefined && this.thrown.has(to))
            return { kept: note, print: "" };
        let text = words, twin;
        if (now !== undefined && now !== words && print(now) !== was) {
            const one = both.together(this.lately.get(was), words, now);
            if (one === null)
                this.write(twin = this.free(to.replace(/\.md$/, ".conflict.md")), now);
            text = one ?? words;
        }
        this.write(to, text);
        return { kept: to, print: print(text), twin, ...text !== words && { text } };
    }
    same(words) {
        return words?.trim() ? [...this.files].find(([, text]) => text === words)?.[0] : undefined;
    }
    // Where a note is now, if whoever asks couldn't hear that it moved.
    track(note, ...words) {
        return this.files.has(this.nowOf(note)) ? note : words.map(text => this.same(text)).find(one => one) ?? note;
    }
    make(key, text) {
        const note = this.free(`${key}/${nameFor(text.trim().split("\n")[0])}.md`);
        this.write(note, text);
        this.ours.add(note);
        return { made: note, print: print(text) };
    }
    // Does one order, and gives its answer.
    work({ tag, ...order }) {
        const [what] = Object.keys(order), value = order[what];
        if (what === "read") {
            const text = this.files.get(this.nowOf(value));
            this.lately.set(print(text), text);
            return { text: value, words: text ?? null, print: text === undefined ? "" : print(text), tag };
        }
        if (what === "keep") {
            if (order.old !== undefined)
                this.lately.set(order.was, order.old);
            return { ...this.keep(order.old === undefined ? value : this.track(value, order.text, order.old), order.text, order.was), tag };
        }
        if (what === "make") {
            const same = order.again && this.same(order.text);
            return { ...same ? { made: same, print: print(order.text) } : this.make(value, order.text), tag };
        }
        if (what === "done") {
            const now = this.nowOf(value), first = nameFor(this.files.get(now)?.trim().split("\n")[0] ?? "");
            return this.ours.delete(now) && this.files.has(now) && first !== "" && `${now.split("/")[0]}/${first}.md` !== now ? { named: [now, this.rename(now, `${now.split("/")[0]}/${first}.md`)] } : null;
        }
        if (what === "name") {
            const now = this.nowOf(value);
            return this.files.has(now) ? { named: [now, this.rename(now, `${now.split("/")[0]}/${order.words}.md`)] } : null;
        }
        const leave = note => {
            const now = this.nowOf(note), text = this.files.get(now);
            if (this.files.delete(now))
                this.thrown.add(now);
            return text;
        };
        if (what === "move") {
            const moved = value.map(note => [note, leave(note)]).filter(([, text]) => text !== undefined).map(([note, text]) => {
                const to = this.free(`${order.to}/${note.split("/")[1]}`);
                this.write(to, text);
                return [note, to];
            });
            return { moved, tag };
        }
        if (what === "bin") {
            const all = value.filter(note => this.files.has(this.nowOf(note)));
            this.trash.push(...all.map(leave));
            return { binned: all, tag };
        }
        throw new Error(what);
    }
    // What a window wrote down itself, the time before.
    catchUp(list) {
        for (const { to, text, was, old, sent } of list) {
            const key = to.split("/")[0];
            if (to === key) {
                const one = this.same(text) ?? this.same(sent);
                if (one === undefined)
                    this.make(key, text);
                else
                    this.keep(one, text, print(this.files.get(one)));
                continue;
            }
            this.lately.set(was, old);
            const one = this.track(to, text, sent, old), now = this.files.get(this.nowOf(one));
            this.keep(one, text, now !== undefined && now === sent ? print(now) : was);
        }
    }
}

// --- stories ---------------------------------------------------------------------------------------
let seed = 1;
const dice = most => (seed = (seed * 48271) % 2147483647) % most;
const wordsIn = text => text.match(/\b[mp]\d+\b/g) ?? [];
let longest = 0;

// `kind`: is there somebody else, does the helper fall over, does the computer go off?
function story(number, { others = false, falls = false, off = false, slow = false }) {
    seed = number + 1;
    for (let n = 0; n < 5; n++)
        dice(2);
    const files = new Map([["cut/Friday.md", "Friday\n\nm1 m2\np1\n"], ["film/Shots.md", "m3\nm4\nm5"]]), trash = [], typed = new Map([["m1", 0], ["m2", 0], ["m3", 0], ["m4", 0], ["m5", 0], ["p1", 0]]);
    let now = 0, unsaved = [], helper = null, page = null, words = 5, theirs = 1, startsAt = 0, mine;
    const wrong = [], lost = new Set();     // taken out on purpose
    const say = line => mine.hear(line, now);
    const window = () => mine = pen({
        tell: order => helper?.orders.push(order), park: list => unsaved = list, merge: both.merge,
        say: (what, one) => {
            if (what === "gone" && one === page)
                page = null;
        }
    });
    const start = () => {
        helper = new Helper(files, trash, say);
        helper.show();
    };
    // A new window as well. What the last one wrote down goes to its notes.
    const begin = () => {
        window();
        start();
        helper.catchUp(unsaved);
        unsaved = [];
        helper.look();
    };
    begin();
    const has = word => [...files.values(), ...trash].some(text => wordsIn(text).includes(word));
    // One step of the helper. It takes its time, and it may fall over before or after it did something.
    const helps = () => {
        if (!helper) {
            if (now < startsAt)
                return;
            start();
            mine.again(now);
        }
        if (helper.orders.length === 0)
            return others && dice(6) === 0 && helper.look();
        if (now < helper.at)
            return;
        if (falls && dice(25) === 0) {
            if (dice(2))
                helper.work(helper.orders[0]);
            helper = null;
            startsAt = now + 100 + dice(300);
            return;
        }
        const answer = helper.work(helper.orders.shift());
        helper.look();
        if (answer)
            say(answer);
        helper && (helper.at = now + (slow && dice(12) === 0 ? 1000 + dice(9000) : dice(80)));
    };
    const writes = () => {
        const text = page.text, lines = text.split("\n"), at = dice(lines.length), what = dice(20);
        const word = () => {
            typed.set(`m${++words}`, now);
            return `m${words}`;
        };
        if (what < 12) {
            // Mostly at the end of a line that somebody is writing.
            const where = what < 9 ? lines.length - 1 : at;
            lines[where] = lines[where] === "" ? word() : `${lines[where]} ${word()}`;
        } else if (what < 16) {
            lines.splice(at + 1, 0, word());
        } else if (what < 18 && text.trim() !== "") {
            const out = wordsIn(text)[0];
            if (out === undefined)
                return;
            lost.add(out);
            lines.splice(0, lines.length, ...text.replace(new RegExp(` ?\\b${out}\\b`), "").split("\n"));
        } else {
            lines.push(word());
        }
        mine.type(page, lines.join("\n"), now);
    };
    const does = () => {
        const all = [...files.keys()], one = all[dice(all.length)], what = dice(40);
        if (!page || what === 0) {
            if (page)
                mine.leave(page, now);
            if (dice(4) === 0 || one === undefined) {
                page = mine.begin(["cut", "film"][dice(2)]);
            } else {
                page = mine.open(one);
            }
        } else if (page.text === null) {
            return;
        } else if (what === 1 && page.note !== "") {
            mine.order({ move: [page.note], to: page.key === "cut" ? "film" : "cut" }, now);
        } else if (what === 2 && page.note !== "" && dice(3) === 0) {
            mine.order({ bin: [page.note] }, now);
            page = null;
        } else if (what === 3 && page.note !== "") {
            helper?.orders.push({ name: page.note, words: `Name ${dice(5)}` });
        } else {
            writes();
        }
    };
    const otherDoes = () => {
        const all = [...files.keys()], one = all[dice(all.length)];
        if (one === undefined)
            return;
        const lines = files.get(one).split("\n"), at = dice(lines.length), what = dice(12), word = () => {
            typed.set(`p${++theirs}`, 0);
            return `p${theirs}`;
        };
        if (what < 5)
            lines.splice(at, 0, word());
        else if (what < 8)
            lines[at] += ` ${word()}`;
        else if (what < 10)
            wordsIn(lines.splice(at, 1)[0]).forEach(gone => lost.add(gone));
        else if (what === 10) {
            const to = `${one.split("/")[0]}/By phone ${dice(100)}.md`;
            if (files.has(to))
                return;
            files.set(to, files.get(one));
            return files.delete(one);
        } else if (dice(3) === 0) {
            wordsIn(files.get(one)).forEach(gone => lost.add(gone));
            return files.delete(one);
        }
        files.set(one, lines.join("\n"));
    };
    // The computer goes off, and Notes starts again later. Only the last few seconds may be missing.
    const goesOff = () => {
        const there = new Set([...files.values(), ...trash, ...unsaved.map(one => one.text)].flatMap(wordsIn));
        for (const [word, since] of typed)
            if (!there.has(word) && !lost.has(word)) {
                longest = Math.max(longest, now - since);
                lost.add(word);
            }
        page = null;
        begin();
    };

    const end = 40000 + dice(40000);
    for (let pause = 0; now < end; now += 20) {
        if (now >= pause) {
            does();
            pause = now + [60, 120, 250, 700, 2500][dice(5)] * (1 + dice(2));
        }
        if (others && dice(90) === 0)
            otherDoes();
        helps();
        if (now % 240 === 0 && mine.isBusy())
            mine.rest(now);
        if (off && dice(1200) === 0)
            goesOff();
    }
    // The window closes. If the helper isn't quick enough, the rest is for the next time.
    mine.finish(now);
    const until = now + 5000;
    for (; now < until && !mine.isDone(); now += 20) {
        helps();
        if (now % 240 === 0)
            mine.rest(now);
    }
    const isDone = mine.isDone();
    if (!isDone)
        mine.giveUp(now);
    if (isDone && unsaved.length > 0)
        wrong.push(`something is still written down: ${JSON.stringify(unsaved)}`);
    // It still does what it has heard, even if nobody listens any more.
    if (helper) {
        helper.say = () => {};
        helper.orders.forEach(order => helper.work(order));
    }
    begin();
    const missing = [...typed.keys()].filter(word => !lost.has(word) && !has(word));
    if (missing.length > 0)
        wrong.push(`lost: ${missing.join(" ")}`);
    if (!others) {
        const twins = [...files.keys()].filter(note => /conflict/.test(note)), seen = new Map();
        if (twins.length > 0)
            wrong.push(`two versions, and nobody else was there: ${twins.join(", ")}`);
        [...files.values()].flatMap(wordsIn).forEach(word => seen.set(word, (seen.get(word) ?? 0) + 1));
        const doubled = [...seen].filter(([, many]) => many > 1).map(([word]) => word);
        if (doubled.length > 0)
            wrong.push(`twice: ${doubled.join(" ")}`);
    }
    return wrong;
}

const from = +(process.argv[2] ?? 1), many = +(process.argv[3] ?? 400);
const kinds = {
    "somebody types": {}, "and the helper is slow": { slow: true }, "and it falls over": { falls: true, slow: true }, "and the computer goes off": { off: true, slow: true },
    "somebody else writes, too": { others: true }, "all of that at once": { others: true, falls: true, off: true, slow: true }
};
for (const [what, kind] of Object.entries(kinds)) {
    const bad = [];
    for (let n = from; n < from + many; n++) {
        const wrong = story(n, kind);
        if (wrong.length > 0)
            bad.push(`story ${n}: ${wrong.join("; ").slice(0, 300)}`);
    }
    check(`${many} stories: ${what}`, bad.slice(0, 3).concat(bad.length > 3 ? [`${bad.length} in all`] : []), []);
}
check(`if the computer goes off, at most the last six seconds are missing (${(longest / 1000).toFixed(1)})`, longest < 6000, true);

console.log(`  ${done - failed} of ${done} checks on what is being typed passed`);
process.exit(failed ? 1 : 0);
