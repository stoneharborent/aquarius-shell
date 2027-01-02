// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle/drive-door.js: does somebody get into their Drive, whatever comes in between?
// =============================================================================
// drive.js runs it as long as nobody is signed in. Behind it there is a pretended service
// (pretend-cloud.mjs), and somebody with a phone. Run it with:
//
//   node tests/drive-door-tests.mjs
//
// It needs gjs with libsoup, and dbus. LOUD=1 shows what they all say.
// =============================================================================
import fs from "node:fs";
import { join } from "node:path";

import { check, end, finish, hear, heard, home, program, start, tell } from "./files-try.mjs";
import { PretendCloud } from "./pretend-cloud.mjs";

const HELPER = "miracle/drive.js", runtime = process.env.AQUARIUS_SYNC_RUNTIME, still = time => new Promise(done => setTimeout(done, time));
process.env.MIRACLE_DRIVE_SOON = "300";
const now = async (fits, what) => (await hear(one => one.now && fits(one.now), what)).now;
const door = async (fits, what) => (await now(one => one.door && fits(one.door), what)).door;
const over = what => hear(one => one.done === what || one.wrong === what, `what came of ${what}`);
const asked = () => pretend.asked.splice(0);

const note = join(process.env.MIRACLE_TRY, "systemctl");
program("systemctl", `echo "$@" >> ${note}`);
program("hostnamectl", "echo 'Neo on the sofa'");

// --- the service isn't running yet -----------------------------------------------------------------------
start(HELPER);
const { state, door: first } = await now(() => true, "how it is");
check("nobody is signed in, and it looks for a Drive", [state, first], ["out", { drives: null, drive: null, canAsk: true, isStuck: false, code: "", ask: null }]);
check("it says so if the service doesn't start", (await door(one => one.isStuck, "that it is stuck")).drive, null);
check("it has tried", [...new Set(fs.readFileSync(note, "utf8").trim().split("\n"))], ["--user start aquarius-sync.service"]);
// Now somebody was signed in here before, and that is another matter.
fs.mkdirSync(runtime, { recursive: true });
fs.writeFileSync(join(runtime, "session.json"), "{}");
check("nobody has to sign in only because the service is missing", (await now(one => one.state !== "out", "that somebody is signed in")).state, "none");

const root = join(home, "Miracle Drive"), pretend = await PretendCloud.start({ root, runtime, store: join(process.env.MIRACLE_TRY, "store") });
const [aquarius] = pretend.nearby;
Object.assign(pretend, { signedIn: false, nearby: [] });
// It comes back as soon as it is there.
check("no Drive at home", await door(one => one.drives !== null, "that there is none"), { drives: [], drive: null, canAsk: true, isStuck: false, code: "", ask: null });
check("and nobody is asked for anything", asked(), []);

// --- a code for the phone ------------------------------------------------------------------------------------
Object.assign(pretend, { nearby: [aquarius], away: aquarius.server });
let one = await door(all => all.ask !== null, "that it doesn't answer");
check("the Drive at home is found by itself", [one.drives, one.drive], [[aquarius], aquarius]);
check("as long as it doesn't answer there is no code, and it says why", [one.code, one.ask.state, one.ask.email], ["", "away", null]);
asked();
heard.length = 0;
pretend.away = null;
one = await door(all => all.code !== "", "a code");
check("and asked, under the name that this computer has", asked(), [["POST /ask", { server: aquarius.server, name: "Neo on the sofa", choose: true }]]);
check("the code is where the phone says yes", [one.code, one.ask], [pretend.ask.link, { state: "waiting", email: null, why: null }]);
await still(600);
check("once is enough", asked(), []);

pretend.ask.state = "away";
pretend.changed();
check("the Drive doesn't answer right now, and the code stays", (await door(all => all.ask?.state === "away", "that it is away")).code, pretend.ask.link);
let before = pretend.ask.link;
await still(200);
pretend.ask.state = "over";
pretend.changed();
one = await door(all => all.code !== "" && all.code !== before, "a new code");
check("when a code is over there is another one", [asked().length, one.code], [1, pretend.ask.link]);

