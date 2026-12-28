// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// checks.mjs: how the browser's tests look at things, and what they say at the end
// =============================================================================
let done = 0, failed = 0;

export const wait = time => new Promise(over => setTimeout(over, time));

// Looks again and again for a while, because everything takes a moment in a browser.
export async function sees(what, wanted, look, time = 5000) {
    done++;
    let found;
    for (const end = Date.now() + time; ; await wait(100)) {
        found = await look();
        if (JSON.stringify(found) === JSON.stringify(wanted))
            return;
        if (Date.now() > end)
            break;
    }
    fail(`${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
}
export function fail(text) {
    failed++;
    console.log(`  FAIL ${text}`);
}

// Our part must not have complained, except about what a test broke on purpose (`isMeant`).
export async function finish(ours, about, isMeant = () => false) {
    const wrong = (ours.firefox?.said ?? "").split("\n").filter(line => /MiracleOS:|\/\/miracle|miracle\.cfg/.test(line) && !isMeant(line));
    if (wrong.length > 0)
        fail(`something went wrong inside: ${wrong.slice(0, 5).join("\n")}`);
    console.log(`  ${done - failed} of ${done} checks on ${about} passed`);
    await ours.remove();
    process.exit(failed ? 1 : 0);
}
