// What Linux makes of names on disks that are made for Macs and Windows, too.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
const [, , kind, disk] = process.argv;
const say = (what, ...rest) => console.log(`${kind.padEnd(6)} ${what}:`, ...rest.map((r) => (typeof r === "string" ? r : JSON.stringify(r))));
const attempt = (fn) => { try { return fn() ?? "ok"; } catch (e) { return e.code ?? String(e); } };
const ino = (p) => attempt(() => fs.lstatSync(p).ino);
const list = (d) => attempt(() => fs.readdirSync(d));
let n = 0;
const room = (what) => { const d = join(disk, `t${n++}`); fs.mkdirSync(d); return d; };
const heard = new Map();
const listen = (d) => { const all = []; heard.set(d, [all, fs.watch(d, (type, name) => all.push(`${type} ${name}`))]); };
const drop = () => { execFileSync("sync"); fs.writeFileSync("/proc/sys/vm/drop_caches", "3"); };

{ // case
  const d = room(); listen(d);
  say("mkdir Scene", attempt(() => fs.mkdirSync(join(d, "Scene"))));
  fs.writeFileSync(join(d, "Scene", "a.txt"), "a");
  say("lstat Scene, scene, SCENE", ino(join(d, "Scene")), ino(join(d, "scene")), ino(join(d, "SCENE")));
  say("mkdir scene", attempt(() => fs.mkdirSync(join(d, "scene"))));
  say("rename Scene -> SCENE", attempt(() => fs.renameSync(join(d, "Scene"), join(d, "SCENE"))), list(d), ino(join(d, "Scene")), ino(join(d, "SCENE")));
  drop();
  say("later", list(d), ino(join(d, "Scene")), ino(join(d, "SCENE")), list(join(d, "scene")));
  say("write a.txt, A.TXT", attempt(() => fs.writeFileSync(join(d, "a.txt"), "one")), attempt(() => fs.writeFileSync(join(d, "A.TXT"), "two")), list(d), attempt(() => fs.readFileSync(join(d, "a.txt"), "utf8")));
  say("rename b.txt over A.TXT", attempt(() => fs.writeFileSync(join(d, "b.txt"), "three")), attempt(() => fs.renameSync(join(d, "b.txt"), join(d, "A.TXT"))), list(d), attempt(() => fs.readFileSync(join(d, "a.txt"), "utf8")));
  say("rename a.txt -> A.TXT", attempt(() => fs.renameSync(join(d, "a.txt"), join(d, "A.TXT"))), list(d));
}
{ // a dot at the end
  const d = room(); listen(d);
  say("mkdir 'Vol. 1.'", attempt(() => fs.mkdirSync(join(d, "Vol. 1."))), list(d), "found with and without:", ino(join(d, "Vol. 1.")), ino(join(d, "Vol. 1")));
  drop();
  say("later", list(d), ino(join(d, "Vol. 1.")), ino(join(d, "Vol. 1")));
  say("write in it", attempt(() => fs.writeFileSync(join(d, "Vol. 1.", "a.txt"), "a")), list(join(d, "Vol. 1")));
  say("rename c -> 'c...'", attempt(() => fs.writeFileSync(join(d, "c"), "c")), attempt(() => fs.renameSync(join(d, "c"), join(d, "c..."))), list(d), ino(join(d, "c...")), ino(join(d, "c")));
  say("mkdir '...'", attempt(() => fs.mkdirSync(join(d, "..."))), list(d));
}
{ // spaces
  const d = room();
  for (const name of ["x ", " y", "z .", "w. "]) say(`mkdir '${name}'`, attempt(() => fs.mkdirSync(join(d, name))), list(d), ino(join(d, name)));
}
{ // letters that aren't in ASCII
  const d = room();
  say("mkdir É", attempt(() => fs.mkdirSync(join(d, "É".normalize("NFC")))), "é:", ino(join(d, "é".normalize("NFC"))), "É as two:", ino(join(d, "É".normalize("NFD"))));
  say("mkdir É as two", attempt(() => fs.mkdirSync(join(d, "É".normalize("NFD")))), list(d).map?.((s) => s.length));
  for (const [a, b] of [["Ä", "ä"], ["ẞ", "ß"], ["İ", "i"], ["Σ", "ς"], ["Ж", "ж"], ["ﬁ", "FI"], ["Ａ", "ａ"], ["Ⅷ", "ⅷ"], ["🎬a", "🎬A"]]) {
    const r = room();
    fs.mkdirSync(join(r, a));
    say(`${a} and ${b}`, ino(join(r, a)) === ino(join(r, b)) ? "one" : "two");
  }
}
{ // what can't be
  const d = room();
  for (const c of ["?", "*", ":", '"', "<", ">", "|", "\\", "\t", "\n", "\x7f", "%", "\uF022"]) {
    const name = `a${c}b`;
    const done = attempt(() => fs.mkdirSync(join(d, name)));
    if (done !== "ok" || !list(d).includes(name)) say(`mkdir ${JSON.stringify(name)}`, done, list(d).at?.(-1));
  }
  for (const name of ["CON", "aux.txt", "NUL", "com1"]) { const done = attempt(() => fs.mkdirSync(join(d, name))); if (done !== "ok") say(`mkdir ${name}`, done); }
  say("a name of 255 letters, of 255 é", attempt(() => fs.mkdirSync(join(d, "a".repeat(255)))), attempt(() => fs.mkdirSync(join(d, "é".repeat(255)))), attempt(() => fs.mkdirSync(join(d, "é".repeat(127)))), attempt(() => fs.mkdirSync(join(d, "漢".repeat(85)))));
}
{ // dates
  const d = room();
  const p = join(d, "date.txt");
  fs.writeFileSync(p, "a");
  const s = fs.lstatSync(p);
  drop();
  const t = fs.lstatSync(p);
  say("mtime before and after", s.mtimeMs, t.mtimeMs, "ctime", s.ctimeMs, t.ctimeMs, "birth", s.birthtimeMs, t.birthtimeMs, "ino", s.ino, t.ino);
}
await new Promise((r) => setTimeout(r, 300));
for (const [, [all, w]] of heard) { say("heard", all); w.close(); }
