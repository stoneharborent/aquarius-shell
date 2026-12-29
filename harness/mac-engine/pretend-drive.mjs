// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pretend-drive.mjs FOLDER [new]: somebody is signed in to Miracle Drive, which lies in FOLDER
// =============================================================================
// Until it is stopped. Whatever it is asked to do it writes down, one line for each, but
// never a password. The sizes are only claimed, there is nothing in the files.
//
// With "new" the Drive is the same, but nobody has signed in on this computer.
// you@example.com can, with the password "a-good-password", or kill -USR1 is the yes on a phone.
// =============================================================================
import fs from "node:fs";
import { join } from "node:path";

import { PretendCloud } from "../../tests/pretend-cloud.mjs";

const runtime = join(process.env.XDG_RUNTIME_DIR, "aquarius-sync"), GB = 1e9;
const isNew = process.argv[3] === "new";
const cloud = await PretendCloud.start({ root: process.argv[2], runtime, store: fs.mkdtempSync("/tmp/pretend-drive-"), isSignedIn: !isNew });
cloud.disk = { size: 100 * GB, others: 35 * GB, keep: 5 * GB };
for (const [path, size, here] of [["Drops/Tower.mov", 2, true], ["Exports/Horizon.mov", 64, false], ["Films/Moon rise.mov", 31, true], ["Music/Score.wav", 9, false], ["Story worlds/Folds.mov", 4, true]]) {
    cloud.put(path, { text: "", here: here && !isNew });
    Object.assign(cloud.named(path), { size: size * GB, done: here && !isNew ? size * GB : 0 });
}
console.log("ready");
let told = 0;
setInterval(() => {
    while (told < cloud.asked.length)
        console.log(...cloud.asked[told++].map(one => typeof one === "string" ? one : JSON.stringify(one, (key, value) => key === "password" ? "not written down" : value)));
}, 100);
process.on("SIGUSR1", () => cloud.decide(true));
process.on("SIGTERM", () => {
    fs.rmSync(join(runtime, "control.json"));
    process.exit();
});
