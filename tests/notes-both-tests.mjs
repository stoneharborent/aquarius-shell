// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/notes/both.js, actually run: does a word get lost between two places?
// =============================================================================
// Two computers take turns with one drive, and somebody else writes on it directly. All
// of them write, change, rename and throw away. At the end every word that nobody took
// out on purpose has to be there. Run it with:
//   node tests/notes-both-tests.mjs            a new number each time makes other stories:
//   node tests/notes-both-tests.mjs 7 5000     story 7, and 5000 more
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const b = vm.createContext({});
vm.runInContext(readFileSync(join(root, "apps/notes/both.js"), "utf8").replace(/^\.pragma library$/m, ""), b, { filename: "both.js" });

let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}
let seed = +(process.argv[2] ?? 1);
const dice = most => (seed = (seed * 48271) % 2147483647) % most;

// --- one text from two --------------------------------------------------------------------
const before = "# Friday\n\n- [ ] Permit\n- [ ] Lens\n\nWho drives?\n";
const here = before.replace("[ ] Permit", "[x] Permit"), phone = before.replace("Who drives?", "Sam drives.");
check("one line here, another one there", b.merge(before, here, phone), here.replace("Who drives?", "Sam drives."));
check("the other way round it is the same", b.merge(before, phone, here), b.merge(before, here, phone));
check("something new at the end of both", b.merge("a\n", "a\nhere\n", "a\nphone\n"), "a\nphone\nhere\n");
check("only one of them changed", [b.merge(before, before, phone), b.merge(before, here, before), b.merge(before, here, here)], [phone, here, here]);
check("the same line twice: nobody but you can say", b.merge(before, before.replace("Lens", "40 mm lens"), before.replace("Lens", "Lens, Friday")), null);
check("a line gone here and changed there", b.merge(before, before.replace("- [ ] Lens\n", ""), before.replace("Lens", "40 mm")), null);
check("everything new in both", b.merge("a\nb", "c", "d"), null);
let kept = 0;
for (let turn = 0; turn < 500; turn++) {
    // Rows that are far enough from each other, some changed here, some there, some gone.
    const rows = Array.from({ length: 24 }, (_, at) => `row ${at}`), mine = [...rows], theirs = [...rows], wanted = [...rows];
    for (let at = 0; at < rows.length; at += 2) {
        const who = [mine, theirs][dice(2)], what = [undefined, `new ${turn} ${at}`, `${rows[at]}\nand ${turn}`, rows[at]][dice(4)];
        who[at] = wanted[at] = what;
    }
    const text = list => list.filter(row => row !== undefined).join("\n");
    kept += b.merge(text(rows), text(mine), text(theirs)) === text(wanted);
}
check("500 times both have worked on it", kept, 500);
check("nobody knows how it was before, but one of them has all of the other", [b.together(undefined, "a\nb\n", "a\nb\nc\n"), b.together(undefined, "a\nnew\nb\n", "a\nb")], ["a\nb\nc\n", "a\nnew\nb\n"]);
check("and if not, both stay", [b.together(undefined, "a\nb", "a\nc"), b.together(before, before.replace("Lens", "x"), before.replace("Lens", "y"))], [null, null]);
check("a note that was emptied doesn't win", b.together("a\n", "", "a\nb\n"), "a\nb\n");

// --- a note, and the field that somebody types it in ------------------------------------------------
check("what a field shows", b.shown("a\u00a0b\r\nc\rd\u2028e"), "a b\nc\nd\ne");
check("a word is typed, and the rest stays as it was", b.typed("Tower\u00a0Bridge\r\nat\u00a0night\r\n", "Tower Bridge\nlate at night\n"), "Tower\u00a0Bridge\r\nlate at\u00a0night\r\n");
check("three to-dos get their tick at once, and what is between them stays as it was", b.typed("- [ ] a\u00a01\r\nTower\u00a0Bridge\r\n- [ ] b\r\n- [ ] c", "- [x] a 1\nTower Bridge\n- [x] b\n- [x] c"),
    "- [x] a\u00a01\r\nTower\u00a0Bridge\r\n- [x] b\r\n- [x] c");
