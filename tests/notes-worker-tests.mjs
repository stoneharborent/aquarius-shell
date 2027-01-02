// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/notes/worker.js, actually run: is every note where it belongs?
// =============================================================================
// Four places for notes: a project on a drive, one with a folder on this computer, one
// without a folder, and the loose ideas. The drive is unplugged and plugged in again, other
// apps write in the same files, and the helper is ended in the middle of its work.
//
//   node tests/notes-worker-tests.mjs         a number behind it makes another story
//
// It needs gjs, dbus and gvfs. LOUD=1 shows what they all say. Where a drive can be pretended
// (mount, in a room of its own), one is full, one can only be read, and one is taken out. As
// root MIRACLE_CARD=card.img takes a real one from a file for that. The drives of a Mac don't tell
// "Tower.md" and "tower.md" apart, and MIRACLE_DRIVES="ciopfs -o use_ino" makes ours like that. Then
// one of them hangs, too.
// =============================================================================
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { basename, join } from "node:path";

import { all, ask, at, away, base, binned, check, copies, copy, cut, desk, drive, end, film, finish, fresh, hear, heard, helper, home, isMac, keep, known, loose, make, notesIn, pause, plug, projects, put, read, saveProjects, start, tell, text, unplug } from "./pretend-notes.mjs";

put(join(cut, "Notes/From Obsidian.md"), "---\ntags: [a]\n---\n# Lens test\n\n![[Tower.jpg|300]]\n");
put(join(cut, "Notes/Attachments/Tower.jpg"), "a picture");
put(join(cut, "Notes/.obsidian/x.md"), "hidden");
start();
await fresh();

// --- making and changing one --------------------------------------------------------------------
check("what is there at first", [notesIn("film"), notesIn("cut"), notesIn("talk"), notesIn("")], [[], ["From Obsidian.md"], [], []]);
check("a picture is found by its name", known.get("cut/From Obsidian.md").images, [{ target: "Tower.jpg", path: join(cut, "Notes/Attachments/Tower.jpg") }]);
check("nobody has made a folder yet", [fs.existsSync(join(film, "Notes")), fs.existsSync(loose)], [false, false]);
const lens = await make("", "Buy a \"fast\" lens: 40 mm?"), mara = await make("talk", "What does Mara want?\n\nTo go home."), dawn = await make("cut", "# Dawn: the plan\n\n- [ ] Up at 5:30\n");
check("a file is called like its first words", [lens, mara, dawn], ["/Buy a fast lens, 40 mm.md", "talk/What does Mara want.md", "cut/Dawn, the plan.md"]);
check("and lies in its project's folder", [text(join(loose, "Buy a fast lens, 40 mm.md")), text(join(loose, "Talk, ideas/What does Mara want.md")), text(join(cut, "Notes/Dawn, the plan.md"))],
    ["Buy a \"fast\" lens: 40 mm?", "What does Mara want?\n\nTo go home.", "# Dawn: the plan\n\n- [ ] Up at 5:30\n"]);
check("loose ideas are only the loose ones", notesIn(""), ["Buy a fast lens, 40 mm.md"]);
check("the same words once more", await make("", "Buy a \"fast\" lens: 40 mm?"), "/Buy a fast lens, 40 mm 2.md");
check("a note without words is called like the moment", /^cut\/\d{4}-\d\d-\d\d \d\d\.\d\d\.md$/.test(await make("cut", "![](Attachments/Tower.jpg)\n")), true);
const one = await read(dawn), plan = join(cut, "Notes/Dawn, the plan.md"), long = "2026-12-01T10:00:00Z";
fs.utimesSync(plan, new Date(long), new Date(long));
await keep(dawn, one.words, one.print);
check("nothing is written if nothing is different", fs.statSync(plan).mtime.toISOString(), new Date(long).toISOString());
let kept = await keep(dawn, one.words.replace("[ ]", "[x]"), one.print);
check("a to-do is done", [text(plan), kept.text, (await read(dawn)).print === kept.print], ["# Dawn: the plan\n\n- [x] Up at 5:30\n", undefined, true]);

