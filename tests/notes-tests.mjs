// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/notes/note.js, actually run: is every word still there?
// =============================================================================
// A note that somebody wrote in Writer, in Obsidian or on the phone goes through here,
// and has to come out the same, except for the one line that was meant. Run it with:
//   node tests/notes-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const load = file => {
    const context = vm.createContext({});
    vm.runInContext(readFileSync(join(root, file), "utf8").replace(/^\.pragma library$/m, ""), context, { filename: file });
    return context;
};
const n = load("apps/notes/note.js"), places = load("miracle/places.js");
const kindOf = path => places.kindOfEnding(places.ending(path));

let failed = 0, done = 0;
function check(what, found, wanted) {
    done++;
    if (JSON.stringify(found) !== JSON.stringify(wanted)) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
    }
}
const kinds = text => n.pieces(text, kindOf).map(piece => piece.kind).join(" ");
const about = (text, name = "Note.md") => {
    const found = n.about(text, name, kindOf);
    return [found.title, found.first];
};

// --- a note in pieces --------------------------------------------------------------------
const tower = `# The tower at night

One lamp in the top window, and the moon does the rest. If the fog
comes in, we shoot the wide first.

![](Media/The%20tower.jpg)

- [x] Smoke machine, ask Sam
- [ ] Night permit, Marin
  - [ ] Call before Friday

![Said in the car](Media/Radio.m4a)
![](../Footage/A001_C003.mov)
https://lightjournal.com/one-lamp
[One lamp, one tower](https://lightjournal.com/one-lamp)

Jonah comes up the stairs with the second lamp.
`;
check("what is in a note", kinds(tower), "heading space words space image space todo todo todo space audio video page page space words");
check("all of it is still there", n.pieces(tower, kindOf).map(piece => piece.raw).join(""), tower);
check("a paragraph is one piece", n.pieces(tower, kindOf)[2].words, "One lamp in the top window, and the moon does the rest. If the fog\ncomes in, we shoot the wide first.");
check("where a picture is", n.pieces(tower, kindOf)[4].path, "Media/The tower.jpg");
check("what a sound is called", n.pieces(tower, kindOf).filter(piece => piece.kind === "audio").map(piece => piece.words), ["Said in the car"]);
check("where a website is", n.pieces(tower, kindOf).filter(piece => piece.kind === "page").map(piece => [piece.url, piece.words]), [["https://lightjournal.com/one-lamp", ""], ["https://lightjournal.com/one-lamp", "One lamp, one tower"]]);
check("in Obsidian's way", kinds("![[Tower.jpg]]\n![[Radio.m4a|300]]\n[[Old Sennet]]\n"), "image audio words");
check("in a sentence it is a word like others", kinds("See ![](a.jpg) and https://frame.io\n"), "words");
check("signs in code are no to-do", kinds("```\n- [ ] not one\n# not a title\n```\n- [ ] one\n"), "code todo");
check("code that nobody ended isn't any, so nothing jumps while somebody types", kinds("~~~\n- [ ] one\n```\n![](a.jpg)\n"), "words todo words image");
check("only up to where it ends", kinds("```\n- [ ] no\n```\n```\n- [ ] one\n"), "code words todo");
check("a title that is just being typed", [kinds("# \nwords"), about("# \n\n## The tower\n")], ["heading words", ["The tower", ""]]);
check("words between two lines across are still there", kinds("---\nThe tower\n---\n"), "words");
check("and a list above the note isn't shown", ["title: x", "Release date: 2026", "tags:\n- a\n- b", "# mine\nsynopsis: |\n  Fifty\n\n  three", "title: x\nThe tower", ""].map(top => kinds(`---\n${top}\n---\n`)), ["top", "top", "top", "top", "words", "words space words"]);
check("a line that has its code in it begins none", kinds("```ffmpeg -i``` makes one\n- [ ] one\n```\n- [ ] no\n```\n"), "words todo code");
check("a longer fence has shorter ones in it", kinds("````\n```\n- [ ] no\n```\n````\nwords"), "code words");
check("a tag is no title", kinds("#lighthouse\n"), "words");
check("a line across is none either", kinds("one\n\n---\n\ntwo\n"), "words space words space words");
check("to-dos in every way they are written", kinds("* [ ] a\n+ [X] b\n1. [ ] c\n> - [x] d\n>   - [ ] e\n- [ ]\n"), "todo todo todo todo todo todo");
check("a list is no to-do", kinds("- a\n- [a](b)\n- [link]\n"), "words");
check("nothing at all", [kinds(""), n.about("", "Note.md", kindOf).first], ["", ""]);

