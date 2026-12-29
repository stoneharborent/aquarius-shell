// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pretend-cloud.mjs: a Miracle Drive without an account, to try Files with
// =============================================================================
// Miracle Drive has a service that runs on every computer (aquarius-sync). This one
// gives the same answers to everything that Files asks, but there is no server behind
// it: what is "only in Miracle Drive" lies in a folder of its own, and when somebody
// wants it here, it is copied from there. What a person does in the folder itself it
// notices when it is asked something, and follows, as the real one does.
//
//   const cloud = await PretendCloud.start({ root, runtime, store });
//   cloud.put("Films/Moon rise.mov", { text: "moon", here: false });
//   cloud.holding = true;              what is wanted now waits, see arrive()
//   cloud.before = async item => {};   somebody changes something at this very moment
//   cloud.signedIn = false;            nobody is signed in. Then see nearby, people and decide()
//   cloud.trash = null;                its disk has no Trash
// =============================================================================
import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { basename, dirname, extname, join, parse, relative, sep } from "node:path";

// A player wants to know what it gets.
const TYPES = { ".mov": "video/quicktime", ".mp4": "video/mp4", ".webm": "video/webm", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".jpg": "image/jpeg", ".png": "image/png", ".txt": "text/plain", ".pdf": "application/pdf" };
const plain = text => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
class Refusal extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

export class PretendCloud {
    items = new Map();                  // id: { id, parent, name, folder, size, changed, version, kept, ino, done, mark }
    asked = [];                         // what it was asked for, except about folders: [what, body]
    holding = false;
    isSignedIn = true;
    connected = true;
    noRoom = null;
    mustChoose = false;
    trash = join(process.env.XDG_DATA_HOME ?? "", "Trash");
    disk = { size: 1e6, others: 3e5, keep: 5e4 };     // how large it is, what else is on it, and what stays empty
    drives = [];                        // that are plugged in, as GET /external says it
    // For somebody who has to sign in first: the Drives at home and elsewhere, one that doesn't
    // answer, one that is too old for codes, who has an account, what this computer has asked
    // for, and on the owner's computer who else asks.
    nearby = [{ name: "aquarius", server: "http://192.168.1.20:8787" }];
    elsewhere = [];
    away = "";
    old = "";
    people = { "you@example.com": "a-good-password" };
    email = "you@example.com";
    device = "Neo";
    ask = null;
    asks = [];
    streamed = 0;                       // how many bytes were read of what isn't here
    before = async _item => {};         // right before the bytes of a file are sent
    token = randomBytes(12).toString("hex");
    lines = new Set();

    static async start({ root, runtime, store, ...more }) {
        const cloud = Object.assign(new PretendCloud(), { root, runtime, store, ...more });
        for (const folder of [root, runtime, store])
            fs.mkdirSync(folder, { recursive: true });
        await cloud.open();
        return cloud;
    }
    async open() {
        this.server = http.createServer((request, answer) => this.hear(request, answer).catch(error => this.answer(answer, error.status ?? 500, { error: error.message })));
        await new Promise(done => this.server.listen(0, "127.0.0.1", done));
        this.url = `http://127.0.0.1:${this.server.address().port}`;
        const card = join(this.runtime, "control.json");
        this.signedIn = this.isSignedIn;
        fs.writeFileSync(`${card}.tmp`, JSON.stringify({ url: this.url, token: this.token, pid: process.pid }), { mode: 0o600 });
        fs.renameSync(`${card}.tmp`, card);
    }
    // Whether somebody is signed in can also be seen while the service isn't running.
    get signedIn() {
        return this.isSignedIn;
    }
    set signedIn(isIn) {
        this.isSignedIn = isIn;
        const member = join(this.runtime, "session.json");
        if (isIn)
            fs.writeFileSync(member, "{}", { mode: 0o600 });
        else
            fs.rmSync(member, { force: true });
    }
    // Like a service that is stopped, and perhaps started again with open().
    async close() {
        this.lines.forEach(line => line.end());
        this.lines.clear();
        await new Promise(done => {
            this.server.close(done);
            this.server.closeAllConnections();
        });
    }

