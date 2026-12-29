// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// downloads.mjs: the files that came from the web, in the window
// =============================================================================
// What comes in right now has a card at the foot of the column, like a job in Files. And
// everything that ever came is in a list.
// =============================================================================
import { complain } from "../complain.mjs";
import { part } from "../parts.mjs";
import { Layer } from "./layer.mjs";
import { put } from "./pieces.mjs";
import { clockText, dayText, leftText, sizeText } from "./words.mjs";

const { Downloads } = part("resource://gre/modules/Downloads.sys.mjs");
const { FileUtils } = part("resource://gre/modules/FileUtils.sys.mjs");
const MANY = 100, CARDS = 3, STAYS = 15, LONG = 4000;
const DANGERS = { Malware: "It can harm your computer", PotentiallyUnwanted: "It may change things you don't expect", Uncommon: "Hardly anybody fetches this file, so nobody can say if it is safe", Insecure: "It came over a line that others can read and change" };

// How far it is, in a few words.
function progress({ state, done, size, left }) {
    const much = size > 0 ? `${sizeText(done)} of ${sizeText(size)}` : sizeText(done);
    return { runs: left > 0 ? leftText(left) : much, rests: `Paused at ${much}`, asks: "Look at it before you open it", failed: "It broke off", here: "It is here. Click to open it." }[state];
}
function facts(item) {
    const { state, done, size, left, host, at, one } = item, when = `${dayText(at)}, ${clockText(at)}`;
    const first = {
        runs: [size > 0 ? `${sizeText(done)} of ${sizeText(size)}` : sizeText(done), left > 0 && leftText(left)], rests: [progress(item)],
        here: [size > 0 && sizeText(size)], gone: ["Not where it was anymore"], stopped: ["Stopped"], failed: ["It broke off"], asks: [DANGERS[one.error?.reputationCheckVerdict] ?? DANGERS.Uncommon],
    }[state];
    return [...first, host, state !== "runs" && state !== "asks" && when].filter(word => word).join("  ·  ");
}
// Whoever turned to something else while a large one came in hears of it from the desktop.
export async function tellWhenHere() {
    const Alert = Components.Constructor("@mozilla.org/alert-notification;1", "nsIAlertNotification", "initWithObject"), alerts = Cc["@mozilla.org/alerts-service;1"].getService(Ci.nsIAlertsService);
    const began = new WeakMap(), list = await Downloads.getList(Downloads.PUBLIC);
    await list.addView({
        onDownloadAdded: one => one.stopped || began.set(one, Date.now()),
        onDownloadChanged(one) {
            if (!one.succeeded || !began.has(one))
                return;
            const took = Date.now() - began.get(one), file = new FileUtils.File(one.target.path);
            began.delete(one);
            if (took > LONG && !Services.focus.activeWindow)
                alerts.showAlert(new Alert({ title: "Your download is here", text: file.leafName, textClickable: true }), (subject, topic) => topic === "alertclickcallback" && file.reveal());
        },
    });
}

// Somebody can pull it from here into Files, or into a video program.
function carry(row, item) {
    row.addEventListener("dragstart", event => {
        const { one, state } = item();
        if (state !== "here") {
            event.preventDefault();
            return;
        }
        event.dataTransfer.mozSetDataAt("application/x-moz-file", new FileUtils.File(one.target.path), 0);
        event.dataTransfer.effectAllowed = "copyMove";
    });
}

// The cards.
export class Cards {
    constructor(frame) {
        const { pieces } = frame;
        Object.assign(this, { frame, since: Date.now(), closed: new WeakSet(), ages: new WeakMap() });
        this.element = pieces.make("div.our-jobs", { role: "group", "aria-label": "Downloads" });
    }
    draw() {
        const { frame, frame: { window, pieces, fetched }, closed, since } = this;
        if (!fetched)
            return;
        this.items = fetched.read(MANY).filter(({ one, state, at }) => +at >= since && !closed.has(one) && !["gone", "stopped"].includes(state)).slice(0, CARDS);
        pieces.fill(this.element, this.items, { id: ({ one }) => one, make: item => this.card(item), show: (card, item) => this.show(card, item) });
        // One that is done stays for a while when somebody is here to see it, and waits for who isn't.
        this.clock ??= this.items.some(({ state }) => state === "here") ? window.setInterval(() => {
            if (Services.focus.activeWindow !== window || this.element.matches(":hover"))
                return;
            for (const { one } of this.items.filter(({ state }) => state === "here")) {
                this.ages.set(one, (this.ages.get(one) ?? 0) + 1);
                if (this.ages.get(one) > STAYS)
                    closed.add(one);
            }
            window.clearInterval(this.clock);
            this.clock = null;
            frame.drawDownloads();
        }, 1000) : null;
    }
    card({ one }) {
        const { frame, frame: { pieces } } = this, item = () => this.items.find(item => item.one === one);
        const tool = (what, glyph, does) => pieces.button(`our-small.${what}`, "", event => {
            event.stopPropagation();
            does(item());
        }, pieces.glyph(glyph, 14));
        const close = what => {
            this.closed.add(what.one);
            if (what.state === "runs" || what.state === "rests")
                frame.fetched.stop(what);
            frame.drawDownloads();
        };
        const card = pieces.make("div.our-job", { tabindex: 0, role: "button", draggable: "true", click: () => this.use(item()), keydown: event => event.key === "Enter" && this.use(item()) },
            pieces.make("span.our-sign", {}, pieces.glyph("download", 18)), pieces.make("span.our-words"), pieces.make("span.our-about"), pieces.make("span.our-bar", {}, pieces.make("i.our-done")),
            pieces.make("span.our-tools", {}, tool("our-show", "folder", what => frame.fetched.show(what)), tool("our-again", "again", what => frame.fetched.again(what)), tool("our-shut", "cross", close)));
        carry(card, item);
        return card;
    }
    show(card, item) {
        const { pieces } = this.frame, [, words, about, bar, tools] = card.children, [show, again, shut] = tools.children, { state, name, part } = item;
        card.dataset.state = state;
        card.title = name;
        put(pieces.tell(card, name), { "aria-description": progress(item) });
        pieces.write(words, name);
        pieces.write(about, progress(item));
        card.style.setProperty("--part", part);
        bar.hidden = state !== "runs" && state !== "rests";
        show.hidden = state !== "here";
        again.hidden = state !== "rests" && state !== "failed";
        pieces.name(show, "Show it in Files", name);
        pieces.name(again, "Go on", name);
        pieces.name(shut, state === "runs" || state === "rests" ? "Stop" : "Close", name);
    }
    use(item) {
        const { fetched, layers } = this.frame;
        if (item.state === "here")
            fetched.open(item);
        else
            layers.show("downloads");
    }
}

