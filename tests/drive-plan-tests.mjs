// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/drive-plan.js, actually run: does the bar tell the truth?
// =============================================================================
// Somebody decides with it what stays on a computer, so it may never say that something
// fits when it doesn't.
// Run it with:  node tests/drive-plan-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = name => readFileSync(fileURLToPath(new URL(`../miracle/${name}`, import.meta.url)), "utf8");
const plan = new Function(`${read("drive-plan.js").replace(/^\.pragma library$/m, "")};
    return { wanted, filled, tone, shares, places, ofSame };`)();

let failed = 0, done = 0;
function same(what, got, wanted) {
    done++;
    if (JSON.stringify(got) === JSON.stringify(wanted))
        return;
    failed++;
    console.log(`       ${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
}
const GB = 1e9;
// In GB: all of it, what has come, and what is to be here.
const folder = (name, bytes, here, kept, more) => ({ id: name, name, kind: "folder", files: 1, bytes: bytes * GB, bytesHere: here * GB, bytesKept: kept * GB, kept: "", isKept: kept > 0, disk: null, ...more });
const choice = (items, more) => ({ mustChoose: false, isListed: true, keepsNew: false, room: { totalBytes: 100 * GB, freeBytes: 19 * GB, reserveBytes: 5 * GB }, items, ...more });
const inGB = bytes => Math.round(bytes / GB * 10) / 10;
const short = items => items.map(one => [one.name, inGB(one.stays), one.on]);
const ROOM = { total: 100 * GB, free: 19 * GB, keep: 5 * GB };

// The drawing that was picked: 46 GB of four folders, 19 GB free, and two that are too large.
const drawn = [folder("Films", 31, 31, 31), folder("Story worlds", 4, 4, 4), folder("Music", 9, 9, 9), folder("Family channel", 212, 0, 0), folder("Exports", 64, 0, 0), folder("Drops", 2, 2, 2)];

// --- what is wanted ----------------------------------------------------------------
same("without a wish it is as the service says", short(plan.wanted(choice(drawn), {})),
    [["Films", 31, true], ["Story worlds", 4, true], ["Music", 9, true], ["Family channel", 0, false], ["Exports", 0, false], ["Drops", 2, true]]);
same("what was switched counts at once", short(plan.wanted(choice(drawn), { Films: false, Exports: true })).filter(one => /Films|Exports/.test(one[0])), [["Films", 0, false], ["Exports", 64, true]]);
const part = folder("Films", 31, 19, 19, { isKept: true }), some = folder("Family channel", 212, 8, 8, { isKept: false });
same("on is one of which anything stays", short(plan.wanted(choice([part, some]), {})), [["Films", 19, true], ["Family channel", 8, true]]);
same("off means nothing of it, and the rest too is all of it", short(plan.wanted(choice([part, some]), { Films: true, "Family channel": false })), [["Films", 31, true], ["Family channel", 0, false]]);
same("nothing in it stays, but what is new in it does", short(plan.wanted(choice([folder("Films", 31, 0, 0, { isKept: true })]), {})), [["Films", 0, true]]);
same("an empty one can be on", short(plan.wanted(choice([folder("New", 0, 0, 0, { isKept: true })]), {})), [["New", 0, true]]);

const nothing = list => list.map(one => ({ ...one, bytesHere: 0, bytesKept: 0, isKept: false })), little = nothing([folder("Films", 31, 0, 0), folder("Music", 9, 0, 0)]);
same("the first time it is all of it, if that easily fits", short(plan.wanted(choice(little, { mustChoose: true, room: { totalBytes: 100 * GB, freeBytes: 70 * GB, reserveBytes: 5 * GB } }), {})), [["Films", 31, true], ["Music", 9, true]]);
same("and nothing if it doesn't", short(plan.wanted(choice(little, { mustChoose: true, room: { totalBytes: 100 * GB, freeBytes: 60 * GB, reserveBytes: 5 * GB } }), { Music: true })), [["Films", 0, false], ["Music", 9, true]]);
same("one on another disk needs no room here", short(plan.wanted(choice([...little, folder("Raid", 4000, 0, 0, { disk: "Raid" })], { mustChoose: true, room: { totalBytes: 100 * GB, freeBytes: 70 * GB, reserveBytes: 5 * GB } }), {})).map(one => one[2]), [true, true, true]);

// --- the bar -----------------------------------------------------------------------------
const bar = (items, wishes = {}, room = ROOM, own = 9 * GB) => plan.filled(plan.wanted(choice(items), wishes), room, own);
const all = now => now.parts.map(one => [one.id, inGB(one.bytes), Math.round(one.here * 100) / 100, one.tone]), parts = now => all(now).filter((one, at) => at < 2 || one[1] > 0);
let now = bar(drawn);
same("the bar as it was drawn", parts(now), [["rest", 26, 1, -1], ["own", 9, 1, -1], ["Films", 31, 1, 0], ["Story worlds", 4, 1, 1], ["Music", 9, 1, 2], ["Drops", 2, 1, 3]]);
same("and its numbers", [inGB(now.free), inGB(now.total), inGB(now.drive), now.coming], [19, 100, 46, 0]);
same("two are more than fits here", now.fits, { "Family channel": false, Exports: false });

now = bar(drawn, { Music: false });
same("one that goes keeps its color while it shrinks, and the next one gets that", all(now).slice(3), [["Story worlds", 4, 1, 1], ["Music", 0, 1, 2], ["Family channel", 0, 1, 2], ["Exports", 0, 1, 2], ["Drops", 2, 1, 2]]);
now = bar(drawn, { Films: false });
same("without the films there is room", [inGB(now.free), inGB(now.drive)], [50, 15]);
same("but still not for the exports", now.fits, { "Family channel": false, Exports: false });
now = bar(drawn, { Films: false, Music: false, "Story worlds": false });
same("room to spare stays free", [inGB(now.free), now.fits], [63, { "Family channel": false, Exports: false }]);
now = bar([folder("Films", 31, 31, 31), folder("Exports", 14, 0, 0)]);
same("exactly up to what always stays empty fits", now.fits, {});
now = bar([folder("Films", 31, 31, 31), folder("Exports", 14.1, 0, 0)]);
same("and a little more doesn't", now.fits, { Exports: false });

now = bar([folder("Films", 31, 12, 31), folder("Music", 9, 9, 0)], {}, { total: 100 * GB, free: 40 * GB, keep: 5 * GB });
same("what comes and what goes both count as done", [inGB(now.free), inGB(now.drive), inGB(now.coming)], [30, 31, 19]);
same("and one can see how much has come", parts(now).at(-1), ["Films", 31, 0.39, 0]);
now = bar([part, some]);
same("the rest of a folder needs only the room that is missing", [now.fits, now.more, inGB(now.drive)], [{}, { Films: true, "Family channel": false }, 27]);
now = bar([part, some], { Films: true });
same("and once it is wanted too it isn't offered any more", [now.more, inGB(now.free)], [{ "Family channel": false }, 7]);
now = bar([part, some], { "Family channel": false });
same("a part that was let go can come back as it was, although all of it would be too much", [now.fits, inGB(now.free)], [{}, 27]);
now = bar([part, some, folder("Exports", 21, 0, 0)], { "Family channel": false, Exports: true });
same("but not once something else has taken its room", now.fits, { "Family channel": false });
now = bar([folder("Films", 31, 31, 31), folder("Music", 9, 9, 9)], { Music: false }, { total: 100 * GB, free: 2 * GB, keep: 5 * GB });
same("on a full disk somebody can still think again", now.fits, {});
now = bar([folder("Films", 90, 10, 90)], {}, { total: 100 * GB, free: 40 * GB, keep: 5 * GB });
same("more than fits: nothing is free, and nothing less than that", [now.free, inGB(now.drive)], [0, 90]);
now = bar([folder("Raid", 4000, 100, 4000, { disk: "Raid" }), folder("Music", 9, 9, 9)]);
same("one on another disk isn't in the bar, but its files come too", [parts(now).map(one => one[0]), inGB(now.free), inGB(now.coming), now.fits], [["rest", "own", "Music"], 19, 3900, {}]);
now = bar([folder("Raid", 4000, 0, 0, { disk: "" })]);
same("and always fits, as far as we know", now.fits, {});

same("nobody knows how much the other files take", parts(bar([], {}, ROOM, -1)), [["rest", 81, 1, -1], ["own", 0, 1, -1]]);
same("they can't be more than there is", parts(bar([], {}, ROOM, 500 * GB)), [["rest", 0, 1, -1], ["own", 81, 1, -1]]);
same("a disk that counts differently than we do", parts(bar([folder("Films", 31, 31, 31)], {}, { total: 100 * GB, free: 80 * GB, keep: 5 * GB })).map(one => one[1]), [0, 0, 31]);

const tones = [...Array(20).keys()].map(plan.tone);
same("two that touch never look the same", tones.filter((one, at) => one === tones[at + 1]), []);
same("the first four are the ones that were drawn", tones.slice(0, 4), [0, 1, 2, 3]);

// --- where it lies ---------------------------------------------------------------------------
const lie = (sizes, total, width = 600, least = 3) => {
    const all = sizes.map((bytes, id) => ({ id, bytes })), out = plan.shares(all, total, width, 2, least);
    return all.map(({ id }) => [out[id].x, out[id].width]);
};
same("each part has its share", lie([10, 20, 30], 100), [[0, 58], [60, 118], [180, 178]]);
same("nothing takes no room", lie([10, 0, 30], 100), [[0, 58], [60, 0], [60, 178]]);
same("very little can still be seen", lie([50, 0.001, 20], 100), [[0, 296], [298, 3], [303, 117]]);
const crowd = lie([60, ...Array(40).fill(0.0001), 39.9], 100);
same("many small ones too, and all of it stays in the bar", [crowd.every(([, width]) => width >= 3), crowd.at(-1)[0] + crowd.at(-1)[1] <= 600], [true, true]);
same("each begins where the one before ends", crowd.every(([x], at) => at === 0 || x === crowd[at - 1][0] + crowd[at - 1][1] + 2), true);
const full = lie([80, 60], 100);
same("more than fits fills it to the end", full.at(-1)[0] + full.at(-1)[1], 598);
same("an empty disk", lie([0, 0], 100), [[0, 0], [0, 0]]);

const at = (...words) => plan.places(words.map(([at, width, spare = 0]) => ({ at, width, spare })), 600, 16);
same("the words stand where their part begins", at([0, 170], [210, 110]), [0, 210]);
same("or behind the ones before", at([0, 170], [60, 90, 1], [120, 110]), [0, 186, 292]);
same("never over the end", at([0, 170], [560, 110]), [0, 490]);
same("the last one pushes the others along", at([0, 170], [560, 110], [500, 100]), [0, 374, 500]);
same("if it is too much, the spare one goes", at([0, 250], [100, 120, 1], [300, 150], [500, 100]), [0, -1, 300, 500]);
same("and then the next one, but never what counts", [at([0, 250, 1], [100, 120, 2], [300, 250], [500, 100]), at([0, 250, 1], [100, 120, 2], [300, 450], [500, 200])], [[-1, -1, 234, 500], [-1, -1, 0, 400]]);
same("the same unit is only said once", [plan.ofSame("19 GB", "100 GB"), plan.ofSame("812 GB", "2 TB"), plan.ofSame("1.2 TB", "2 TB")], ["100", "2 TB", "2"]);

console.log(`  ${done - failed} of ${done} checks on miracle/drive-plan.js passed`);
process.exit(failed ? 1 : 0);