    // --- what is in it ------------------------------------------------------------------------
    children(parent) {
        return [...this.items.values()].filter(one => one.parent === parent);
    }
    // The item itself and everything in it.
    all(item) {
        return [item, ...item.folder ? this.children(item.id).flatMap(one => this.all(one)) : []];
    }
    pathOf(item) {
        return join(item.parent ? this.pathOf(this.items.get(item.parent)) : this.root, item.name);
    }
    at(path) {
        const words = relative(this.root, path).split(sep);
        let item = null;
        for (const word of words)
            if (!(item = this.children(item?.id ?? null).find(one => one.name === word)))
                return null;
        return item;
    }
    named(path) {
        return this.at(join(this.root, path));
    }
    // The same after it has looked at the folder. And what lies in one: what isn't here has a "~".
    has(path) {
        this.follow();
        return this.named(path);
    }
    holds(path) {
        const folder = this.has(path);
        return folder && this.all(folder).slice(1).map(one => `${one.ino === null ? "~" : ""}${relative(this.pathOf(folder), this.pathOf(one))}`).sort();
    }
    // What came of some work, how many bytes it read, and what it asked for.
    async cost(work) {
        const before = this.streamed;
        this.asked.length = 0;
        return [await work(), this.streamed - before, this.asked.filter(([what]) => what !== "POST /link")];
    }
    add(parent, name, more) {
        const item = { id: randomUUID(), parent: parent?.id ?? null, name, folder: true, size: 0, changed: Date.now(), version: null, kept: false, ino: null, done: 0, ...more };
        this.items.set(item.id, item);
        return item;
    }
    // A file, and the folders that it needs. `here`: it lies on this computer too.
    put(path, { text = "x", from, here = true, day = "2026-12-22T06:12:40Z", mark } = {}) {
        const words = path.split("/"), name = words.pop();
        let folder = null;
        for (const word of words) {
            folder = this.children(folder?.id ?? null).find(one => one.name === word) ?? this.add(folder, word, { kept: here });
            if (here)
                this.make(folder);
        }
        const item = this.add(folder, name, { folder: false, version: randomUUID(), changed: Date.parse(day), kept: here, mark });
        if (from)
            fs.copyFileSync(from, join(this.store, item.id));
        else
            fs.writeFileSync(join(this.store, item.id), text);
        item.size = fs.statSync(join(this.store, item.id)).size;
        if (here)
            this.arrive(path);
        return item;
    }
    make(folder) {
        fs.mkdirSync(this.pathOf(folder), { recursive: true });
        for (let one = folder; one; one = this.items.get(one.parent))
            one.ino = fs.statSync(this.pathOf(one)).ino;
    }
    // Everything of this that is wanted here comes now.
    arrive(path) {
        for (const one of this.all(this.named(path)).filter(one => one.ino === null && (one.folder || one.kept))) {
            const parent = one.folder ? one : this.items.get(one.parent);
            if (parent)
                this.make(parent);
            if (one.folder)
                continue;
            const half = join(this.store, "half"), to = this.pathOf(one);
            fs.copyFileSync(join(this.store, one.id), half);
            fs.utimesSync(half, new Date(one.changed), new Date(one.changed));
            fs.cpSync(half, `${to}.half`, { preserveTimestamps: true });
            fs.renameSync(`${to}.half`, to);
            Object.assign(one, { ino: fs.statSync(to).ino, done: 0 });
        }
    }
    leave(item) {
        for (const one of this.all(item).reverse()) {
            one.kept = false;
            if (one.ino === null)
                continue;
            one.ino = null;
            if (!one.folder)
                fs.rmSync(this.pathOf(one));
            else if (fs.readdirSync(this.pathOf(one)).length === 0)
                fs.rmdirSync(this.pathOf(one));
            else
                one.ino = fs.statSync(this.pathOf(one)).ino;
        }
    }
    drop(item) {
        this.all(item).forEach(one => this.items.delete(one.id));
    }
    // Into the Trash of the home folder, that can be on another disk. Gives where it is then.
    bin(path) {
        const [files, info] = ["files", "info"].map(name => join(this.trash, name)), { name, ext } = parse(path);
        [files, info].forEach(folder => fs.mkdirSync(folder, { recursive: true, mode: 0o700 }));
        const now = new Date(), here = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
        let as = basename(path);
        for (let n = 2; fs.existsSync(join(info, `${as}.trashinfo`)); n++)
            as = `${name}.${n}${ext}`;
        fs.writeFileSync(join(info, `${as}.trashinfo`), `[Trash Info]\nPath=${path.split("/").map(encodeURIComponent).join("/")}\nDeletionDate=${here}\n`);
        fs.cpSync(path, join(files, as), { recursive: true, preserveTimestamps: true, verbatimSymlinks: true });
        fs.rmSync(path, { recursive: true });
        return { path, to: join(files, as) };
    }
    // Everything that lies in a folder now. Files may be moving something just then: so once more.
    lying(folder, tries = 20) {
        const found = new Map();
        const walk = folder => {
            for (const one of fs.readdirSync(folder, { withFileTypes: true })) {
                if (one.name.startsWith(".") || one.name.endsWith(".half"))
                    continue;
                const path = join(folder, one.name);
                found.set(fs.lstatSync(path).ino, path);
                if (one.isDirectory())
                    walk(path);
            }
        };
        try {
            walk(folder);
            return found;
        } catch (error) {
            if (error.code !== "ENOENT" || tries === 0)
                throw error;
            return this.lying(folder, tries - 1);
        }
    }
    // What somebody did in the folder itself: new things, new names, other places, and what is gone.
    follow() {
        const found = this.lying(this.root), now = Date.now();
        // The main folders belong to all devices. One that is only gone here comes back a moment later, with all that
        // was in it. And in another folder it is a new one, so then it comes back too.
        const lost = new Map();
        for (const main of this.children(null).filter(one => one.folder && one.ino !== null)) {
            const at = found.get(main.ino);
            if (at && dirname(at) === this.root) {
                delete main.lost;
                continue;
            }
            main.lost ??= now;
            lost.set(main, this.all(main).filter(one => one.ino !== null && (!found.has(one.ino) || at && `${found.get(one.ino)}/`.startsWith(`${at}/`))));
        }
        const away = new Set([...lost.values()].flat());
        const known = new Map([...this.items.values()].filter(one => one.ino !== null && !away.has(one)).map(one => [one.ino, one]));
        for (const [ino, path] of found) {
            const parent = dirname(path) === this.root ? null : this.at(dirname(path)), info = fs.statSync(path, { throwIfNoEntry: false }), item = known.get(ino);
            if (!info)
                continue;               // gone since: that is for the next time
            if (item && this.items.has(item.id)) {
                Object.assign(item, { parent: parent?.id ?? null, name: basename(path) });
            } else {
                const other = this.at(path), about = { folder: info.isDirectory(), size: info.isDirectory() ? 0 : info.size, changed: Math.floor(info.mtimeMs), version: info.isDirectory() ? null : randomUUID(), kept: true, ino };
                const one = other ? Object.assign(other, about) : this.add(parent, basename(path), about);
                if (!one.folder && fs.existsSync(path))
                    fs.copyFileSync(path, join(this.store, one.id));
            }
        }
        const empty = new Set([...this.items.values()].filter(one => one.folder && !one.kept && this.children(one.id).length === 0));
        for (const one of [...this.items.values()].reverse()) {
            if (one.ino === null || found.has(one.ino) || away.has(one))
                continue;
            // What isn't on this computer nobody has thrown away, and the folder stays for that. And one that was only
            // here for what was in it can have left by itself.
            one.ino = null;
            if (!one.folder || this.children(one.id).length === 0 && !empty.has(one))
                this.items.delete(one.id);
        }
        for (const [main, all] of lost) {
            if (!found.has(main.ino) && now - main.lost < 1000)
                continue;               // it may hear in a moment what that means
            all.forEach(one => one.ino = null);
            delete main.lost;
            this.make(main);
            this.arrive(main.name);
        }
    }