// The list.
export class Saved extends Layer {
    constructor(frame) {
        const { pieces } = frame;
        super(frame, "Downloads", pieces.push("Open the folder", () => this.folder()));
        this.list = pieces.make("div.our-list");
        this.nothing = pieces.make("p.our-nothing", {}, "Nothing was fetched yet. What you save from the web stands here.");
        // The files stay where they are.
        this.clear = pieces.push("Clear this list", () => frame.fetched.clear());
        this.body.append(this.list, this.nothing, this.clear);
    }
    async folder() {
        new FileUtils.File(await Downloads.getPreferredDownloadsDirectory()).launch();
    }
    open() {
        const { fetched } = this.frame;
        fetched?.look(fetched.read(MANY)).catch(complain);
    }
    draw() {
        const { pieces, fetched } = this.frame;
        this.items = fetched?.read(MANY) ?? [];
        pieces.fill(this.list, this.items, { id: ({ one }) => one, make: item => this.row(item), show: (row, item) => this.show(row, item) });
        this.nothing.hidden = this.items.length > 0;
        this.clear.hidden = this.items.every(({ state }) => state === "runs" || state === "rests");
    }
    row({ one }) {
        const { frame, frame: { pieces } } = this, item = () => this.items.find(item => item.one === one), open = () => item().state === "here" && frame.fetched.open(item());
        const row = pieces.make("div.our-entry.our-file", { role: "button", tabindex: 0, draggable: "true", click: open, keydown: event => event.key === "Enter" && event.target === row && open() },
            pieces.make("span.our-sign"), pieces.make("span.our-two", {}, pieces.make("span.our-words"), pieces.make("span.our-words.our-about"), pieces.make("span.our-bar", {}, pieces.make("i.our-done"))), pieces.make("span.our-tools"));
        row.addEventListener("contextmenu", event => frame.pop(this.rows(item()), event));
        carry(row, item);
        return row;
    }
    // What can be done with it, and what is offered beside its name.
    does(item) {
        const { fetched } = this.frame, to = (text, name) => ({ text, does: () => fetched[name](item).catch(complain) });
        return {
            here: [{ text: "Show in Files", does: () => fetched.show(item) }], runs: [to("Pause", "rest"), to("Stop", "stop")], rests: [to("Go on", "again"), to("Stop", "stop")],
            gone: [to("Fetch it again", "again")], stopped: [to("Fetch it again", "again")], failed: [to("Try again", "again")], asks: [to("Keep it anyway", "allow"), to("Throw it away", "drop")],
        }[item.state];
    }
    rows(item) {
        const { fetched } = this.frame, isOver = !["runs", "rests", "asks"].includes(item.state);
        return [item.state === "here" ? { text: "Open", does: () => fetched.open(item) } : undefined, ...this.does(item), isOver ? null : undefined, isOver ? { text: "Take it off the list", does: () => fetched.drop(item) } : undefined];
    }
    show(row, item) {
        const { pieces } = this.frame, [sign, two, tools] = row.children, [words, about, bar] = two.children, { state, name, part } = item;
        if (row.dataset.state !== state) {
            row.dataset.state = state;
            sign.replaceChildren(pieces.glyph(state === "asks" ? "info" : item.sign, 18));
            tools.replaceChildren(...this.does(item).map(({ text, does }) => pieces.tell(pieces.push(text, event => {
                event.stopPropagation();
                does();
            }), text, name)));
        }
        put(pieces.tell(row, name), { title: item.one.target.path ?? null, "aria-description": facts(item) });
        pieces.write(words, name);
        pieces.write(about, facts(item));
        row.style.setProperty("--part", part);
        bar.hidden = state !== "runs" && state !== "rests";
    }
}