check("two lines become one", b.typed("a\r\nb\u00a0c", "ab c"), "ab\u00a0c");
check("only looking changes nothing", b.typed("\ufeffa\u00a0\u2029\r", b.shown("\ufeffa\u00a0\u2029\r")), "\ufeffa\u00a0\u2029\r");
const signs = ["a", "b", " ", "\u00a0", "\n", "\r\n", "\r", "\u2028", "\u{1f600}", "\u{1f601}", "e\u0301", "\t"], some = most => Array.from({ length: dice(most) }, () => signs[dice(signs.length)]).join("");
const doneTo = (text, all) => all.reduce((now, { at, cut, put }) => now.slice(0, at) + put + now.slice(at + cut), text);
const isHalf = text => /^[\udc00-\udfff]|[\ud800-\udbff]$/.test(text);
let good = 0, shows = 0, lines = 0, whole = 0, stays = 0;
for (let turn = 0; turn < 3000; turn++) {
    // Something is typed in the middle of it. What comes before and after that stays letter for letter.
    const first = `${some(9)}x`, last = `y${some(9)}`, now = b.shown(`${first}${some(4)}${last}`), words = b.typed(`${first}${some(4)}${last}`, now);
    good += b.shown(words) === now && words.startsWith(first) && words.endsWith(last);
    // Anywhere in it, also between two signs that end a line.
    const old = some(20), field = b.shown(old), place = dice(field.length + 1), other = field.slice(0, place) + b.shown(some(4)) + field.slice(place + dice(3));
    shows += b.shown(b.typed(old, other)) === other;
    // Several lines at once, as with Tab or a tick. The others stay letter for letter, and also how each line ends.
    const each = some(30).match(/[^\r\n\u2028]*(?:\r\n|[\r\n\u2028])|[^\r\n\u2028]+$/g) || [], next = each.map(line => ["", "", "\t", "- [x] "][dice(4)] + line);
    lines += b.typed(each.join(""), b.shown(next.join(""))) === next.join("");
    // And somebody else's words arrive in the field.
    const from = b.shown(some(30)), to = b.shown(some(30)), all = b.steps(from, to);
    whole += doneTo(from, all) === to && all.every(({ at, cut, put }) => ![put, from.slice(at, at + cut), from.slice(at + cut)].some(isHalf));
    // The cursor is in a line that both have, and something new comes above and below it.
    const above = b.shown(some(9)), below = b.shown(some(9)), new1 = b.shown(some(9)), new2 = b.shown(some(9)), line = `the line with the cursor ${turn}`;
    let cursor = above.length + 1 + dice(line.length + 1);
    const wanted = cursor - above.length + new1.length;
    for (const { at, cut, put } of b.steps(`${above}\n${line}\n${below}`, `${new1}\n${line}\n${new2}`))
        cursor = cursor >= at + cut ? cursor - cut + put.length : Math.min(cursor, at);
    stays += cursor === wanted;
}
check("3,000 times the signs that nobody touched are the same", good, 3000);
check("3,000 times the note says what the field shows", shows, 3000);
check("and 3,000 times several lines change at once, and the others stay letter for letter", lines, 3000);
check("3,000 times the field gets all of the new words, and no sign in two halves", whole, 3000);
check("3,000 times the cursor stays where somebody is typing", stays, 3000);