    // --- what it says --------------------------------------------------------------------------------
    markOf(item) {
        if (item.mark)
            return item.mark;
        if (!item.folder)
            return item.ino !== null ? null : item.kept ? { state: this.noRoom ? "noRoom" : "coming", doneBytes: item.done, totalBytes: item.size } : { state: "away" };
        const files = this.all(item).filter(one => !one.folder), far = files.filter(one => one.ino === null), coming = far.filter(one => one.kept);
        const sum = (some, what) => some.reduce((all, one) => all + one[what], 0);
        if (coming.length > 0) {
            const totalBytes = sum(files, "size") - sum(far.filter(one => !one.kept), "size");
            return { state: this.noRoom ? "noRoom" : "coming", files: coming.length, doneBytes: totalBytes - sum(coming, "size") + sum(coming, "done"), totalBytes };
        }
        return item.ino === null ? { state: "away" } : far.length > 0 ? { state: "partly", files: far.length, totalBytes: sum(far, "size") } : null;
    }
    view(item) {
        return { id: item.id, parentId: item.parent, kind: item.folder ? "folder" : "file", name: item.name, sizeBytes: item.size, path: this.pathOf(item), isKept: item.kept,
            state: item.ino !== null ? "synced" : item.kept ? "missing" : "away", modifiedMs: item.ino !== null ? item.changed : null, changedMs: item.changed, versionId: item.version };
    }
    look(path, id) {
        const own = !path && !id, real = path && fs.existsSync(path) ? fs.realpathSync(path) : path;
        const item = own ? null : id ? this.items.get(id) : this.at(real);
        if (path && path !== this.root && real !== this.root && !real.startsWith(`${this.root}/`))
            return { isInside: false };
        const isRoot = own || real === this.root, folder = isRoot ? this.root : item && this.pathOf(item);
        if (!isRoot && !item?.folder)
            throw new Refusal(404, "That folder is gone.");
        const inside = this.children(item?.id ?? null), marks = {}, away = [];
        for (const one of inside) {
            const mark = this.markOf(one), files = this.all(one).filter(each => !each.folder);
            if (one.ino === null)
                away.push({ id: one.id, name: one.name, path: join(path ?? folder, one.name), kind: one.folder ? "folder" : "file", ...one.folder && { files: files.length },
                    sizeBytes: files.reduce((all, each) => all + each.size, 0), changedMs: one.changed, versionId: one.version, mark: mark ?? { state: "away" } });
            else if (mark)
                marks[one.name] = mark;
        }
        const all = inside.flatMap(one => this.all(one)), files = all.filter(one => !one.folder), amount = some => ({ files: some.length, bytes: some.reduce((all, one) => all + one.size, 0) });
        const kept = new Set((item ? [item, ...all] : all).map(one => one.kept));
        return { isInside: true, id: item?.id ?? null, path: path ?? folder, isHere: fs.existsSync(folder), kept: kept.size > 1 ? "some" : kept.has(false) ? "none" : "all", total: amount(files), notHere: amount(files.filter(one => one.ino === null)), marks, away };
    }
    status() {
        const coming = [...this.items.values()].filter(one => !one.folder && one.ino === null && one.kept);
        const amount = { files: coming.length, bytes: coming.reduce((all, one) => all + one.size - one.done, 0) };
        return { signedIn: this.signedIn, email: this.email, ask: this.ask, asks: this.asks, state: !this.connected ? "offline" : coming.length > 0 ? "syncing" : "up to date", root: this.root, connected: this.connected, mustSignIn: false,
            location: { path: this.root, defaultPath: this.root, isDefault: true, available: true, drive: null, missing: null }, move: null, waitingToSettle: 0, uploading: [], toSend: null,
            downloading: coming.length > 0 && !this.noRoom ? { ...amount, now: [] } : null, noRoom: this.noRoom && amount, leaving: null, mustChoose: this.mustChoose, server: "http://192.168.1.20:8787", device: this.device, ...this.says };
    }
    signIn(email, device, choose) {
        // Whoever is only signed in again has chosen long ago, and in an empty Drive there is nothing to choose from.
        Object.assign(this, { mustChoose: this.signedIn ? this.mustChoose : choose === true && this.items.size > 0, signedIn: true, email, device: device ?? this.device, ask: null, says: { ...this.says, mustSignIn: false } });
    }
    // What somebody says on a phone to the question of this computer.
    decide(yes, by = "you@example.com") {
        if (yes)
            this.signIn(this.ask.email ?? by, this.asking.name, this.asking.choose);
        else
            this.ask.state = "no";
        this.changed();
    }
    // What there is to choose from, and what this one is shown by.
    choice() {
        const items = this.children(null).filter(one => one.folder).sort((one, other) => one.name < other.name ? -1 : 1).map(one => {
            const files = this.all(one).filter(each => !each.folder), sum = some => some.reduce((all, each) => all + each.size, 0), kept = files.filter(each => each.kept);
            return { id: one.id, name: one.name, kind: "folder", files: files.length, bytes: sum(files), bytesHere: files.reduce((all, each) => all + (each.ino !== null ? each.size : each.done), 0), bytesKept: sum(kept),
                kept: kept.length === files.length ? "all" : kept.length > 0 ? "some" : "none", isKept: one.kept, disk: one.disk ?? null };
        });
        const { size, others, keep } = this.disk;
        return { mustChoose: this.mustChoose, isListed: this.isListed ?? true, keepsNew: false, room: { totalBytes: size, freeBytes: size - others - items.filter(one => one.disk === null).reduce((all, one) => all + one.bytesHere, 0), reserveBytes: keep }, items };
    }
    cover(folder) {
        const [item] = this.all(folder).filter(one => /\.(mov|mp4|jpg|png)$/i.test(one.name)).sort((one, other) => (other.ino !== null) - (one.ino !== null) || other.changed - one.changed);
        return { item: item ? this.view(item) : null };
    }
    tell(what, data = {}) {
        this.lines.forEach(line => line.write(`event: ${what}\ndata: ${JSON.stringify(data)}\n\n`));
    }
    // Something is different, for example after put(), arrive() or a mark of its own.
    changed() {
        this.tell("status", this.status());
        this.tell("changed");
    }