// --- other apps write as well -----------------------------------------------------------------------
put(plan, "# Dawn: the plan\n\n- [x] Up at 5:30\n- [ ] Coffee\n");
await hear(each => each.changed === "cut" && each.notes[0]?.todo[1] === 2, "that Writer changed it");
kept = await keep(dawn, "# Dawn: the plan, again\n\n- [x] Up at 5:30\n", kept.print);
check("two apps, two lines: one note", [kept.text, text(plan), kept.twin], ["# Dawn: the plan, again\n\n- [x] Up at 5:30\n- [ ] Coffee\n", kept.text, undefined]);
put(plan, kept.text.replace("Coffee", "Tea"));
kept = await keep(dawn, kept.text.replace("Coffee", "Water"), kept.print);
check("two apps, one line: both stay", [text(plan).includes("Water"), kept.twin, text(join(cut, "Notes/Dawn, the plan.conflict.md")).includes("Tea")], [true, "cut/Dawn, the plan.conflict.md", true]);
// They write while the helper does. A long note takes it a while, and it is held there until they are done.
const novel = join(cut, "Notes/Novel.md"), rest = "\nand on".repeat(100000), begins = content => content?.slice(0, 40);
const isWriting = () => fs.readdirSync(join(cut, "Notes")).some(name => name.startsWith(".miracle-"));
for (const [does, theirs] of Object.entries({ "writes": `one\n\ntwo by phone${rest}`, "takes it away": null })) {
    for (let isHeld = false; !isHeld;) {
        put(novel, `one\n\ntwo${rest}`);
        const { print } = await read("cut/Novel.md");
        let isOver = false;
        const mine = keep("cut/Novel.md", `one, typed\n\ntwo${rest}`, print).finally(() => isOver = true);
        while (!isOver && !isWriting())
            await new Promise(setImmediate);
        helper.kill("SIGSTOP");
        if (isHeld = isWriting())
            theirs ? fs.renameSync(put(join(cut, "Notes/.theirs"), theirs), novel) : fs.rmSync(novel);
        helper.kill("SIGCONT");
        kept = await mine;
    }
    check(`somebody else ${does} in the same moment, and no word goes`, [begins(kept.text), begins(text(novel))], theirs ? Array(2).fill(begins(`one, typed\n\ntwo by phone${rest}`)) : [undefined, begins(`one, typed\n\ntwo${rest}`)]);
}
fs.rmSync(novel);
fs.renameSync(plan, join(cut, "Notes/Friday.md"));
check("another app gives it another name", (await hear(each => each.named, "the new name")).named, [dawn, "cut/Friday.md"]);
kept = await keep(dawn, "# Friday\n", kept.print);
check("and what was typed goes there", [kept.kept, text(join(cut, "Notes/Friday.md")), text(plan)], ["cut/Friday.md", "# Friday\n", null]);
fs.rmSync(join(cut, "Notes/Friday.md"));
kept = await keep("cut/Friday.md", "# Friday\nstill here\n", kept.print);
check("one that was removed while somebody types comes back", text(join(cut, "Notes/Friday.md")), "# Friday\nstill here\n");
const odd = join(cut, "Notes/Odd.md");
put(odd, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("# Odd\r\n\r\none\r\n")]));
let strange = await read("cut/Odd.md");
await keep("cut/Odd.md", strange.words.replace("one", "two"), strange.print);
check("everything else in it stays, byte for byte", [strange.words, fs.readFileSync(odd).toString("latin1")], ["# Odd\r\n\r\none\r\n", "\u00ef\u00bb\u00bf# Odd\r\n\r\ntwo\r\n"]);
put(odd, Buffer.from([0x43, 0x61, 0x66, 0xe9]));
strange = await read("cut/Odd.md");
await keep("cut/Odd.md", `${strange.words}s`, strange.print);
check("letters from long ago", [strange.words, text(odd)], ["Café", "Cafés"]);
fs.rmSync(odd);

// --- its name ---------------------------------------------------------------------------------------------
let first = await make("cut", "The tow");
kept = await keep(first, "The tower at night\n\nOne lamp.", (await read(first)).print);
tell({ done: first });
check("the name goes along with the first words, once somebody leaves", (await hear(each => each.named, "its new name")).named, [first, "cut/The tower at night.md"]);
first = "cut/The tower at night.md";
const pointer = await make("cut", "See [[the tower at night]] and [this](The%20tower%20at%20night.md) and [[Tower.jpg]]");
kept = await keep(first, "The lighthouse\n\nOne lamp.", kept.print);
tell({ done: first });
await fresh();
check("but not if another note points to it", fs.existsSync(join(cut, "Notes/The tower at night.md")), true);
tell({ name: first, words: "Lighthouse" });
await hear(each => each.named, "the name by hand");
await fresh();
check("a name by hand takes the links along", text(join(cut, "Notes", basename(pointer))), "See [[Lighthouse]] and [this](Lighthouse.md) and [[Tower.jpg]]");
kept = await keep(first, "Something else\n", kept.print);
tell({ done: first });
await fresh();
check("and it stays, whatever the words are", [kept.kept, text(join(cut, "Notes/Lighthouse.md"))], ["cut/Lighthouse.md", "Something else\n"]);