pretend.decide(false);
one = await door(all => all.ask?.state === "no", "that somebody said no");
await still(600);
check("after a no nobody is asked again by itself", [one.code, asked()], ["", []]);
heard.length = 0;
tell({ again: true });
one = await door(all => all.code !== "", "a code after the no");
check("only when somebody wants that", [asked().length, one.code], [1, pretend.ask.link]);

pretend.ask.state = "over";
Object.assign(pretend, { crowded: true });
pretend.changed();
one = await door(all => all.ask?.state === "failed", "that there is no new code");
check("when too many ask, it says that", [one.code, one.ask], ["", { state: "failed", email: null, why: "Too many are asking this Drive already. Try again in a few minutes." }]);
heard.length = 0;
tell({ again: true });
check("also when somebody tries once more", (await over("again")).code, 429);
pretend.crowded = false;
heard.length = 0;
tell({ again: true });
one = await door(all => all.code !== "", "a code after all");
check("and then there is one after all", [one.code, one.ask.state], [pretend.ask.link, "waiting"]);
asked();

await end();
heard.length = 0;
start(HELPER);
one = await door(all => all.drive !== null && all.code !== "", "the same code");
await still(500);
check("whoever comes back finds the same code", [one.code, asked()], [pretend.ask.link, []]);

pretend.put("Films/Dawn.mov", { text: "d".repeat(30000), here: false });
pretend.decide(true);
one = await now(all => all.items?.length === 1, "the folders");
check("a yes on the phone signs this computer in, and nothing comes by itself", [one.door, one.email, one.device, one.mustChoose, asked()], [undefined, "you@example.com", "Neo on the sofa", true, []]);

// --- email and password ------------------------------------------------------------------------------------------
heard.length = 0;
tell({ signOut: true });
await door(all => all.code !== "", "a code again");
asked();
heard.length = 0;
tell({ enter: { email: "you@example.com", password: "wrong" } });
check("a wrong password", await over("enter"), { wrong: "enter", why: "Wrong email or password.", code: 401 });
await still(300);
check("the phone can still be used", [heard.filter(all => all.now?.door?.code === ""), asked().map(([what]) => what)], [[], ["POST /login"]]);
tell({ enter: { email: "you@example.com", password: "a-good-password" } });
check("the right one", await over("enter"), { done: "enter" });
check("signs in, and nothing comes by itself", asked(), [["POST /login", { server: aquarius.server, email: "you@example.com", password: "a-good-password", name: "Neo on the sofa", choose: true }]]);
await now(all => all.items?.length === 1 && all.mustChoose && !all.door, "the folders");

// --- another Drive ---------------------------------------------------------------------------------------------------
const studio = { name: "studio", server: "http://192.168.1.30:8787" }, far = { name: "far-away", server: "https://drive.example.com" };
Object.assign(pretend, { nearby: [aquarius, studio], elsewhere: [far] });
heard.length = 0;
tell({ signOut: true });
one = await door(all => all.code !== "", "a code of the first one");
check("two at home, and it takes the first", [one.drives, one.drive], [[aquarius, studio], aquarius]);
heard.length = 0;
await still(200);
tell({ pick: studio.server });
one = await door(all => all.drive?.name === "studio" && all.code !== "", "a code of the other one");
check("the other one", [one.code.startsWith(studio.server), asked().at(-1)[1].server], [true, studio.server]);
tell({ find: "nowhere" });
check("nothing at that address", await over("find"), { wrong: "find", why: "There is no Miracle Drive at that address.", code: 404 });
await still(200);
tell({ find: "drive.example.com" });
check("one that isn't at home", await over("find"), { done: "find" });
one = await door(all => all.drive?.name === "far-away" && all.code !== "", "a code of that one");
heard.length = 0;
pretend.nearby = [aquarius];
tell({ look: true });
check("it stays on the list, whoever else comes and goes", (await door(() => true, "the list")).drives, [aquarius, far]);
await over("look");
heard.length = 0;
pretend.nearby = [studio];
tell({ look: "more" });
check("one that has just been switched on comes below the others, and nothing jumps", (await door(() => true, "the longer list")).drives, [aquarius, far, studio]);
await over("look");
pretend.nearby = [aquarius, studio];