    // --- what it is asked ----------------------------------------------------------------------------
    answer(answer, status, data) {
        answer.writeHead(status, { "content-type": "application/json" });
        answer.end(JSON.stringify(data));
    }
    async hear(request, answer) {
        const url = new URL(request.url, this.url), what = `${request.method} ${url.pathname}`, ask = name => url.searchParams.get(name);
        if (url.pathname.startsWith("/stream/"))
            return this.stream(request, answer, this.items.get(url.pathname.split("/")[2]));
        if (request.headers.authorization !== `Bearer ${this.token}`)
            throw new Refusal(401, "Who are you?");
        let text = "";
        for await (const some of request)
            text += some;
        const body = text ? JSON.parse(text) : {};
        if (!["GET /folder", "GET /items", "GET /events", "GET /status", "GET /choice", "GET /cover", "GET /external", "GET /nearby"].includes(what))
            this.asked.push([what, request.method === "GET" ? Object.fromEntries(url.searchParams) : body]);
        if (what === "GET /events") {
            answer.writeHead(200, { "content-type": "text/event-stream" });
            answer.write(`event: status\ndata: ${JSON.stringify(this.status())}\n\n`);
            this.lines.add(answer);
            request.on("close", () => this.lines.delete(answer));
            return;
        }
        if (!this.signedIn && !["GET /status", "GET /nearby", "POST /login", "POST /ask", "POST /ask/stop"].includes(what))
            throw new Refusal(409, "Nobody is signed in.");
        this.follow();
        const one = id => this.items.get(id) ?? (() => {
            throw new Refusal(404, "That item is gone.");
        })();
        const isTaken = (parent, name, but) => this.children(parent).some(each => each.id !== but && each.name === name);
        const does = {
            "GET /status": () => this.status(),
            "GET /items": () => this.children(ask("parent")).map(each => this.view(each)),
            "GET /item": () => ({ item: this.view(one(ask("id"))) }),
            "GET /folder": () => this.look(ask("path"), ask("id")),
            "GET /search": () => (ask("under") ? this.all(one(ask("under"))).slice(1) : [...this.items.values()]).filter(each => plain(each.name).includes(plain(ask("q")))).map(each => this.view(each)),
            "GET /about": () => {
                if (!this.connected)
                    throw new Refusal(503, "Your Drive server doesn't answer right now.");
                const item = ask("path") ? this.at(ask("path")) : one(ask("id"));
                return { added: { at: new Date(item.changed).toISOString(), device: item.device ?? "Phone" }, changed: null };
            },
            "POST /keep": () => {
                for (const item of [...(body.ids ?? []).map(one), ...(body.paths ?? []).map(path => this.at(path))]) {
                    if (body.keep === false)
                        this.leave(item);
                    else
                        this.all(item).forEach(each => each.kept = body.keep === true || each.ino !== null);
                    if (body.keep === true && !this.holding && !this.noRoom)
                        this.arrive(relative(this.root, this.pathOf(item)));
                }
                return { leaving: null, stays: this.stays ?? [] };
            },
            "GET /choice": () => this.choice(),
            "GET /cover": () => this.cover(one(ask("id"))),
            "POST /choice": () => {
                for (const item of this.children(null)) {
                    const keep = body.everything === true || body.keep.includes(item.id);
                    this.all(item).forEach(each => each.kept = keep);
                    if (keep && !this.holding)
                        this.arrive(item.name);
                }
                this.mustChoose = false;
                return { leaving: null, stays: this.stays ?? [] };
            },
            "GET /external": () => this.drives,
            "POST /location/check": () => {
                if (!this.plan)
                    throw new Refusal(400, "There isn't enough space there: Aquarius Drive needs 46 GB and 12 GB is free.");
                this.picked = body.path;
                return this.plan;
            },
            // The place that was picked, and not the folder that will be made there.
            "POST /location/change": () => {
                if (body.path !== this.picked)
                    throw new Refusal(400, "That folder isn't there any more.");
                return this.status();
            },
            "POST /location/cancel": () => this.status(),
            "POST /logout": () => {
                this.signedIn = false;
                return { ok: true };
            },
            "GET /nearby": () => ask("at") ? [...this.nearby, ...this.elsewhere].filter(one => one.server !== this.away && one.server.includes(ask("at"))).slice(0, 1) : this.nearby,
            "POST /login": () => {
                if (body.server === this.away)
                    throw new Refusal(502, `The Drive at ${body.server} doesn't answer. Is its computer on, and in the same network?`);
                if (this.people[body.email] !== body.password)
                    throw new Refusal(401, "Wrong email or password.");
                this.signIn(body.email, body.name, body.choose);
                return this.status();
            },
            "POST /ask": async () => {
                if (body.server === this.old)
                    throw new Refusal(501, "This Drive can't be asked yet, because its server needs an update. Sign in with your email and password.");
                if (body.server === this.away)
                    throw new Refusal(502, `The Drive at ${body.server} doesn't answer. Is its computer on, and in the same network?`);
                if (this.crowded)
                    throw new Refusal(429, "Too many are asking this Drive already. Try again in a few minutes.");
                if (body.account && body.account.email in this.people)
                    throw new Refusal(409, `There is an account for ${body.account.email} already. Sign in with its password.`);
                // The question before that is over first, and everybody hears so.
                this.ask = null;
                this.changed();
                await new Promise(done => setTimeout(done, 200));
                this.asking = body;
                this.ask = { server: body.server, link: `${body.server}/in/${randomUUID()}`, email: body.account?.email ?? null, state: "waiting", expiresAt: new Date(Date.now() + 600000).toISOString(), why: null };
                return this.status();
            },
            "POST /ask/stop": () => {
                this.ask = null;
                return this.status();
            },
            "POST /asks/answer": () => {
                this.asks = this.asks.filter(one => one.id !== body.id);
                return this.status();
            },
            "POST /link": () => ({ url: `${this.url}/stream/${one(body.id).id}/${encodeURIComponent(one(body.id).name)}`, versionId: one(body.id).version }),
            "POST /rename": () => {
                const item = one(body.id), before = this.pathOf(item);
                if (isTaken(item.parent, body.name, item.id))
                    throw new Refusal(409, "A file with that name is already there.");
                item.name = body.name;
                if (item.ino !== null)
                    fs.renameSync(before, this.pathOf(item));
                return this.view(item);
            },
            "POST /move": () => {
                if (!body.newParentId)
                    throw new Refusal(400, "Folders of Miracle Drive can't be moved there.");
                for (const item of body.ids.map(one)) {
                    if (isTaken(body.newParentId, item.name, item.id))
                        throw new Refusal(409, "A file with that name is already there.");
                    const before = this.pathOf(item);
                    item.parent = body.newParentId;
                    if (item.ino !== null)
                        fs.renameSync(before, this.pathOf(item));
                }
                return { ok: true };
            },
            "POST /delete": () => {
                // Not in another version than the one that they have seen, and an emptied folder not with something in it.
                const filled = item => this.children(item.id).length > 0 || fs.existsSync(this.pathOf(item)) && fs.readdirSync(this.pathOf(item)).length > 0;
                const all = body.ids.map(id => this.items.get(id)).filter(Boolean), stays = all.filter(item => body.emptied ? filled(item) : body.seen && body.seen[item.id] !== item.version);
                const items = all.filter(item => !stays.includes(item)), trashed = this.trash && !body.emptied ? items.map(item => this.pathOf(item)).filter(path => fs.existsSync(path)).map(path => this.bin(path)) : [];
                for (const item of items) {
                    if (fs.existsSync(this.pathOf(item)))
                        this.leave(item);
                    this.drop(item);
                }
                return { keptAt: null, trashed, stays: stays.map(item => item.id) };
            },
            // For a file manager that can't do it itself. A moment later that is noticed as if it had.
            "POST /trash": () => {
                const trashed = [], stays = [];
                for (const path of body.paths) {
                    const why = !path.startsWith(`${this.root}/`) ? "notInside" : !fs.existsSync(path) ? "gone" : dirname(path) === this.root && this.at(path) ? "location" : !this.trash ? "noTrash" : this.busy === path ? "changed" : "";
                    if (why)
                        stays.push({ path, why, reason: `it is ${why}` });
                    else
                        trashed.push(this.bin(path));
                }
                return { trashed, stays };
            },
        }[what];
        if (!does)
            throw new Refusal(404, "Nobody knows that.");
        this.answer(answer, 200, await does());
        if (request.method === "POST" && what !== "POST /link")
            this.changed();
    }
    // The bytes of a file that isn't here, only those that are asked for.
    async stream(request, answer, item) {
        if (!this.connected)
            return this.answer(answer, 503, { error: "Your Drive server doesn't answer right now." });
        await this.before(item);
        const file = join(this.store, item.id), range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
        const start = range ? Number(range[1]) : 0, end = range?.[2] ? Math.min(Number(range[2]), item.size - 1) : item.size - 1;
        answer.writeHead(range ? 206 : 200, { "content-type": TYPES[extname(item.name).toLowerCase()] ?? "application/octet-stream", "accept-ranges": "bytes", "content-length": end - start + 1, ...range && { "content-range": `bytes ${start}-${end}/${item.size}` } });
        if (item.size === 0 || request.method === "HEAD")
            return answer.end();
        const bytes = fs.createReadStream(file, { start, end }).on("data", some => this.streamed += some.length).on("error", () => answer.destroy());
        answer.on("close", () => bytes.destroy());
        bytes.pipe(answer);
    }
}