// --- away, and back --------------------------------------------------------------------------------------------
const gone = await ask({ bin: [mara, "cut/Lighthouse.md"] });
check("thrown away", [gone.binned, fs.existsSync(join(cut, "Notes/Lighthouse.md")), binned()], [[mara, "cut/Lighthouse.md"], false, ["Lighthouse.md", "What does Mara want.md"]]);
kept = await keep(mara, "late", "");
check("what was typed a moment before doesn't bring it back", [kept.print, all(join(loose, "Talk, ideas"))], ["", []]);
check("and back", [(await ask({ unbin: gone.tag })).unbinned, text(join(loose, "Talk, ideas/What does Mara want.md"))], [[mara, "cut/Lighthouse.md"], "What does Mara want?\n\nTo go home."]);

// --- pictures and clips ----------------------------------------------------------------------------------------------
const still = put(join(cut, "Stills/The tower (1).jpg"), "still"), shot = put(join(home, "Downloads/Shot.png"), "shot"), big = put(join(home, "Videos/Big.mov"));
fs.truncateSync(big, 200 * 1000 * 1000 + 1);
let added = (await ask({ add: [still, shot, big, join(home, "nothing.jpg")], to: "cut/Lighthouse.md" })).added;
check("where files go that a note shows", added.map(each => [each.row, each.kind, each.linked]), [["![](../Stills/The%20tower%20%281%29.jpg)", "image", false], ["![](Media/Shot.png)", "image", false], [`![](file://${big})`, "video", true]]);
check("only what is from somewhere else is copied", all(join(cut, "Notes/Media")), ["Shot.png"]);
await ask({ add: [shot], to: "cut/Lighthouse.md" });
put(shot, "tohs");
added = (await ask({ add: [shot], to: "cut/Lighthouse.md" })).added;
check("the same one only once, another one with the same name as well", [added[0].row, all(join(cut, "Notes/Media"))], ["![](Media/Shot%202.png)", ["Shot 2.png", "Shot.png"]]);
kept = await keep("cut/Lighthouse.md", `Something else\n\n![](../Stills/The%20tower%20%281%29.jpg)\n${added[0].row}\n![](file://${big})\n[[Friday]]\n`, (await read("cut/Lighthouse.md")).print);
check("a note knows where its files are", known.get("cut/Lighthouse.md").images.concat(known.get("cut/Lighthouse.md").videos).map(each => each.path), [still, join(cut, "Notes/Media/Shot 2.png"), big]);

// --- to another project ---------------------------------------------------------------------------------------------------
let moved = (await ask({ move: ["cut/Lighthouse.md"], to: "talk" })).moved;
check("a note moves with what it shows", [moved, all(join(loose, "Talk, ideas")), text(join(loose, "Talk, ideas/Lighthouse.md")), fs.existsSync(join(cut, "Notes/Lighthouse.md"))],
    [[["cut/Lighthouse.md", "talk/Lighthouse.md"]], ["Lighthouse.md", "Media/Shot 2.png", "Media/The tower (1).jpg", "What does Mara want.md"],
        `Something else\n\n![](Media/The%20tower%20%281%29.jpg)\n![](Media/Shot%202.png)\n![](file://${big})\n[[Friday]]\n`, false]);

// --- two projects with the same folder ---------------------------------------------------------------------------------------
projects.again = { name: "The cut, once more", folder: cut };
saveProjects();
tell({ look: ["film", "cut", "talk", "", "again"] });
await fresh();
check("two projects with one folder have the same notes", [notesIn("again").length > 2, notesIn("again")], [true, notesIn("cut")]);
const shared = await make("again", "Seen from both");
await fresh();
check("a new one is in both", [shared, known.has("cut/Seen from both.md")], ["again/Seen from both.md", true]);
await keep("cut/Seen from both.md", "Seen from both\nand changed", (await read("cut/Seen from both.md")).print);
await fresh();
check("and a change as well", known.get(shared).start, "Seen from both\nand changed");
check("from one to the other nothing has to move", [(await ask({ move: [shared], to: "cut" })).moved, text(join(cut, "Notes/Seen from both.md"))], [[], "Seen from both\nand changed"]);
delete projects.again;
saveProjects();
tell({ look: ["film", "cut", "talk", ""] });
await fresh();
check("one of them is removed, and the other one keeps them", [text(join(cut, "Notes/Seen from both.md")), notesIn("cut").includes("Seen from both.md")], ["Seen from both\nand changed", true]);
fs.chmodSync(join(cut, "Notes/Seen from both.md"), 0o444);
if (process.getuid() !== 0)
    check("nobody writes over a note that can only be read", (({ wrong, why }) => [wrong, why])(await keep("cut/Seen from both.md", "no", (await read("cut/Seen from both.md")).print)), ["keep", "locked"]);