// Whatever comes, in whatever order, and also with the line ends of Windows.
const bits = ["# Title", "## ", "#no", "- [ ] do", "- [x] done", "  - [ ]", "```", "~~~~", "---", "title: x", "", "", "   ", "words **bold** [a](b.md)", "![](a.jpg)", "![[b c.png]]", "https://a.b/c_(d).", "> quote", "| a | b |", "1. one", "\t- tab", "![](a", "[[", "<https://x.y>", "é 日本 🎬", "\\- [ ] no", "%%", "    code"];
let seed = 7;
const dice = most => (seed = (seed * 1103515245 + 12345) % 2147483648) % most;
let same = 0;
for (let turn = 0; turn < 3000; turn++) {
    const text = Array.from({ length: dice(14) }, () => bits[dice(bits.length)] + ["\n", "\n", "\r\n"][dice(3)]).join("") + (dice(2) ? bits[dice(bits.length)] : "");
    const all = n.pieces(text, kindOf), first = all.findIndex(piece => piece.kind === "todo" && !piece.done);
    const ways = all.every(piece => piece.words === undefined || piece.head === undefined || piece.head + piece.words + piece.tail === piece.raw);
    const at = all.filter(piece => piece.kind === "todo").indexOf(all[first]), ticked = n.tick(text, at, true);
    const only = first < 0 ? ticked === text : ticked.length === text.length && [...text].filter((letter, where) => letter !== [...ticked][where]).length === 1;
    if (all.map(piece => piece.raw).join("") === text && ways && only && n.tick(ticked, at, false) === text && n.relink(text, path => path) === text)
        same++;
    else
        console.log("    this one:", JSON.stringify(text));
}
check("3000 notes that nobody would write", same, 3000);

// --- one line, and no other -------------------------------------------------------------------
check("ticking one off", n.tick(tower, 1, true), tower.replace("- [ ] Night", "- [x] Night"));
check("and back", n.tick(n.tick(tower, 1, true), 1, false), tower);
check("one that isn't there", n.tick(tower, 9, true), tower);
check("the same with the line ends of Windows", n.tick("- [ ] a\r\n- [ ] b\r\n", 1, true), "- [ ] a\r\n- [x] b\r\n");
const writer = "---\ntitle: A Door of Letters\nstatus: drafting\nsynopsis: |\n  Fifty-three letters...\ntags: [one, two]\n---\n\n- [ ] Ask her\n";
check("what Writer keeps above a note stays", n.tick(writer, 0, true), writer.replace("[ ]", "[x]"));

// --- what a row in a list says ---------------------------------------------------------------------
check("a note with a title", about(tower), ["The tower at night", "One lamp in the top window, and the moon does the rest. If the fog"]);
check("and what is in it", (({ todo, images, audios, videos, pages }) => ({ todo, images, audios, videos, pages }))(n.about(tower, "x.md", kindOf)),
    { todo: [1, 3], images: ["Media/The tower.jpg"], audios: ["Media/Radio.m4a"], videos: ["../Footage/A001_C003.mov"], pages: ["https://lightjournal.com/one-lamp"] });
check("the title that Writer wrote above it", about(writer, "Ch_01.md"), ["A Door of Letters", "Ask her"]);
check("in Obsidian the name is the title", about("That she is afraid.\n", "What Mara never says.md"), ["What Mara never says", "That she is afraid."]);
check("a thought has none", about("Does Jonah know? Decide before Friday.\n", "Does Jonah know Decide before Friday.md"), ["", "Does Jonah know? Decide before Friday."]);
check("the second one that begins like that has none either", about("Slow piano\n", "Slow piano 2.md"), ["", "Slow piano"]);
check("a list begins with its first row", about("- [ ] **Smoke machine**, ask [Sam](mailto:sam@example.com)\n", "Smoke machine, ask Sam.md"), ["", "Smoke machine, ask Sam"]);
check("a website is known by its place", about("https://www.lightjournal.com/one-lamp?x=1\n", "lightjournal.com.md"), ["", "lightjournal.com"]);
check("a title further down is none", about("Slow piano, no drums.\n\n# Like rain\n", "Slow piano, no drums.md"), ["", "Slow piano, no drums."]);
check("when it was written, if it says so", ["created: 2026-12-28T18:31:00-08:00", "date: 2026-12-28", "created: '2026-12-28 18:31'", "created: soon"].map(line => n.about(`---\n${line}\n---\nx`, "x.md", kindOf).made),
    [Date.UTC(2026, 11, 29, 2, 31), new Date(2026, 11, 28).getTime(), new Date(2026, 11, 28, 18, 31).getTime(), 0]);
check("words without the signs", n.plain("## **Mara** says _no_, ~~yes~~ and `cut`\n> - [[Imogen|her]] lamp_two_three 2 * 3 * 4 \\*real\\*"), "Mara says no, yes and cut\nher lamp_two_three 2 * 3 * 4 *real*");

// --- the name of its file ------------------------------------------------------------------------------
check("a name that every drive can keep", ["What does Mara want?", "Scene 4: the tower", "6:31 PM", "INT/EXT", "...and then", "a|b\\c*\"<>", "#1 idea [new] ^x", "  ", "Tower.", "CON: a:b"].map(n.nameFor),
    ["What does Mara want", "Scene 4, the tower", "6.31 PM", "INT-EXT", "and then", "a-b-c", "1 idea new x", "Note", "Tower", "CON, a-b"]);
