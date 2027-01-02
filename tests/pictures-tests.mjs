// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// apps/pictures.js, actually run: does a file that changes still get its picture?
// =============================================================================
// GNOME's maker of small pictures is pretended here, because this is about who comes first.
// Like the real one it has one place for each file, and writes down there how old the file was.
//
//   node tests/pictures-tests.mjs
//
// It needs gjs and dbus. LOUD=1 shows what it says.
// =============================================================================
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { check, finish, hear, home, put, root, start, tell } from "./files-try.mjs";

const from = name => pathToFileURL(join(root, "apps", name));
start("apps/pictures.js", put(join(home, "pictures.js"), `
    import { pictureOf } from "${from("pictures.js")}";
    import { hear, say, wait } from "${from("talk.js")}";

    const kept = new Map(), maker = {
        lookup: (uri, when) => kept.get(uri) === when ? "picture " + when : null,
        can_thumbnail: () => true,
        generate_thumbnail_async: (uri, type, cancellable, done) => wait(times.shift()).then(() => done(maker, type)),
        generate_thumbnail_finish(type) {
            if (type === "broken")
                throw new Error("it fell");
        },
        save_thumbnail_async(made, uri, when, cancellable, done) {
            kept.set(uri, when);
            wait(40).then(() => done(maker));
        },
        save_thumbnail_finish() {},
    };
    let times = [];                     // how long each of them takes
    // [name, when it was changed, kind], and a moment later the next one
    hear({ ask: async (files, { takes }) => {
        times = takes;
        const came = [], all = [];
        for (const [name, when, type = "video/mp4"] of files) {
            all.push(pictureOf({ from: "/" + name, type, when }, maker).catch(error => error.message).then(picture => came.push(name + ": " + picture)));
            await wait(10);
        }
        await Promise.all(all);
        say({ came });
    } });
`));
async function asked(takes, ...files) {
    tell({ ask: files, takes });
    return (await hear(one => one.came, "the pictures")).came;
}

check("a clip that is changed while its picture is made", await asked([140, 120], ["Hands", 1], ["Hands", 2]), ["Hands: picture 1", "Hands: picture 2"]);
check("another one doesn't wait for that", await asked([200, 20], ["Hands", 3], ["Tower", 1]), ["Tower: picture 1", "Hands: picture 3"]);
check("one that can't be read holds nobody up", await asked([60, 20], ["Hands", 4, "broken"], ["Hands", 5]), ["Hands: it fell", "Hands: picture 5"]);
check("what is there already isn't made again", await asked([], ["Hands", 5], ["Tower", 1]), ["Hands: picture 5", "Tower: picture 1"]);
await finish();