// --- a project that gets a name, and a folder -----------------------------------------------------------------------------------
projects.talk.name = "The talk";
saveProjects();
await fresh();
check("another name for the project", [all(join(loose, "The talk")).length, fs.existsSync(join(loose, "Talk, ideas")), at.get("talk").folder, notesIn("talk")], [4, false, join(loose, "The talk"), ["Lighthouse.md", "What does Mara want.md"]]);
projects.talk.folder = join(home, "Talk");
fs.mkdirSync(projects.talk.folder);
saveProjects();
await fresh();
check("a folder for the project", [all(join(home, "Talk")), fs.existsSync(join(loose, "The talk"))], [["Notes/Lighthouse.md", "Notes/Media/Shot 2.png", "Notes/Media/The tower (1).jpg", "Notes/What does Mara want.md"], false]);
projects.talk.folder = join(home, "Talk again");
put(join(home, "Talk again/Notes/Lighthouse.md"), "from there");
saveProjects();
await fresh();
check("another folder: what is missing comes along, and nothing is taken away", [text(join(home, "Talk again/Notes/Lighthouse.md")), text(join(home, "Talk again/Notes/What does Mara want.md")) !== null, all(join(home, "Talk")).length], ["from there", true, 4]);
delete projects.talk.folder;
projects.talk.name = "Talk";
saveProjects();
await fresh();
delete projects.talk;
saveProjects();
await fresh();
check("a project that was removed leaves its notes with the loose ideas", notesIn("").filter(name => name.includes("/")), ["Talk/Lighthouse.md", "Talk/What does Mara want.md"]);

// --- finding ----------------------------------------------------------------------------------------------------------------------------
tell({ find: "GO mara" });
await hear(each => each.found && each.done, "the end of finding");
check("in all projects", heard.filter(each => each.found).flatMap(each => each.notes).map(each => [each.note, each.line, each.marks]), [["/Talk/What does Mara want.md", "What does Mara want?", [[10, 14]]]]);

// --- on the couch ----------------------------------------------------------------------------------------------------------------------------
put(join(film, "Stills/Tower.jpg"), "tower");
put(join(film, "Footage/Tower.mov"), "clip");
const names = ["Lamp", "Lens", "Permit", "Sam", "Sound"];
for (const name of names)
    put(join(desk, `${name}.md`), `# ${name}\n\none\ntwo\nthree\n`, long);
put(join(desk, "Wall.md"), "# Wall\n\n![](../Stills/Tower.jpg)\n![](../Footage/Tower.mov)\n");
await hear(each => each.changed === "film" && known.has("film/Wall.md"), "the notes on the drive");
await fresh();
check("the drive is here", [at.get("film"), notesIn("film").length], [{ place: "film", folder: desk, drive: "T7", state: "here", waiting: 0, wrong: "" }, 6]);
check("this computer has a copy, with the picture and without the clip", all(copy()), ["Notes/Lamp.md", "Notes/Lens.md", "Notes/Permit.md", "Notes/Sam.md", "Notes/Sound.md", "Notes/Wall.md", "Stills/Tower.jpg"]);
check("and the same times", fs.statSync(join(copy(), "Notes/Lamp.md")).mtime.toISOString(), new Date(long).toISOString());
const change = async (note, from, to) => keep(note, (await read(note)).words.replace(from, to), (await read(note)).print);
await change("film/Lamp.md", "one", "one here");
await fresh();
check("a change goes to the drive at once", text(join(desk, "Lamp.md")), "# Lamp\n\none here\ntwo\nthree\n");

unplug();
await fresh();
check("without the drive everything is still there", [at.get("film").state, at.get("film").waiting, notesIn("film").length, known.get("film/Wall.md").images[0].path, known.get("film/Wall.md").videos[0].path],
    ["away", 0, 6, join(copy(), "Stills/Tower.jpg"), ""]);
