// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/sun.js, actually run: does the sun rise and set when it should?
// =============================================================================
// The desktop turns dark at sunset, so a wrong sign here would make it dark at
// breakfast. The places are chosen to catch that: both sides of the equator,
// both sides of Greenwich, and one town where the sun does not rise in winter.
//
// The expected times are what the general solar position formulas give for these
// days, within a few minutes. Run it with:  node tests/miracle-js-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "miracle/sun.js"), "utf8").replace(/^\.pragma library$/m, "");
const sun = vm.createContext({ Math, Number, String });
vm.runInContext(source, sun, { filename: "miracle/sun.js" });

let failed = 0;
function check(what, good, found) {
    if (!good) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}`);
    }
}

// The minutes of a day, in UTC, at which the sun comes up and goes down.
function changes(day, place) {
    const start = Date.parse(day + "T00:00Z");
    const out = [];
    let was = sun.isUp(sun.altitude(start, ...place));
    for (let minute = 1; minute < 1440; minute++) {
        const is = sun.isUp(sun.altitude(start + minute * 60000, ...place));
        if (is !== was)
            out.push([is ? "up" : "down", minute]);
        was = is;
    }
    return out;
}
function near(what, day, place, expected) {
    const found = changes(day, place);
    check(what, found.length === expected.length && found.every(([way, minute], i) => {
        const [h, m] = expected[i][1].split(":").map(Number);
        return way === expected[i][0] && Math.abs(minute - h * 60 - m) <= 4;
    }), found.map(([way, m]) => `${way} ${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`));
}

const LOS_ANGELES = [34.05, -118.24], LONDON = [51.51, -0.13], SYDNEY = [-33.87, 151.21], TROMSO = [69.65, 18.96];

// 8:07 in the evening and 5:42 in the morning, seven hours behind.
near("Los Angeles in June", "2026-06-21", LOS_ANGELES, [["down", "3:07"], ["up", "12:42"]]);
// 4:49 in the afternoon and 6:56 in the morning, eight hours behind.
near("Los Angeles in December", "2026-12-26", LOS_ANGELES, [["down", "0:49"], ["up", "14:56"]]);
near("London in June", "2026-06-21", LONDON, [["up", "3:43"], ["down", "20:22"]]);
near("Sydney in December", "2026-12-21", SYDNEY, [["down", "9:06"], ["up", "18:41"]]);
near("Tromsø in December: no sunrise", "2026-12-21", TROMSO, []);
near("Tromsø in June: no sunset", "2026-06-21", TROMSO, []);
check("Tromsø in June: light", sun.isUp(sun.altitude(Date.parse("2026-06-21T23:00Z"), ...TROMSO)));
check("Tromsø in December: dark", !sun.isUp(sun.altitude(Date.parse("2026-12-21T11:00Z"), ...TROMSO)));

check("night wallpaper once it is dark", sun.daylight(-6) === 0 && sun.daylight(-40) === 0);
check("day wallpaper once the sun is up", sun.daylight(3) === 1 && sun.daylight(60) === 1);
check("a fade in between", sun.daylight(-3) > 0 && sun.daylight(-3) < sun.daylight(0) && sun.daylight(0) < 1);

const table = "# comment\nUS\t+340308-1181434\tAmerica/Los_Angeles\tPacific\nAU\t-3352+15113\tAustralia/Sydney\n";
const la = sun.placeOf("America/Los_Angeles", table), sydney = sun.placeOf("Australia/Sydney", table);
check("a place with seconds", la && Math.abs(la[0] - 34.052) < .01 && Math.abs(la[1] + 118.243) < .01, la);
check("a place without seconds", sydney && Math.abs(sydney[0] + 33.867) < .01 && Math.abs(sydney[1] - 151.217) < .01, sydney);
check("an unknown time zone", sun.placeOf("Etc/UTC", table) === null && sun.placeOf("", "") === null);
check("the time zone's name", sun.zoneOf("/usr/share/zoneinfo/America/Los_Angeles\n") === "America/Los_Angeles",
    sun.zoneOf("/usr/share/zoneinfo/America/Los_Angeles\n"));
check("no time zone at all", sun.zoneOf("/etc/localtime\n") === "");
check("guessing by the clock", sun.guess(480)[1] === -120 && sun.guess(-60)[1] === 15);

console.log(failed ? `  ${failed} sun check(s) failed` : "  the sun is where it should be");
process.exit(failed ? 1 : 0);
