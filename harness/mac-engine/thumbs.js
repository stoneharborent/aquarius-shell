// Throwaway: the same through our own helper's way, and twice at once for one file.
import GLib from "gi://GLib";
import System from "system";
import { pictureOf, typeOf } from "../../apps/pictures.js";
const [what, seconds, ...clips] = System.programArgs, loop = new GLib.MainLoop(null, false);
const until = Date.now() + Number(seconds) * 1000, ends = new Map(), count = key => ends.set(key, (ends.get(key) ?? 0) + 1);
let number = 0;
async function single(line) {
    while (Date.now() < until) {
        const n = number++, from = clips[n % clips.length];
        try {
            const picture = await pictureOf({ from, type: typeOf(from), when: 1700000000 + n });
            count(picture ? "a picture" : "nothing, without an error");
        } catch (error) {
            count(`${error.constructor?.name} ${error.message}`);
        }
    }
}
// As when a clip is exported and its time is set right after: two askings, the second while the first is on its way.
async function twice() {
    while (Date.now() < until) {
        const n = number++, from = clips[n % clips.length], type = typeOf(from), when = 1700000000 + 10 * n;
        const ask = async (at, name) => {
            try {
                return await pictureOf({ from, type, when: at }) ? `${name}: picture` : `${name}: nothing`;
            } catch (error) {
                return `${name}: ${error.message}`;
            }
        };
        const first = ask(when, "first");
        await new Promise(done => GLib.timeout_add(GLib.PRIORITY_DEFAULT, n * 7 % 60, () => (done(), GLib.SOURCE_REMOVE)));
        const second = ask(when + 5, "second");
        count(`${await first}, ${await second}`);
    }
}
const all = what === "twice" ? [twice()] : [1, 2, 3, 4].map(single);
Promise.all(all).then(() => {
    print(`  ${what}: ${number} askings`);
    for (const [key, many] of ends)
        print(`     ${many} times ${key}`);
}).catch(error => print(`  ${what} fell: ${error.message}\n${error.stack}`)).finally(() => loop.quit());
loop.runAsync();