await change("film/Lamp.md", "one here", "one couch");
await change("film/Lens.md", "two", "two couch");
await change("film/Sam.md", "three", "three couch");
const idea = await make("film", "An idea on the couch"), couchShot = (await ask({ add: [shot], to: idea })).added[0].row;
await keep(idea, `An idea on the couch\n\n${couchShot}\n`, (await read(idea)).print);
await ask({ bin: ["film/Permit.md"] });
tell({ name: "film/Sound.md", words: "Sound and music" });
await fresh();
check("what waits for the drive", at.get("film").waiting, 6);
check("nobody makes a folder where the drive was", fs.existsSync(join(base, "drives/T7")), false);
// Meanwhile somebody works on the drive, at another computer.
const there = join(away, "Film/Notes");
put(join(there, "Lamp.md"), text(join(there, "Lamp.md")).replace("three", "three desk"));
put(join(there, "Lens.md"), text(join(there, "Lens.md")).replace("two", "two desk"));
fs.rmSync(join(there, "Sam.md"));
put(join(there, "New.md"), "from the desk");
put(join(there, "Media/Shot.png"), "another shot");
plug();
await fresh();
check("the drive is back, and nothing waits", [at.get("film").state, at.get("film").waiting], ["here", 0]);
check("both sides have the same", all(join(copy(), "Notes")).filter(name => name.endsWith(".md")).map(name => text(join(copy(), "Notes", name)) === text(join(desk, name))), Array(8).fill(true));
check("all notes that there should be", all(desk), ["An idea on the couch.md", "Lamp.md", "Lens.conflict.md", "Lens.md", "Media/Shot 2.png", "Media/Shot.png", "New.md", "Sam.md", "Sound and music.md", "Wall.md"]);
check("two lines, one note", text(join(desk, "Lamp.md")), "# Lamp\n\none couch\ntwo\nthree desk\n");
check("one line, two notes", [text(join(desk, "Lens.md")), text(join(desk, "Lens.conflict.md"))], ["# Lens\n\none\ntwo couch\nthree\n", "# Lens\n\none\ntwo desk\nthree\n"]);
check("changed here and thrown away there: it stays", text(join(desk, "Sam.md")), "# Sam\n\none\ntwo\nthree couch\n");
check("two pictures with one name, and every note shows its own", [text(join(desk, "An idea on the couch.md")), text(join(desk, "Media/Shot 2.png")), text(join(desk, "Media/Shot.png"))],
    ["An idea on the couch\n\n![](Media/Shot%202.png)\n", "tohs", "another shot"]);
check("another name on the couch is another name on the drive", [text(join(desk, "Sound and music.md")), binned().includes("Sound.md")], ["# Sound\n\none\ntwo\nthree\n", false]);
fs.renameSync(join(desk, "Wall.md"), join(desk, "Big wall.md"));
check("and the other way round", (await hear(each => each.named?.[1] === "film/Big wall.md", "the new name from the drive")).named, ["film/Wall.md", "film/Big wall.md"]);
await fresh();
fs.rmSync(join(desk, "New.md"));
await hear(each => each.gone?.includes("film/New.md"), "that it was thrown away over there");
check("thrown away over there: ours is in the Trash", binned().includes("New.md"), true);
fs.rmSync(desk, { recursive: true });
await fresh();
check("the whole folder is gone from the drive: it comes back", all(desk).filter(name => name.endsWith(".md")).length, 7);
await ask({ bin: ["film/Sam.md"] });
await fresh();
check("thrown away here, gone there", [fs.existsSync(join(desk, "Sam.md")), at.get("film").waiting], [false, 0]);

// --- a drive that doesn't tell capitals apart ----------------------------------------------------------------------------------------------------------
if (isMac) {
    unplug();
    await fresh();
    await make("film", "new idea\nfrom the couch");
    put(join(there, "New Idea.md"), "New Idea\nfrom the desk");
    tell({ name: "film/Lamp.md", words: "LAMP" });
    await hear(each => each.named?.[1] === "film/LAMP.md", "other capitals on the couch");
    fs.renameSync(join(there, "Lens.md"), join(there, "LENS.md"));
    plug();
    await fresh();
    const some = folder => all(folder).filter(name => /^(lamp|lens|new)/i.test(name)), wanted = ["LAMP.md", "LENS.md", "Lens.conflict.md", "New Idea.md", "new idea 2.md"];
    check("other capitals are another name, and two ideas get two names", [some(desk), some(join(copy(), "Notes")), at.get("film").waiting], [wanted, wanted, 0]);
    check("with their own words", [text(join(desk, "New Idea.md")), text(join(desk, "new idea 2.md"))], ["New Idea\nfrom the desk", "new idea\nfrom the couch"]);
    tell({ name: "film/LAMP.md", words: "Lamp" });
    await hear(each => each.named?.[1] === "film/Lamp.md", "other capitals with the drive");
    await fresh();
    check("nobody thinks that it was thrown away", [some(desk)[0], some(join(copy(), "Notes"))[0], binned().filter(name => /lamp/i.test(name))], ["LENS.md", "LENS.md", []]);
}