// --- two folders ----------------------------------------------------------------------------------
const ways = (had, mine, theirs, gone = []) => b.between(had, mine, theirs, gone).map(one => `${one.way} ${one.name}`).join(", ");
check("nothing has changed", ways({ a: 1 }, { a: 1 }, { a: 1 }), "same a");
check("changed here, changed there, changed in both", ways({ a: 1, b: 1, c: 1 }, { a: 2, b: 1, c: 2 }, { a: 1, b: 2, c: 3 }), "give a, take b, both c");
check("the same change in both", ways({ a: 1 }, { a: 2 }, { a: 2 }), "same a");
check("new here and new there", ways({ z: 1 }, { a: 1, z: 1 }, { b: 1, z: 1 }), "give a, take b, same z");
check("new in both, with the same name", ways({}, { a: 1 }, { a: 2 }), "both a");
check("thrown away here, and there", ways({ a: 1, b: 1, c: 1 }, { b: 1, c: 1 }, { a: 1, c: 1 }, ["a"]), "bin a, drop b, same c");
check("missing here, but nobody threw it away", ways({ a: 1, b: 1 }, { b: 1 }, { a: 1, b: 1 }), "take a, same b");
check("thrown away in one place and changed in the other", ways({ a: 1, b: 1, c: 1 }, { b: 2, c: 1 }, { a: 2, c: 1 }, ["a"]), "take a, give b, same c");
check("another capital: the old name makes room first", ways({ "tower.md": 1 }, { "Tower.md": 1 }, { "tower.md": 1 }, ["tower.md"]), "bin tower.md, give Tower.md");
check("the drive was emptied, or it is a new one", ways({ a: 1, b: 1 }, { a: 1, b: 2 }, {}), "give a, give b");
check("gone in both", ways({ a: 1 }, {}, {}, ["a"]), "forget a");

const names = (had, a, other) => JSON.stringify(b.renamed(had, a, other));
check("only another name", names({ a: 1, b: 2 }, { c: 1, b: 2 }, { a: 1, b: 2 }), '[["a","c"]]');
check("not if it was changed as well, on either side", [names({ a: 1 }, { c: 2 }, { a: 1 }), names({ a: 1 }, { c: 1 }, { a: 2 })], ["[]", "[]"]);
check("not if nobody can say which one it is", [names({ a: 1 }, { c: 1, d: 1 }, { a: 1 }), names({ a: 1, b: 1 }, { c: 1 }, { a: 1, b: 1 })], ["[]", "[]"]);
check("not if the other side has that name for another one", names({ a: 1 }, { c: 1 }, { a: 1, c: 3 }), "[]");