check("a long thought is called after its first sentence", n.nameFor("Start with the sound of the radio. Not with the picture, because nobody has seen it yet."), "Start with the sound of the radio");
check("or after as many words as fit", n.nameFor("If the fog comes in we shoot the wide first because it is gone in ten minutes"), "If the fog comes in we shoot the wide first because it is");
check("one long word", n.nameFor("a".repeat(300)).length, 60);
check("signs that need two places stay whole", n.nameFor("🎬".repeat(80)), "🎬".repeat(60));
check("letters that can be written in two ways are written in one", n.nameFor("Cafe\u0301"), "Caf\u00e9");
check("whose name it is", [["The tower", "The tower"], ["the TOWER 12", "The tower"], ["The tower at night", "The tower"], ["Tower 2 b", "Tower"], ["Note", ""]].map(([stem, words]) => n.isMade(stem, words)), [true, true, false, false, false]);
check("what counts as a note", ["a.md", "B.MD", "a.txt", ".md", ".hidden.md", "x/y.md", "x/.y.md", "Ch 1.conflict.md"].map(n.isNote), [true, true, false, false, false, true, false, true]);

// --- finding one -------------------------------------------------------------------------------------------
const seek = (wanted, title, words) => {
    const found = n.seek(wanted, title, words);
    return found && [found.line, found.marks.map(([from, to]) => found.line.slice(from, to)), found.inTitle];
};
check("capitals and accents don't matter", seek("cafe MARA", "Friday", "We meet at the Café.\nMara drives. The cafe\u0301 is closed, Mara."), ["Mara drives. The cafe\u0301 is closed, Mara.", ["Mara", "cafe\u0301", "Mara"], false]);
check("all of it has to be there, but not in one line", [seek("permit friday", "Lens", "Permit\nBring it on Friday"), seek("permit monday", "Lens", "Permit\nBring it on Friday")], [["Permit", ["Permit"], false], null]);
check("the title is enough", [seek("tower", "The tower at night", "One lamp"), seek("tower lamp", "The tower at night", "One lamp")], [["", [], true], ["One lamp", ["lamp"], false]]);
check("signs that need two places, and two that touch", seek("ab bc 🎬", "", "🎬🎬 abc"), ["🎬🎬 abc", ["🎬🎬", "abc"], false]);
const talk = "Nobody knows who put the lamp there. ".repeat(20), far = seek("radio", "", `${talk}Mara waits for the r\u00e1dio, and for Sam. ${talk}`);
check("a long line begins a little before it", [far[0].slice(0, 45), far[0].endsWith("\u2026"), far[0].length < 165, far[1]], ["\u2026put the lamp there. Mara waits for the r\u00e1dio", true, true, ["r\u00e1dio"]]);
check("or right with it", [seek("nobody", "", talk)[0].slice(0, 12), seek("a".repeat(300), "", "a".repeat(400))[0].length], ["Nobody knows", 301]);
check("nothing asked, nothing found", [seek("  ", "a", "b"), seek("ß", "", "Straße")], [null, ["Straße", ["ß"], false]]);

// --- files that lie beside it ----------------------------------------------------------------------------
const paths = text => n.linksIn(text).map(link => link.target);
check("paths in every way they are written", paths("![](a%20b.jpg) ![x](<c d.jpg> \"t\") [y](e(1).pdf 'u') ![[f g.png|80]] ![](Mara's.jpg) `![](no.jpg)` ![](h i.jpg)"), ["a b.jpg", "c d.jpg", "e(1).pdf", "f g.png", "Mara's.jpg", "h i.jpg"]);
check("where an address ends", paths("(https://en.wikipedia.org/wiki/Alien_(film)), https://frame.io. <https://a.b/c> **https://d.e**"), ["https://en.wikipedia.org/wiki/Alien_(film)", "https://frame.io", "https://a.b/c", "https://d.e"]);
// A picture of the screen on a Mac has a space in its name that isn't a normal one.
const odd = ["Screenshot at 6.31\u202fPM.png", "50% (1) #2?.jpg", "[a] 'b' \"c\".jpg", "日本 é.jpg", "Scene:4.jpg"];
check("every name comes back", odd.map(name => paths(n.show(name, "x]y"))[0]), odd);
check("and stays a picture on its own line", odd.map(name => n.pieces(n.show(name), kindOf)[0].kind), odd.map(() => "image"));
check("all links point somewhere else", n.relink(tower + "[[Mara]] ![[Media/x.png|9]] <https://a.b>", path => path.startsWith("Media/") ? path.replace("Media/", "Media/New one/") : undefined),
    tower.replace("Media/The%20tower.jpg", "Media/New%20one/The%20tower.jpg").replace("Media/Radio", "Media/New%20one/Radio") + "[[Mara]] ![[Media/New one/x.png|9]] <https://a.b>");
check("but not in code", n.relink("```\n![](a.jpg)\n```\n![](a.jpg)", () => "b.jpg"), "```\n![](a.jpg)\n```\n![](b.jpg)");

console.log(`  ${done - failed} of ${done} checks on what a note is passed`);
process.exit(failed ? 1 : 0);