// --- one that makes trouble ---------------------------------------------------------------------------------------------------------------------------
// A small card, as far as one can be pretended here: it can only be read, it is full, and it is
// taken out while the helper looks at it.
const card = join(base, "drives/CARD"), slot = join(base, "card"), light = join(card, "Shoot/Notes/Light.md"), system = (...line) => spawnSync(line[0], line.slice(1), { stdio: "ignore" }).status === 0;
fs.mkdirSync(card, { recursive: true });
fs.mkdirSync(slot);
const isCard = process.env.MIRACLE_CARD ? true : system("mount", "-t", "tmpfs", "-o", "size=600k,nr_inodes=60", "card", slot);
const insert = () => process.env.MIRACLE_CARD ? system("mount", "-o", "loop", process.env.MIRACLE_CARD, card) : system("mount", "--bind", slot, card);
if (isCard && insert()) {
    const lock = how => system("mount", "-o", process.env.MIRACLE_CARD ? `remount,${how}` : `remount,bind,${how}`, card);
    put(light, "# Light\n\none\ntwo\n");
    projects.shoot = { name: "Shoot", folder: join(card, "Shoot") };
    saveProjects();
    tell({ look: ["film", "cut", "", "shoot"] });
    await fresh();
    check("a card is like any other drive", [at.get("shoot").state, at.get("shoot").drive, notesIn("shoot")], ["here", "CARD", ["Light.md"]]);
    check("it can only be read now", lock("ro"), true);
    await fresh();
    await change("shoot/Light.md", "one", "one locked");
    await fresh();
    check("so what is new waits", [at.get("shoot").state, at.get("shoot").waiting, text(light)], ["locked", 1, "# Light\n\none\ntwo\n"]);
    lock("rw");
    await fresh();
    check("until it can be written again", [at.get("shoot").state, at.get("shoot").waiting, text(light)], ["here", 0, "# Light\n\none locked\ntwo\n"]);

    const sand = fs.openSync(join(card, "sand"), "w");
    for (let size = 65536; size >= 1;) {
        try {
            fs.writeSync(sand, Buffer.alloc(size));
        } catch {
            size = Math.floor(size / 2);
        }
    }
    fs.closeSync(sand);
    // There isn't even room for the name of another file. GLib would empty the note then.
    const more = Array.from({ length: 5000 }, (_none, n) => join(card, `sand ${n}`)), grains = more.slice(0, more.findIndex(path => {
        try {
            fs.writeFileSync(path, "");
        } catch {
            return true;
        }
    }));
    const much = `# Light\n\none locked\n${"two ".repeat(3000)}\n`;
    await keep("shoot/Light.md", much, (await read("shoot/Light.md")).print);
    await fresh();
    check("a full one keeps the note that it had, and the new words wait", [at.get("shoot").wrong, at.get("shoot").waiting, text(light)], ["full", 1, "# Light\n\none locked\ntwo\n"]);
    const heavy = put(join(home, "Downloads/Heavy.png"));
    fs.truncateSync(heavy, 21 * 1000 * 1000);
    grains.forEach(path => fs.rmSync(path));
    check("a large picture has no room there", (({ wrong, why }) => [wrong, why])(await ask({ add: [heavy], to: "shoot/Light.md" })), ["add", "full"]);
    check("and nothing half of it stays", all(card), ["Shoot/Notes/Light.md", "sand"]);
    fs.rmSync(join(card, "sand"));
    await fresh();
    check("until there is room", [at.get("shoot").wrong, at.get("shoot").waiting, text(light) === much], ["", 0, true]);

    check("it can be taken out while somebody looks at its notes", system("umount", card), true);
    await fresh();
    await change("shoot/Light.md", "one locked", "one outside");
    await fresh();
    check("then they are still here", [at.get("shoot").state, at.get("shoot").waiting, all(card)], ["away", 1, []]);
    insert();
    await fresh();
    check("and what was typed goes to it later", [at.get("shoot").state, at.get("shoot").waiting, text(light).split("\n")[2]], ["here", 0, "one outside"]);
    delete projects.shoot;
    saveProjects();
    await fresh();
    system("umount", card);
    tell({ look: ["film", "cut", ""] });
} else {
    console.log("  (no drive can be pretended here, so the part with a full one is left out)");
}