pretend.old = studio.server;
await still(200);
heard.length = 0;
tell({ pick: studio.server });
one = await door(all => !all.canAsk, "that it can't be asked");
check("one that is too old for codes", [one.drive.name, one.code, one.ask], ["studio", "", null]);
pretend.away = studio.server;
tell({ enter: { email: "you@example.com", password: "a-good-password" } });
check("one that doesn't answer", await over("enter"), { wrong: "enter", why: `The Drive at ${studio.server} doesn't answer. Is its computer on, and in the same network?`, code: 502 });

// --- a new account ---------------------------------------------------------------------------------------------------------
Object.assign(pretend, { nearby: [aquarius], away: "", old: "" });
await still(200);
tell({ pick: aquarius.server });
await door(all => all.drive?.name === "aquarius" && all.code !== "", "a code");
asked();
tell({ join: { email: "you@example.com", password: "another-password" } });
check("somebody who has one already", (await over("join")).code, 409);
heard.length = 0;
asked();
tell({ join: { email: "jonah@example.com", password: "jonahs-password" } });
check("somebody new asks", await over("join"), { done: "join" });
one = await door(all => all.ask?.email, "that it waits");
check("with a code for the owner of the Drive", [asked(), one.ask, one.code], [[["POST /ask", { server: aquarius.server, name: "Neo on the sofa", account: { email: "jonah@example.com", password: "jonahs-password" }, choose: true }]],
    { state: "waiting", email: "jonah@example.com", why: null }, pretend.ask.link]);
await still(800);
check("no other code takes its place", asked(), []);
await end();
heard.length = 0;
start(HELPER);
one = await door(all => all.ask?.email && all.drive, "that it still waits");
check("also for whoever comes back later", [one.ask.email, one.drive, asked()], ["jonah@example.com", aquarius, []]);
pretend.decide(false);
await door(all => all.ask?.state === "no", "that the owner said no");
await still(500);
check("a no stays until somebody has read it", asked(), []);
tell({ leave: true });
one = await door(all => all.ask?.email === null && all.code !== "", "a code to sign in");
check("nobody wants the account any more", asked().map(([what]) => what), ["POST /ask/stop", "POST /ask"]);

pretend.drop(pretend.named("Films"));
heard.length = 0;
tell({ join: { email: "jonah@example.com", password: "jonahs-password" } });
await door(all => all.ask?.email, "that it waits again");
asked();
pretend.decide(true);
await now(all => all.email === "jonah@example.com" && all.mustChoose === false, "that Jonah is in");
check("with a yes Jonah is in, and there is nothing yet to choose from", asked(), []);

// --- the owner's computer ------------------------------------------------------------------------------------------------------
pretend.asks = [{ id: "42", device: { name: "Mia's laptop", platform: "linux" }, account: { email: "mia@example.com" }, askedAt: "2026-12-29T00:00:00Z", expiresAt: "2027-01-05T00:00:00Z" }];
pretend.changed();
check("who wants an account", (await now(all => all.asks?.length === 1, "who asks")).asks, [{ id: "42", email: "mia@example.com", device: "Mia's laptop" }]);
tell({ answer: "42", yes: true });
check("the answer is told", await over("answer"), { done: "answer" });
check("to the service", asked(), [["POST /asks/answer", { id: "42", yes: true }]]);
await now(all => all.asks?.length === 0, "that nobody asks any more");

// --- signed out by the Drive ------------------------------------------------------------------------------------------------------
pretend.says = { mustSignIn: true, server: studio.server };
pretend.elsewhere = [studio];
heard.length = 0;
pretend.changed();
one = await now(all => all.door?.code, "a code to come back");
check("it is about the Drive that this computer was signed in to", [one.state, one.email, one.door.drive, asked()[0][1].server], ["signIn", "jonah@example.com", studio, studio.server]);

await finish();
