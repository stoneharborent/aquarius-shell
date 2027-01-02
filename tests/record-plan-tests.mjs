// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/record-plan.js, actually run: is the camera where it should be?
// =============================================================================
// A video that is black at an edge, or has the camera half outside, is only
// noticed after an hour of recording. The numbers for the classic layout are
// the ones Record gives. Run it with:  node tests/record-plan-tests.mjs
// =============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "miracle/record-plan.js"), "utf8").replace(/^\.pragma library$/m, "");
const plans = vm.createContext({});
vm.runInContext(source, plans, { filename: "miracle/record-plan.js" });

let failed = 0, done = 0;
function check(what, good, found) {
    done++;
    if (!good) {
        failed++;
        console.log(`  FAIL ${what}: got ${JSON.stringify(found)}`);
    }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const hd = { width: 1920, height: 1080 };
const classic = plans.plan(hd, "classic").camera;
check("classic is where Record puts it", same([classic.x, classic.y, classic.width, classic.height, classic.radius], [1460, 805, 422, 237, 21]), classic);
const bubble = plans.plan(hd, "bubble").camera;
check("a bubble is round", bubble.width === bubble.height && bubble.radius === bubble.height / 2, bubble);
check("without a camera nothing changes", same(plans.plan(hd, "").canvas, hd) && plans.plan(hd, "").camera === null, plans.plan(hd, ""));
check("a layout nobody knows is no camera", plans.plan(hd, "sideways").camera === null, plans.plan(hd, "sideways"));

const sizes = [hd, { width: 2408, height: 1506 }, { width: 3024, height: 1964 }, { width: 801, height: 451 }, { width: 400, height: 1200 }, { width: 5120, height: 1440 }];
for (const size of sizes)
    for (const { id, tall } of plans.LAYOUTS)
        for (const pan of [0, 0.5, 1]) {
            const what = `${id} of ${size.width} x ${size.height}, pan ${pan}`;
            const { canvas, screen, camera } = plans.plan(size, id, pan);
            check(`${what}: even sizes`, canvas.width % 2 === 0 && canvas.height % 2 === 0, canvas);
            check(`${what}: the right way up`, !tall || Math.abs(canvas.height / canvas.width - 16 / 9) < 0.01, canvas);
            check(`${what}: the camera is all in it`, camera.x >= 0 && camera.y >= 0 && camera.x + camera.width <= canvas.width && camera.y + camera.height <= canvas.height && camera.width > 0 && camera.height > 0, camera);
            const shape = screen.width / screen.height / (size.width / size.height);
            check(`${what}: the screen isn't stretched`, Math.abs(shape - 1) < 0.02, screen);
            // Everything the camera leaves free belongs to the screen. "Whole"
            // may have black beside a part that is taller than it is wide.
            const right = id === "beside" ? camera.x : canvas.width;
            const top = tall ? camera.height : 0;
            if (id !== "whole" || size.height < size.width)
                check(`${what}: nothing stays black`, screen.x <= 1 && screen.y <= top + 1 && screen.x + screen.width >= right - 1 && screen.y + screen.height >= canvas.height - 1, { screen, camera, canvas });
        }

console.log(failed ? `${failed} of ${done} went wrong` : `all ${done} right`);
process.exit(failed ? 1 : 0);
