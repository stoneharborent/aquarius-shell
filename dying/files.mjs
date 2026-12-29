// What the helper of Files says about a folder on a real card, and what it copies from there.
import { basename } from "node:path";
import { all, film, finish, hear, job, start, tell } from "../tests/files-try.mjs";
const from = process.argv[2], clips = names => (names ?? []).filter(name => /^C\d{4}\.MOV$/.test(basename(name))).length;
start();
await hear(one => one.can, "that it is there");
tell({ look: from });
const list = await hear(one => one.list === from && !one.more, "what is in there");
console.log(`the window shows ${list.files.length} (${clips(list.files.map(file => file.path))} clips)${list.wrong ? `, and says ${list.wrong}` : ""}: ${list.files.slice(0, 4).map(file => file.name).join(", ")}`);
tell({ leave: from });
for (const kind of ["copy", "move"]) {
    const one = await job({ [kind]: list.files.length > 0 && process.argv[3] ? list.files.map(file => file.path) : [from], to: film });
    console.log(`${kind}: ${one.state}, ${clips(all(film))} clips arrived, ${(all(film) ?? []).length} names in all; it says ${JSON.stringify(one.wrong)}`);
    if (kind === "copy")
        await job({ back: "undo" });
}
await finish();