// --- a drive that goes to and fro ---------------------------------------------------------------------
// What worker.js does with files, done with a few words in memory.
class Desk {
    constructor() {
        Object.assign(this, { notes: new Map(), had: {}, gone: [], old: new Map() });
    }
    write(name, text) {
        if (this.notes.has(name) && this.had[name] === this.notes.get(name))
            this.old.set(name, this.notes.get(name));
        this.notes.set(name, text);
        this.gone = this.gone.filter(one => one !== name);
    }
    remove(name) {
        this.notes.delete(name);
        if (this.had[name] !== undefined)
            this.gone.push(name);
    }
    meet(drive) {
        // Another name on one side is another name on the other.
        const names = (from, to) => {
            [this.notes, drive].forEach(side => {
                if (!side.has(from))
                    return;
                side.set(to, side.get(from));
                side.delete(from);
            });
            this.had[to] = this.had[from];
            delete this.had[from];
            this.gone = this.gone.filter(one => one !== from);
            renamed++;
        };
        b.renamed(this.had, Object.fromEntries(drive), Object.fromEntries(this.notes)).forEach(([from, to]) => names(from, to));
        b.renamed(this.had, Object.fromEntries(this.notes), Object.fromEntries(drive)).filter(([from]) => this.gone.includes(from)).forEach(([from, to]) => names(from, to));
        const steps = b.between(this.had, Object.fromEntries(this.notes), Object.fromEntries(drive), this.gone);
        for (const { name, way } of steps) {
            if (way === "bin")
                drive.delete(name);
            else if (way === "drop")
                this.notes.delete(name);
            else if (way === "give")
                drive.set(name, this.notes.get(name));
            else if (way === "take")
                this.notes.set(name, drive.get(name));
            else if (way === "both") {
                const one = b.together(this.old.get(name), this.notes.get(name), drive.get(name));
                if (one === null) {
                    let twin = `${name} conflict`;
                    while (this.notes.has(twin) || drive.has(twin))
                        twin += "'";
                    [this.notes, drive].forEach(side => side.set(twin, drive.get(name)));
                    this.had[twin] = drive.get(name);
                }
                [this.notes, drive].forEach(side => side.set(name, one ?? this.notes.get(name)));
            }
            if (this.notes.has(name))
                this.had[name] = this.notes.get(name);
            else
                delete this.had[name];
            this.old.delete(name);
        }
        this.gone = [];
        return steps.filter(step => step.way !== "same").length;
    }
}
let stories = 0, twins = 0, renamed = 0, wrong = "";
for (const all = +(process.argv[3] ?? 600); stories < all && wrong === ""; stories++) {
    const started = seed, drive = new Map(), desks = [new Desk(), new Desk()], taken = new Set(), given = new Set();
    let words = 0;
    const word = () => {
        given.add(`w${++words}`);
        return `w${words}`;
    };
    // Somebody looks at a note and does something with it. `side` is a computer or the drive.
    const work = side => {
        const notes = side.notes ?? side, write = (name, text) => side.write ? side.write(name, text) : side.set(name, text), names = [...notes.keys()];
        const what = names.length === 0 ? 0 : dice(9);
        if (what < 2) {
            const name = `n${dice(12)}`;
            return notes.has(name) ? undefined : write(name, Array.from({ length: dice(5) }, word).join("\n"));
        }
        const name = names[dice(names.length)], lines = notes.get(name).split("\n"), at = dice(lines.length);
        if (what === 2 || what === 3) {
            lines.forEach(line => what === 2 && taken.add(line));
            side.remove ? side.remove(name) : side.delete(name);
            if (what === 3 && !notes.has(`${name}+`))
                write(`${name}+`, lines.join("\n"));
            else
                lines.forEach(line => taken.add(line));
        } else {
            if (what < 6)
                lines.splice(at, 0, word());
            else
                lines.splice(at, 1, ...what === 6 ? [] : [word()]).forEach(line => taken.add(line));
            write(name, lines.join("\n"));
        }
    };
    let at = null;                      // where the drive is now
    for (let step = 0; step < 50; step++) {
        const who = dice(6);
        if (who === 0)
            at = [null, ...desks][dice(3)];
        else
            work(who < 5 ? desks[who % 2] : drive);
        if (at && dice(3) > 0) {
            at.meet(drive);
            if (JSON.stringify([...at.notes].sort()) !== JSON.stringify([...drive].sort()))
                wrong ||= `story ${started}: both sides differ after they met`;
            if (at.meet(drive) !== 0)
                wrong ||= `story ${started}: there is something to do a second time`;
        }
    }
    // In the end everybody has met everybody.
    for (const desk of [...desks, ...desks])
        desk.meet(drive);
    const left = new Set([...drive.values()].flatMap(text => text.split("\n"))), lost = [...given].filter(one => !left.has(one) && !taken.has(one));
    if (lost.length > 0)
        wrong ||= `story ${started}: lost ${lost.join(" ")}`;
    if (desks.some(desk => JSON.stringify([...desk.notes].sort()) !== JSON.stringify([...drive].sort())))
        wrong ||= `story ${started}: not everybody has the same in the end`;
    twins += [...drive.keys()].filter(name => name.includes("conflict")).length;
}
check(`${stories} stories, and no word is lost`, wrong, "");
if (process.env.LOUD)
    console.log(`  ${twins} notes had to stay twice, ${renamed} only got another name`);

console.log(`  ${done - failed} of ${done} checks on a note in two places passed`);
process.exit(failed ? 1 : 0);