// --- one that hangs --------------------------------------------------------------------------------------------------------------------------------------------
// Only a drive that is a program of its own can do that here, because that can be stopped. Until
// it goes on, whoever asks this drive hangs as well, so nobody in here may do that.
if (process.env.MIRACLE_DRIVES) {
    const hold = how => spawnSync("pkill", [`-${how}`, "-f", join(base, "drives")]), slow = await make("film", "Typed while the drive hangs");
    await fresh();
    hold("STOP");
    heard.length = 0;
    await keep(slow, "Typed while the drive hangs\n\nand on", (await read(slow)).print);
    await pause(1200);
    const since = Date.now();
    await keep(slow, "Typed while the drive hangs\n\nand on and on", (await read(slow)).print);
    await make("cut", "Somewhere else");
    check("nobody has to wait for a drive that hangs", Date.now() - since < 1000, true);
    await hear(each => each.place === "film" && each.state === "away", "that it counts as away");
    hold("CONT");
    await hear(each => each.place === "film" && each.state === "here" && each.waiting === 0, "that it is back");
    check("and once it goes on, it has everything", text(join(desk, basename(slow))), "Typed while the drive hangs\n\nand on and on");
}

// --- ended in the middle ----------------------------------------------------------------------------------------------------------------------------
let seed = +(process.argv[2] ?? 1);
const dice = most => (seed = (seed * 48271) % 2147483647) % most;
const started = seed, words = new Set(), taken = new Set();
let count = 0, wrong = "";
const word = () => {
    words.add(`w${++count}`);
    return `w${count}`;
};
for (let step = 0; step < 24 && wrong === ""; step++) {
    if (dice(3) === 0)
        fs.existsSync(drive) ? unplug() : plug();
    await fresh();
    // Somebody types on the couch, and somebody else at the desk.
    const side = fs.existsSync(drive) ? desk : there;
    for (let n = 0; n < 5; n++) {
        const isHere = dice(2) === 0, list = isHere ? notesIn("film") : all(side).filter(name => name.endsWith(".md")), name = list[dice(list.length)], what = dice(6);
        if (what === 0) {
            const line = word();
            if (isHere)
                await make("film", line);
            else
                put(join(side, `${line}.md`), line);
        } else if (name && what === 1) {
            const old = isHere ? (await read(`film/${name}`)).words : text(join(side, name));
            (old ?? "").split("\n").forEach(line => taken.add(line));
            if (isHere)
                await ask({ bin: [`film/${name}`] });
            else
                fs.rmSync(join(side, name), { force: true });
        } else if (name) {
            const old = isHere ? await read(`film/${name}`) : { words: text(join(side, name)) }, lines = (old.words ?? "").split("\n"), line = dice(lines.length + 1);
            if (old.words === null)
                continue;
            lines.splice(line, what === 5 ? 1 : 0, word()).forEach(each => taken.add(each));
            if (isHere)
                await keep(`film/${name}`, lines.join("\n"), old.print);
            else
                put(join(side, name), lines.join("\n"));
        }
    }
    // The helper dies, sometimes right in the middle of bringing both together.
    if (dice(2) === 0) {
        tell({ fresh: true, tag: 0 });
        await pause(dice(60));
        helper.kill("SIGKILL");
        await new Promise(next => helper.on("exit", next));
        start(["film"]);
        await hear(each => each.place === "film", "the next start");
    }
}
if (!fs.existsSync(drive))
    plug();
await fresh();
const left = new Set(all(desk).filter(name => name.endsWith(".md")).flatMap(name => text(join(desk, name)).split("\n"))), lost = [...words].filter(each => !left.has(each) && !taken.has(each));
check(`${count} words in story ${started}, and none is lost`, lost, []);
check("both sides are the same in the end", all(join(copy(), "Notes")).filter(name => name.endsWith(".md")).map(name => [name, text(join(copy(), "Notes", name))]), all(desk).filter(name => name.endsWith(".md")).map(name => [name, text(join(desk, name))]));
// GLib has names of its own for what isn't whole yet, and other apps use it as well. So those
// only go after an hour.
const half = () => [desk, copies].flatMap(folder => all(folder).filter(name => /^\.|\/\./.test(name)).map(name => join(folder, name)));
half().forEach(path => fs.utimesSync(path, new Date(Date.now() - 7200000), new Date(Date.now() - 7200000)));
await fresh();
check("and nothing half is left behind", half(), []);

// --- the drive never comes back ------------------------------------------------------------------------------------------------------------------------------
unplug();
await fresh();
const there2 = notesIn("film"), last = await make("film", "The last one on the couch");
projects.film.folder = join(home, "Film");
fs.mkdirSync(projects.film.folder);
saveProjects();
await fresh();
check("another folder for the project, and all of its notes are there", [notesIn("film"), all(join(home, "Film/Notes")).filter(name => name.endsWith(".md"))], [[...there2, basename(last)].sort(), [...there2, basename(last)].sort()]);
check("the drive is not forgotten: its copy waits", fs.existsSync(copy()), true);
check("the window goes away, and the helper has nothing to complain about", await end(), [0, []]);

// --- words that came too late ------------------------------------------------------------------------------------------------------------------------------------
// If an answer takes too long, the window writes its words into a file. Some of them have arrived all the same.
const before = "One\ntwo\nthree\n", mine = "One late\ntwo\nthree\n", was = createHash("sha256").update(before).digest("hex"), broken = { to: 7 };
put(join(cut, "Notes/Late.md"), before);
put(join(cut, "Notes/Both.md"), "One\ntwo\nthree desk\n");
put(join(cut, "Notes/Later.md"), "One late\ntwo\nthree even later\n");
put(join(cut, "Notes/Made.md"), "Made\nin time");
put(join(copies, ".unsaved/5f0c21ab.json"), JSON.stringify([...["Late", "Both", "Later"].map(name => ({ to: `cut/${name}.md`, text: mine, was, old: before })), { to: "cut", text: "Made\nin time" },
    { to: "cut", text: "Made\ntoo late" }, { to: "cut/Thrown away.md", text: "typed a moment before", was, old: before }, { to: "gone/Old.md", text: "Of a project that has gone" }, broken]));
put(join(copies, ".unsaved/77e0a1b2.json"), "[]");
start(["cut", ""]);
await fresh();
const rescued = heard.filter(each => each.rescued).map(each => each.rescued);
check("words that came too late are in their notes", rescued.map(each => known.get(each).start), [mine, "One late\ntwo\nthree desk\n", "One late\ntwo\nthree even later\n", "Made\nin time", "Made\ntoo late", "typed a moment before", "Of a project that has gone"]);
check("each in its own", rescued, ["cut/Late.md", "cut/Both.md", "cut/Later.md", "cut/Made.md", "cut/Made 2.md", "cut/Thrown away.md", "/Of a project that has gone.md"]);
check("nobody makes a second one of a note that has arrived", notesIn("cut").filter(name => /^(Late|Both|Made|Thrown)/.test(name)), ["Both.md", "Late.md", "Later.md", "Made 2.md", "Made.md", "Thrown away.md"]);
check("only what can't be saved waits for the next time", all(join(copies, ".unsaved")).map(name => text(join(copies, ".unsaved", name))), [JSON.stringify([broken])]);

// --- it falls over, and the window stays --------------------------------------------------------------------------------------------------------------------------
// A new helper hears once more what the old one didn't answer, and some of that was done. It
// can't know where a note is that the old one has moved a moment before.
const wandered = await make("cut", "It wandered"), print = (await read(wandered)).print, waits = JSON.stringify([{ to: "cut", text: "Still typing" }]);
moved = (await ask({ move: [wandered], to: "" })).moved[0][1];
put(join(copies, ".unsaved/5f0c21ab.json"), waits);
helper.kill("SIGKILL");
await new Promise(next => helper.on("exit", next));
start(["cut", ""], { open: "5f0c21ab" });
kept = await ask({ keep: wandered, text: "It wandered\nand went on", was: print, old: "It wandered" });
check("a note that has moved is found by its words", [moved, kept.kept, notesIn("cut").includes("It wandered.md"), text(join(loose, "It wandered.md"))], ["/It wandered.md", moved, false, "It wandered\nand went on"]);
check("and once more, when the first time has arrived", (await ask({ keep: wandered, text: "It wandered\nand went on", was: print, old: "It wandered" })).kept, moved);
check("a new one isn't made twice", [(await ask({ make: "cut", text: "Made\nin time", again: true })).made, (await ask({ make: "cut", text: "Not made yet", again: true })).made], ["cut/Made.md", "cut/Not made yet.md"]);
check("what the open window has written down is its own matter", [heard.filter(each => each.rescued), text(join(copies, ".unsaved/5f0c21ab.json"))], [[], waits]);
tell({ name: "cut/Not made yet.md", words: "Made now" });
check("whoever asks for the old name gets an answer for that", [(await ask({ bin: ["cut/Not made yet.md"] })).binned, fs.existsSync(join(cut, "Notes/Made now.md"))], [["cut/Not made yet.md"], false]);
await end();

finish("the notes of a project");
