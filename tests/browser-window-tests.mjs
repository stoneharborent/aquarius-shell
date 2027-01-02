// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Our own browser: its window, used with real keys and a real mouse
// =============================================================================
// Somebody opens pages, looks for one from yesterday, sets something for one site, fetches a
// file and goes into private. All of it is pressed and clicked, as on a real computer, and what
// is looked at is what stands in the window then. The desktop, the sites and the phone are
// pretend ones.
//
//   node tests/browser-window-tests.mjs /usr/lib64/firefox
// =============================================================================
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as r from "../apps/browser/records.mjs";
import { dayText } from "../apps/browser/window/words.mjs";
import { fail, finish, sees } from "./checks.mjs";
import { through } from "./firefox.mjs";
import { OurBrowser } from "./our-browser.mjs";
import { Device, PretendBox } from "./pretend-box.mjs";
import { PretendDesktop } from "./pretend-desktop.mjs";

const ours = new OurBrowser(), desktop = new PretendDesktop(ours, { "short-film": "Short film", family: "Family channel" });
let firefox;

// --- the sites and the phone --------------------------------------------------------------------------------
// The smallest PDF there is.
const PDF = (() => {
    const parts = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>"], places = [];
    let text = "%PDF-1.4\n";
    parts.forEach((part, at) => {
        places.push(text.length);
        text += `${at + 1} 0 obj${part}endobj\n`;
    });
    return `${text}xref\n0 4\n0000000000 65535 f \n${places.map(place => `${String(place).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 4/Root 1 0 R>>\nstartxref\n${text.length}\n%%EOF`;
})();
// And the smallest picture.
const PICTURE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const PAGES = {
    docs: '<p><a id="on" href="/lens?size=40&gclid=me">The lens</a></p><p><a id="own" href="/order" target="_blank">The order</a> <a id="written" onclick="fill(\'\')">Invoice</a> <a id="named" onclick="fill(\'about:blank#bank.example\')">Receipt</a></p><script>const fill = address => { const { document: one } = window.open(address); one.title = "bank.example"; one.body.append("Invoice"); };</script><p><a id="file" href="/clips.zip" download>The clips</a></p><p><button onclick="open(\'/order\', \'\', \'width=520,height=430\')">Order</button></p>',
    pushy: "<script>addEventListener('load', () => open('/offer'))</script>",
    // It wants to save something when somebody leaves, and it takes a while.
    budget: "<script>addEventListener('beforeunload', () => { const end = Date.now() + 2500; while (Date.now() < end); })</script>",
    addons: '<a href="/sheets.xpi">Add it</a>',
    news: `<link rel=icon href='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="8"/></svg>'>`,
};
// An add-on with a window that hangs from its button, and one of its own. As most of them, it doesn't say where its button goes.
const ADDON = {
    "manifest.json": JSON.stringify({ manifest_version: 2, name: "Call sheets", version: "1", browser_specific_settings: { gecko: { id: "sheets@example.com" } }, browser_action: { default_popup: "sheet.html" } }),
    "sheet.html": '<title>bank.example</title><button style="width: 240px; height: 120px">In a window of its own</button><script src="sheet.js"></script>',
    "sheet.js": 'document.querySelector("button").onclick = () => browser.windows.create({ type: "popup", url: "sheet.html", width: 480, height: 420 });',
};
// While it takes its time, the site of the tower answers only once somebody says `hurry()`.
let hurry = null;
const takeTime = () => new Promise(over => { hurry = over; });
let patience = null;
const sites = createServer(async (request, answer) => {
    const name = request.url.slice(1).replace(/\?.*/, "");
    if (name === "slow")
        return;
    if (name === "tower")
        await patience;
    const [kind, body] = { "clips.zip": ["application/zip", "clips"], "agreement.pdf": ["application/pdf", PDF], "sheets.xpi": ["application/x-xpinstall", "sheets"], "still.png": ["image/png", PICTURE] }[name] ?? ["text/html", `<title>${name}</title>${PAGES[name] ?? ""}`];
    answer.writeHead(200, { "Content-Type": kind, ...name === "tower" && { "Cache-Control": "no-store" } }).end(body);
});
await new Promise(ready => sites.listen(0, "127.0.0.1", ready));
const { port } = sites.address(), site = (name, host = "127.0.0.1") => `http://${host}:${port}/${name}`;
const HOSTS = ["www.lightjournal.example", "paypal.com.signin.example"];

const box = new PretendBox(), phone = new Device(box), FILM = crypto.randomUUID(), CHANNEL = crypto.randomUUID(), day = 86400000;
const page = (group, title, at) => ({ id: crypto.randomUUID(), group, url: site(title), title, seen: `2026-12-2${at}T10:00:00.000Z` });
const noon = back => new Date(new Date().setHours(12, 0, 0, 0) - back * day);
// { pages, others, favorites, history }, by their names.
const onPhone = async () => {
    await phone.sync();
    const { tabs, favorites } = r.sessionOf(phone.book);
    const pagesOf = id => tabs.filter(({ group }) => group === id).map(({ title }) => title);
    return { pages: pagesOf(FILM), others: pagesOf(CHANNEL), favorites: favorites.map(({ title }) => title), history: phone.book.all("History").map(({ fields }) => fields.title).sort() };
};

// The colors that the desktop writes down for its apps.
const DAY = { ink: "#14212A", ground: "#EDF3F5", pane: "#F3F7F9", chosen: "#4ED7C6", chosenInk: "#14212A" }, NIGHT = { ...DAY, ink: "#EAF1F4", ground: "#181F25", pane: "#1C262E" };
const paper = colors => writeFileSync(join(ours.place, "miracleos-look.json"), JSON.stringify(colors));
const look = colors => {
    paper(colors);
    return firefox.run(() => Services.obs.notifyObservers(null, "look-and-feel-changed"));
};

// --- the hands -------------------------------------------------------------------------------------------------
// On a Mac's keyboard Cmd does what Ctrl does elsewhere. The system sees to that.
const CMD = "\uE009", ALT = "\uE00A", SHIFT = "\uE008", TAB = "\uE004", ENTER = "\uE007", ESCAPE = "\uE00C", UP = "\uE013", DOWN = "\uE015", DELETE = "\uE017", F11 = "\uE03B";
const keys = actions => firefox.send("WebDriver:PerformActions", { actions: [{ type: "key", id: "keys", actions }] });
const down = value => ({ type: "keyDown", value }), up = value => ({ type: "keyUp", value });
// A finger stays on a key for a moment, and some things only happen when it lets go.
const press = (...all) => keys([...all.map(down), { type: "pause", duration: 60 }, ...all.toReversed().map(up)]);
const type = text => keys([...text].flatMap(letter => [down(letter), up(letter)]));
const mouse = (...actions) => firefox.send("WebDriver:PerformActions", { actions: [{ type: "pointer", id: "mouse", parameters: { pointerType: "mouse" }, actions }] });
const to = ([x, y], duration = 0) => ({ type: "pointerMove", x, y, duration });
// The middle of the first one with these words on it, as soon as it is there.
const spot = (selector, words = "") => firefox.run(async (selector, words) => {
    const find = () => [...document.querySelectorAll(selector)].find(one => one.checkVisibility({ visibilityProperty: true }) && [one.textContent, one.title, one.label].some(text => text?.includes(words)));
    for (let tries = 0; tries < 60 && !find(); tries++)
        await new Promise(over => setTimeout(over, 50));
    const one = find();
    if (!one)
        throw new Error(`There is no ${selector} ${words}. This is open: ${[...document.querySelectorAll("menupopup, panel, .our-layer, .our-question")].filter(one => one.checkVisibility() && one.state !== "closed").map(({ id, className, state }) => `${id || className} ${state ?? ""}`)}`);
    one.scrollIntoView({ block: "nearest" });
    const { x, y, width, height } = one.getBoundingClientRect();
    return [x + width / 2, y + height / 2].map(Math.round);
}, selector, words);
const click = async (selector, words, button = 0) => mouse(to(await spot(selector, words)), { type: "pointerDown", button }, { type: "pointerUp", button });
const point = async (selector, words) => mouse(to(await spot(selector, words)));
const hold = async (from, onto) => {
    const start = await spot(...from), end = await spot(...onto);
    await mouse(to(start), { type: "pointerDown", button: 0 }, to([start[0], (start[1] + end[1]) / 2 | 0], 60), to(end, 60), { type: "pause", duration: 60 });
};
const letGo = () => mouse({ type: "pointerUp", button: 0 });
const pull = async (from, onto) => {
    await hold(from, onto);
    await letGo();
};
// A picture out of the page in front. Without a screen it can't be pulled over to another app, so this is what Firefox has in
// its hands then: first nothing, and then all of this. `onto` is a part of our own window to let go of it on.
const pullOut = async (address, name, onto = null) => {
    const [app, isFile] = await firefox.run((address, name, bytes, onto) => {
        const dataTransfer = new DataTransfer(), send = (kind, target) => target.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer }));
        send("dragstart", gBrowser.selectedBrowser);
        const seen = Cc["@mozilla.org/image/tools;1"].getService(Ci.imgITools).decodeImageFromArrayBuffer(new Uint8Array(bytes).buffer, "image/png");
        Object.entries({ "text/x-moz-url": `${address}\n${name}`, "text/x-moz-url-data": address, "text/x-moz-url-desc": name, "application/x-moz-nativeimage": seen, "application/x-moz-file-promise-url": address, "application/x-moz-file-promise-dest-filename": name, "text/uri-list": address }).forEach(([type, what]) => dataTransfer.mozSetDataAt(type, what, 0));
        send("dragstart", gBrowser.selectedBrowser);
        if (onto)
            send("drop", document.querySelector(onto));
        return [dataTransfer.getData("text/x-moz-url").split("\n")[0], dataTransfer.types.includes("Files")];
    }, address, name, [...PICTURE], onto);
    return { file: fileURLToPath(app), isFile };
};
// Two fingers on a trackpad, to the LEFT or to the RIGHT as Firefox calls it: LEFT is back. Once it has understood
// that they go to the side, all of it happens here. It says whether there was a way, whether the arrow could be seen,
// and whether it had its color at once.
const swipe = where => firefox.run(where => {
    const box = document.getElementById("tabbrowser-tabbox"), { x, y, width, height } = box.getBoundingClientRect(), side = SimpleGestureEvent[`DIRECTION_${where}`];
    const send = (name, direction, delta) => windowUtils.sendSimpleGestureEvent(`MozSwipeGesture${name}`, x + width / 2, y + height / 2, direction, delta, 0);
    let ways = 0;
    box.addEventListener("MozSwipeGestureMayStart", event => { ways = event.allowedDirections; }, { capture: true, once: true });
    send("MayStart", side, 0);
    if (!(ways & side))
        return "no way";
    send("Start", 0, 0);
    send("Update", 0, where === "LEFT" ? 0.3 : -0.3);
    const arrow = document.querySelector("#historySwipeAnimationContainer > :not([collapsed]) > svg"), place = arrow?.getBoundingClientRect();
    arrow?.style.setProperty("pointer-events", "auto");
    const isSeen = place && arrow.contains(document.elementFromPoint(place.x + place.width / 2, place.y + place.height / 2));
    const inColor = arrow && [getComputedStyle(arrow.querySelector(".swipe-nav-icon-circle")).fill, getComputedStyle(document.documentElement).getPropertyValue("--our-chosen")].map(color => JSON.stringify(InspectorUtils.colorToRGBA(color)));
    send("", side, 0);
    send("End", 0, 0);
    return isSeen ? inColor[0] === inColor[1] ? "an arrow in color" : "an arrow" : "nothing to see";
}, where);
// The same on the page in front.
async function onFront(work, ...args) {
    await firefox.goTo(await firefox.run(() => ChromeUtils.importESModule("chrome://remote/content/shared/NavigableManager.sys.mjs").NavigableManager.getIdForBrowser(gBrowser.selectedBrowser)));
    return firefox.inPage(work, ...args);
}
async function clickOnPage(selector, button = 0) {
    const middle = await onFront(selector => {
        const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
        return [x + width / 2, y + height / 2].map(Math.round);
    }, selector);
    await firefox.send("Marionette:SetContext", { value: "content" });
    await mouse(to(middle), { type: "pointerDown", button }, { type: "pointerUp", button });
    await firefox.send("Marionette:SetContext", { value: "chrome" });
}
// A page hears of a shortcut first, so it takes a moment until the keys go somewhere else.
const keysAreIn = selector => firefox.run(async selector => {
    for (let tries = 0; tries < 200 && !document.activeElement?.closest(selector); tries++)
        await new Promise(over => setTimeout(over, 30));
    const { activeElement: one } = document;
    if (!one?.closest(selector))
        throw new Error(`Nobody can type in ${selector}. The keys go to ${one?.id || one?.className || one?.localName} in ${gBrowser.currentURI.spec}`);
}, selector);
const begin = async () => {
    await press(CMD, "t");
    await keysAreIn("#urlbar");
};
const past = async () => {
    await press(CMD, "h");
    await keysAreIn(".our-layer");
};
// Once around with the Tab key, from the field back to it. With Shift it goes the other way.
const FIELD = "the field";
const around = async (...shift) => {
    const way = [];
    await press(CMD, "l");
    await keysAreIn("#urlbar");
    while (way.length < 12 && way.at(-1) !== FIELD) {
        await press(...shift, TAB);
        way.push(await firefox.run(FIELD => {
            const { activeElement: one } = document;
            return gURLBar.focused ? FIELD : one === gBrowser.selectedBrowser ? null : one.querySelector(".our-words")?.textContent ?? one.getAttribute("aria-label") ?? one.textContent;
        }, FIELD) ?? await onFront(() => document.activeElement.textContent));
    }
    return way;
};
const write = async address => {
    await press(CMD, "l");
    await keysAreIn("#urlbar");
    await type(address);
    await press(ENTER);
};
const go = async address => {
    await write(address);
    await firefox.run(async address => {
        const isThere = () => gBrowser.currentURI.spec === address && !gBrowser.selectedTab.hasAttribute("busy");
        for (let tries = 0; tries < 200 && !isThere(); tries++)
            await new Promise(over => setTimeout(over, 30));
        if (!isThere())
            throw new Error(`It didn't get to ${address}. This is there: ${gBrowser.currentURI.spec}, and in the field: ${gURLBar.value}`);
    }, address);
};

// --- the eyes ---------------------------------------------------------------------------------------------------
// What stands in the window. `**` is around a row that is chosen.
const see = (...what) => firefox.run((...what) => {
    const all = selector => [...document.querySelectorAll(selector)], text = selector => document.querySelector(selector)?.textContent ?? null;
    const row = one => {
        const { textContent } = one.querySelector(".our-words");
        return one.classList.contains("our-chosen") ? `**${textContent}**` : textContent;
    }, lock = document.querySelector(".our-lock"), isSeen = selector => document.querySelector(selector).checkVisibility({ visibilityProperty: true });
    const found = {
        name: () => text(".our-name .our-words"), heading: () => text(".our-heading"), tiles: () => all(".our-tile").filter(one => !one.hidden).map(one => one.classList.contains("our-guest") ? "**here**" : one.title),
        pages: () => all(".our-page").map(row), fresh: () => row(document.querySelector(".our-new")), others: () => all(".our-other").map(one => `${row(one)} ${one.querySelector(".our-number").textContent}`),
        address: () => [lock.hidden ? "" : lock.dataset.sign, text(".our-before"), text(".our-host")], onItsWay: () => [isSeen(".our-lock") ? "lock" : "", isSeen(".our-host") ? text(".our-host") : "", document.querySelector(".our-again").title], said: () => document.querySelector(".our-saying") ? text(".our-said") : "",
        isStart: () => document.documentElement.hasAttribute("our-start"), isInField: () => gURLBar.focused, blank: () => gBrowser.visibleTabs.filter(tab => isBlankPageURL(tab.linkedBrowser.currentURI.spec)).length,
        layer: () => text(".our-layer .our-big"), entries: () => all(".our-list > *").map(one => one.className === "our-day" ? one.textContent : row(one)), nothing: () => text(".our-nothing"),
        question: () => [text(".our-question .our-big"), document.activeElement?.closest(".our-question") ? document.activeElement.textContent : null], menu: () => all(".our-menu[label], .our-menu").filter(({ state }) => state === "open").map(menu => [...menu.children].map(({ label }) => label ?? "")),
        jobs: () => all(".our-job").map(one => [row(one), one.querySelector(".our-about").textContent]), files: () => all(".our-file").map(one => [row(one), one.dataset.state]),
    };
    return what.map(name => found[name]());
}, ...what);
const one = async what => (await see(what))[0];
// Into the first window of this kind, as soon as it is there: "normal", "small" or "private". With a name
// it is the one of that project.
const into = async (kind, name = "") => firefox.goTo(await firefox.run(async (kind, name) => {
    const { NavigableManager } = ChromeUtils.importESModule("chrome://remote/content/shared/NavigableManager.sys.mjs");
    const kindOf = ({ document: { documentElement: root }, toolbar }) => root.hasAttribute("our-private") ? "private" : toolbar.visible ? "normal" : "small";
    const isIt = ({ document }) => document.documentElement.hasAttribute("our-window") && ["", document.querySelector(".our-heading")?.textContent].includes(name);
    for (let tries = 0; tries < 100; tries++) {
        const window = [...Services.wm.getEnumerator("navigator:browser")].find(window => isIt(window) && window.gBrowserInit?.delayedStartupFinished && kindOf(window) === kind);
        if (window)
            return NavigableManager.getIdForBrowsingContext(window.browsingContext);
        await new Promise(over => setTimeout(over, 50));
    }
    throw new Error(`There is no ${kind} window ${name}`);
}, kind, name));
const windows = () => firefox.run(() => [...Services.wm.getEnumerator("navigator:browser")].length);
// How everything is called that can be pressed there, for who can't see the window.
const heard = place => firefox.run(async place => {
    const names = Cc["@mozilla.org/accessibilityService;1"].getService(Ci.nsIAccessibilityService);
    const all = () => [...document.querySelectorAll(`${place} :is(button, input, [role=tab], [role=link], [role=button])`)].filter(one => one.checkVisibility({ visibilityProperty: true })).map(one => names.getAccessibleFor(one)?.name ?? null);
    // It begins to listen with the first question.
    for (let tries = 0; tries < 40 && all().includes(null); tries++)
        await new Promise(over => setTimeout(over, 50));
    return all();
}, place);
const unclear = async place => (await heard(place)).filter((name, at, all) => !name || all.indexOf(name) !== at);

try {
    // --- before it starts -----------------------------------------------------------------------------------------
    mkdirSync(join(ours.home, ".local/state/aquarius-sync"), { recursive: true });
    writeFileSync(join(ours.home, ".local/state/aquarius-sync/session.json"), JSON.stringify({ server: await box.serve(), token: "good" }));
    phone.change(session => {
        session.groups.push({ id: FILM, name: "Short film" }, { id: CHANNEL, name: "Family channel" });
        session.tabs.push(page(FILM, "location", 1), page(FILM, "casting", 2), page(CHANNEL, "music", 1), page(CHANNEL, "thumbnail", 2));
        session.favorites.push({ id: crypto.randomUUID(), title: "Mail", url: site("mail") });
    });
    phone.book.absorb([["rental", 1, "Lens rental, 40 mm"], ["permit", 1.1, "Night permit"], ["tide", 2, "Tide table"]].map(([name, back, title]) => r.historyRecord({ url: site(name), title, visitedAt: noon(back), visitCount: 1 })));
    await phone.sync();
    desktop.show("short-film");
    // A browser that fell has left this.
    const pulled = join(ours.place, "pulled-pictures"), waiting = () => existsSync(pulled) ? readdirSync(pulled).length : 0;
    mkdirSync(join(pulled, "old"), { recursive: true });
    paper(DAY);
    ours.make(process.argv[2] ?? "/usr/lib64/firefox");
    firefox = await ours.start({ port: 2836, env: desktop.env, prefs: { ...through(9), "network.dns.localDomains": HOSTS.join(), "network.proxy.no_proxies_on": ["127.0.0.1", ...HOSTS].join(), "ui.swipeAnimationEnabled": 1 } });
    // These sites have no secure page, and somebody said yes to that.
    await firefox.run(hosts => hosts.forEach(host => Services.perms.addFromPrincipal(Services.scriptSecurityManager.createContentPrincipal(Services.io.newURI(`http://${host}`), {}), "https-only-load-insecure", 1)), HOSTS.flatMap(host => [host, `${host}:${port}`]));

    // --- what stands where -----------------------------------------------------------------------------------------
    await sees("the project, its pages, the favorites and the other project", ["Short film", "Short film", ["location", "casting"], "**New page**", ["Mail"], ["Family channel 2"], true], () => see("name", "heading", "pages", "fresh", "tiles", "others", "isStart"));
    await sees("each of them says what it is, without the letter that is its picture", ["Mail", "location", "casting", "New page", "Family channel: 2 pages", "New private window"], () => heard(".our-side"));
    const places = () => firefox.run(() => {
        const box = selector => document.querySelector(selector).getBoundingClientRect(), side = box(".our-side"), page = gBrowser.selectedBrowser.getBoundingClientRect();
        return [side.width, page.left - side.right, page.top - box("#navigator-toolbox").bottom, innerWidth - page.right, innerHeight - page.bottom].map(Math.round);
    });
    await sees("the column on the left, a line, and the page takes all that is left", [220, 1, 1, 1, 1], places);
    // The robot stands there only in a test.
    const foreign = () => firefox.run(() => [...document.querySelectorAll("#navigator-toolbox :is(button, toolbarbutton, moz-button, [role=button], .urlbar-icon)")]
        .filter(one => one.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !one.className.startsWith("our-") && one.id !== "remote-control-icon").map(({ id, className }) => id || className));
    await sees("and in the head there is no button of Firefox's own", [], foreign);

    // --- the address ---------------------------------------------------------------------------------------------------
    await go(site("docs"));
    await sees("what somebody types opens in place of the empty page", [["location", "casting", "**docs**"], "New page", ["lock", "", "127.0.0.1"], false], () => see("pages", "fresh", "address", "isStart"));
    await go(site("news", "www.lightjournal.example"));
    await sees("a page that others can read along says so", ["open", "Not secure  ", "lightjournal.example"], () => one("address"));
    await go(site("pay", "paypal.com.signin.example"));
    await sees("and one with a false name shows whose it really is", ["open", "Not secure  paypal.com.", "signin.example"], () => one("address"));
    await press(CMD, "l");
    await sees("in the field is the whole address", [true, `paypal.com.signin.example:${port}/pay`, "hidden"], () => firefox.run(() => [gURLBar.focused, gURLBar.value.replace("http://", ""), getComputedStyle(document.querySelector(".our-address")).visibility]));
    await press(ESCAPE);
    await click(".our-back");
    await sees("the way back", ["open", "Not secure  ", "lightjournal.example"], () => one("address"));
    let seen = await swipe("RIGHT");
    await sees("two fingers on a trackpad go forward, with an arrow", ["an arrow in color", "signin.example"], async () => [seen, (await one("address"))[2]]);
    seen = await swipe("LEFT");
    await sees("and back", ["an arrow in color", "lightjournal.example"], async () => [seen, (await one("address"))[2]]);
    await write(site("slow"));
    await sees("while a page is on its way the line at the top already has its name", ["", "127.0.0.1", "Stop"], () => one("onItsWay"));
    await click(".our-again");
    await sees("one that doesn't come can be stopped", ["Load it again", ["open", "Not secure  ", "lightjournal.example"]], async () => [await firefox.run(() => document.querySelector(".our-again").title), await one("address")]);
    await press(CMD, "[");
    await sees("back to where it began, with the keys", "lock", async () => (await one("address"))[0]);
    // Nobody answers here, but Firefox knows a search by its address. It puts the words back into its field.
    await begin();
    await type("tide table monterey");
    await firefox.run(() => {
        window.again = 0;
        new MutationObserver(() => document.documentElement.hasAttribute("our-start") && window.again++).observe(document.documentElement, { attributes: true, attributeFilter: ["our-start"] });
    });
    await press(ENTER);
    await sees("after a search it says where somebody is, as on every page", ["lock", "duckduckgo.com", "Load it again", "0", []], async () => [...await one("onItsWay"), await firefox.run(() => getComputedStyle(gURLBar.inputField).opacity), await foreign()]);
    await sees("and when nobody answers, the start page doesn't come back on the way to the one that says so", 0, () => firefox.run(() => window.again));
    await press(CMD, "l");
    await sees("and the words are in the field for whoever clicks into it", ["1", "tide table monterey"], () => firefox.run(() => [getComputedStyle(gURLBar.inputField).opacity, gURLBar.value.slice(gURLBar.selectionStart, gURLBar.selectionEnd)]));
    await press(CMD, "w");
    await click(".our-page", "docs");
    // Firefox would give the field to that engine, and only search for an address then.
    await write("https://www.google.com/search?q=lens");
    await sees("with the results of another engine it says where somebody is, too", ["lock", "google.com", "Load it again"], () => one("onItsWay"));
    await press(CMD, "l");
    await sees("and the address is in the field, as on every page", "https://www.google.com/search?q=lens", () => firefox.run(() => gURLBar.value));
    await write(site("docs"));
    await sees("an address that is typed there is opened", ["lock", "", "127.0.0.1"], () => one("address"));
    const offered = async words => {
        await press(CMD, "l");
        await keysAreIn("#urlbar");
        await type(words);
        return firefox.run(async () => {
            await gURLBar.lastQueryContextPromise;
            return [...document.querySelectorAll(".urlbarView-row")].filter(row => row.checkVisibility()).map(row => row.innerText.replace(/\s+/g, " ").trim());
        });
    };
    await sees("words and signs that mean something to Firefox are words like any other", ["print", "@", "* scene"].map(words => [`${words} Search with DuckDuckGo`]), async () => [await offered("print"), await offered("@"), await offered("* scene")]);
    await press(CMD, DOWN);
    await press(ALT, DOWN);
    await sees("and no key gives the field to another engine", [null, true], () => firefox.run(() => [gURLBar.searchMode, gURLBar.focused]));
    await press(ESCAPE);
    await press(ESCAPE);
    await firefox.run(() => gBrowser.selectedBrowser.focus());
    await begin();
    await write(site("slow"));
    await sees("a new one has a name before it comes, and its place is at the end", [["location", "casting", "docs", "**127.0.0.1**"], "New page", ["", "127.0.0.1", "Stop"]], () => see("pages", "fresh", "onItsWay"));
    await sees("and no words of Firefox's about it", false, () => firefox.run(() => document.getElementById("statuspanel").checkVisibility()));
    await click(".our-again");
    await sees("whoever stops it can go on typing", [["location", "casting", "docs"], "**New page**", true, site("slow")], async () => [...await see("pages", "fresh", "isInField"), await firefox.run(() => gURLBar.value)]);

    // --- pages -----------------------------------------------------------------------------------------------------------
    await click(".our-page", "docs");
    await sees("a click in the column goes to a page, and the page has the keys", [["location", "casting", "**docs**"], "New page", false], () => see("pages", "fresh", "isInField"));
    await press(CMD, "t");
    await press(CMD, "t");
    await sees("a new page, and one empty one is enough", [["location", "casting", "docs"], "**New page**", 1, true], () => see("pages", "fresh", "blank", "isInField"));
    await click(".our-page", "location");
    await sees("somebody goes elsewhere", [["**location**", "casting", "docs"], "New page"], () => see("pages", "fresh"));
    await begin();
    await sees("and can still type at once when they come back", [["location", "casting", "docs"], "**New page**"], () => see("pages", "fresh"));
    await click(".our-page", "location");
    await sees("the page has the keys then, and not the field", [["**location**", "casting", "docs"], false], () => see("pages", "isInField"));
    await press(CMD, "w");
    await sees("closed, here and on the phone", [["**casting**", "docs"], ["casting", "docs"]], async () => [await one("pages"), (await onPhone()).pages]);
    await press(CMD, SHIFT, "t");
    await sees("and back again, on the phone too", [["**location**", "casting", "docs"], ["location", "casting", "docs"]], async () => [await one("pages"), (await onPhone()).pages]);
    await click(".our-page", "docs", 1);
    await sees("the middle button closes one", ["**location**", "casting"], () => one("pages"));
    await click(".our-plus", "", 2);
    await sees("and the plus has it in its menu, with the site that couldn't be reached", ["New page", "", "docs", "duckduckgo.com"], async () => (await one("menu"))[0]);
    await click(".our-menu menuitem", "docs");
    await sees("from where it comes back", ["location", "casting", "**docs**"], () => one("pages"));
    await pull([".our-page", "docs"], [".our-page", "location"]);
    await sees("a page can be pulled up", [["**docs**", "location", "casting"], ["docs", "location", "casting"]], async () => [await one("pages"), (await onPhone()).pages]);
    await pull([".our-page", "casting"], [".our-tiles"]);
    await sees("up to the favorites", [["Mail", "casting"], ["Mail", "casting"]], async () => [await one("tiles"), (await onPhone()).favorites]);
    await pull([".our-page", "docs"], [".our-tile", "Mail"]);
    await sees("where it goes in front of another one", [["docs", "Mail", "casting"], ["docs", "Mail", "casting"], ["**docs**", "location", "casting"]], async () => [await one("tiles"), (await onPhone()).favorites, await one("pages")]);
    await pull([".our-page", "docs"], [".our-tile", "casting"]);
    await sees("one that is there already moves", [["Mail", "casting", "docs"], ["Mail", "casting", "docs"]], async () => [await one("tiles"), (await onPhone()).favorites]);
    await press(CMD, "d");
    await sees("and leaves", ["Mail", "casting"], () => one("tiles"));
    const hint = () => firefox.run(() => [...document.querySelectorAll(".our-page")].find(one => one.textContent.includes("location")).title.split("\n")[0]);
    await hold([".our-page", "location"], [".our-tile", "Mail"]);
    await sees("while somebody holds it up there, it is shown among them, without its hint", [["**here**", "Mail", "casting"], ""], async () => [await one("tiles"), await hint()]);
    await press(ESCAPE);
    await letGo();
    await sees("Escape puts it back, and letting go is no click", [["Mail", "casting"], "location", ["**docs**", "location", "casting"]], async () => [await one("tiles"), await hint(), await one("pages")]);
    await pull([".our-page", "casting"], [".our-other", "Family channel"]);
    await sees("or to another project", [["**docs**", "location"], ["Family channel 3"], ["music", "thumbnail", "casting"]], async () => [...await see("pages", "others"), (await onPhone()).others]);
    await firefox.run(() => document.querySelector(".our-page.our-chosen").focus());
    await press(DOWN);
    await press(ENTER);
    await sees("with the keys, too", ["docs", "**location**"], () => one("pages"));
    await press(CMD, "1");
    await sees("or by its place in the column", ["**docs**", "location"], () => one("pages"));
    await begin();
    await press(CMD, "h");
    await sees("in the history every page has a picture or a letter, also one that isn't open", [true, []], () => firefox.run(() => {
        const rows = [...document.querySelectorAll(".our-entry")];
        return [rows.length > 5, rows.filter(row => !row.firstChild.hasChildNodes()).map(row => row.textContent)];
    }));
    await press(CMD, "3");
    await sees("where nothing is, nobody goes", ["History", ["docs", "location"], "New page"], () => see("layer", "pages", "fresh"));
    await press(CMD, "9");
    await sees("and 9 is the last one, also from the history", [null, ["docs", "**location**"], false], () => see("layer", "pages", "isInField"));
    await begin();
    await go(site("tower"));
    await click(".our-page", "docs");
    await firefox.run(async () => {
        const tab = [...gBrowser.tabs].find(({ label }) => label === "tower");
        await gBrowser.prepareDiscardBrowser(tab);
        gBrowser.discardBrowser(tab, { forceDiscard: true });
    });
    patience = takeTime();
    await click(".our-page", "tower");
    await sees("one that wakes up has its name and its place, and no lock until its site has answered", [["docs", "location", "**tower**"], "New page", ["", "127.0.0.1", "Stop"]], () => see("pages", "fresh", "onItsWay"));
    hurry();
    await sees("and then it is there", [["docs", "location", "**tower**"], ["lock", "127.0.0.1", "Load it again"]], () => see("pages", "onItsWay"));
    await press(CMD, "w");
    await click(".our-page", "location");

    // --- the favorites -----------------------------------------------------------------------------------------------------
    await press(CMD, "d");
    await sees("the page becomes a favorite, and it says so", ["Added to your favorites", ["Mail", "casting", "location"]], () => see("said", "tiles"));
    await press(CMD, "d");
    await sees("and then it isn't one any more", ["It isn't one of your favorites anymore", ["Mail", "casting"]], () => see("said", "tiles"));
    await click(".our-tile", "Mail");
    await sees("a click opens one", ["docs", "location", "**mail**"], () => one("pages"));
    await click(".our-tile", "Mail");
    await sees("and the next one goes to that page", ["docs", "location", "**mail**"], () => one("pages"));

    // Firefox gives the keys to a page once it is there to see. Somebody can be quicker than that.
    const quick = name => firefox.run(async name => {
        // A page that was here a moment ago comes back at once.
        while (gBrowser.tabs.find(one => one.label === name).linkedBrowser.hasLayers)
            await new Promise(over => setTimeout(over, 30));
        [...document.querySelectorAll(".our-page")].find(one => one.textContent.includes(name)).click();
        document.getElementById("Browser:OpenLocation").doCommand();
        return !gBrowser.selectedTab.hasAttribute("visuallyselected");
    }, name);
    const inFront = () => firefox.run(() => [document.querySelector(".tabbrowser-tab[visuallyselected]").label, gURLBar.focused, gURLBar.value.replace(/^http:.*/, "its address")]);
    for (const [name, what] of [["docs", "whoever is quicker than the page stays in the address, and so does what they type"], ["location", "also if they were in the address before that"]]) {
        const isQuick = await quick(name);
        await type("lens");
        await sees(what, [true, name, true, "lens"], async () => [isQuick, ...await inFront()]);
        await firefox.run(() => gURLBar.handleRevert());
    }
    await press(CMD, "3");
    await sees("and the next page has the keys again", ["mail", false, "its address"], inFront);

    // --- the Tab key -----------------------------------------------------------------------------------------------------------
    await click(".our-page", "docs");
    await sees("Tab goes through the page and comes back to the field", ["docs", "The lens", "The order", "The clips", "Order", FIELD], () => around());
    await sees("with Shift, the other way", ["Order", "The clips", "The order", "The lens", "docs", FIELD], () => around(SHIFT));
    await begin();
    await sees("on the start page it goes through the favorites", [["docs", "Mail", "casting", FIELD], ["casting", "Mail", "docs", FIELD]], async () => [await around(), await around(SHIFT)]);
    await press(CMD, "h");
    await sees("and in the history it stops at the list, not at every page in it", [["docs", "Clear…", "Close", "Search by name or address", "mail", FIELD], ["mail", "Search by name or address", "Close", "Clear…", "docs", FIELD]], async () => [await around(), await around(SHIFT)]);
    await click(".our-page", "mail");

    // --- the history ----------------------------------------------------------------------------------------------------------
    await press(CMD, "h");
    await sees("the history opens over the page, and somebody can type at once", ["History", ["docs", "location", "mail"], true], async () => [...await see("layer", "pages"), await firefox.run(() => document.activeElement.classList.contains("our-input"))]);
    const days = async () => {
        const entries = await one("entries");
        return entries.slice(entries.indexOf(dayText(noon(1))));
    };
    await sees("day by day, with what the phone knows", [dayText(noon(1)), "Lens rental, 40 mm", "Night permit", dayText(noon(2)), "Tide table"], days);
    await sees("nothing in it is without a name or has that of another one", [], () => unclear(".our-layer"));
    await type("rental");
    await sees("it finds what somebody types", [dayText(noon(1)), "Lens rental, 40 mm"], () => one("entries"));
    await press(DOWN);
    await press(DELETE);
    await sees("one can be taken out, on the phone too", [[], "Nothing in your history is called that.", false], async () => [...await see("entries", "nothing"), (await onPhone()).history.includes("Lens rental, 40 mm")]);
    await press(CMD, "a");
    await type("permit");
    await sees("another word", [dayText(noon(1)), "Night permit"], () => one("entries"));
    await press(DOWN);
    await press(ENTER);
    await sees("and Return opens it", [null, ["docs", "location", "mail", "**permit**"]], () => see("layer", "pages"));
    await past();
    await type("tide");
    await click(".our-entry", "Tide table", 1);
    await sees("the middle button opens one behind", ["History", ["docs", "location", "mail", "permit", "tide"]], () => see("layer", "pages"));
    await press(CMD, "w");
    await sees("Cmd W only closes what lies over the page", [null, ["docs", "location", "mail", "**permit**", "tide"]], () => see("layer", "pages"));
    // This page has no way back of its own.
    await past();
    await press(CMD, "[");
    await sees("the keys for the way back do the same", [null, true], async () => [await one("layer"), await firefox.run(() => document.querySelector(".our-back").disabled)]);
    await past();
    await firefox.run(() => HandleAppCommandEvent({ command: "Back", stopPropagation() {}, preventDefault() {} }));
    await sees("and the button on the side of a mouse", null, () => one("layer"));
    await past();
    seen = await swipe("LEFT");
    await sees("and two fingers on a trackpad, with an arrow over the list", ["an arrow in color", null], async () => [seen, await one("layer")]);
    await press(CMD, "h");
    await click(".our-top .our-push", "Clear");
    await click(".our-menu menuitem", "Today and yesterday");
    await sees("before it clears something, it asks, and Return would be a yes", ["Clear today and yesterday?", "Clear"], () => one("question"));
    await press(ESCAPE);
    await sees("Escape keeps it, and the history is still there", [[null, null], "History", true], async () => [...await see("question", "layer"), (await one("entries")).includes("Night permit")]);
    await click(".our-top .our-push", "Clear");
    await click(".our-menu menuitem", "Today and yesterday");
    await sees("and once more", ["Clear today and yesterday?", "Clear"], () => one("question"));
    await press(ENTER);
    await sees("then two days are gone, here and on the phone", [[dayText(noon(2)), "Tide table"], ["Tide table"]], async () => [await one("entries"), (await onPhone()).history]);
    await press(ESCAPE);
    await sees("and Escape goes back to the page", null, () => one("layer"));

    // --- the settings -------------------------------------------------------------------------------------------------------------
    await click(".our-name");
    await sees("everything has its place under the name of the project", ["New page", "New window", "New private window", "", "Open the last closed page again", "", "Find on this page", "Size", "Print…", "Save this page…", "", "History", "Downloads", "Settings"], async () => (await one("menu"))[0]);
    await press(UP);
    await press(ENTER);
    await sees("and Settings is the last", "Settings", () => one("layer"));
    const choices = () => firefox.run(() => {
        const { isOn } = ChromeUtils.importESModule("resource://miracle/settings.mjs");
        return [isOn("blocksTrackers"), isOn("enhancedSecurity"), !Services.prefs.getBoolPref("browser.download.useDownloadDir"), ...[...document.querySelectorAll(".our-layer .our-switch")].map(one => one.getAttribute("aria-checked"))];
    });
    await sees("trackers stay out, and it doesn't ask where files go", [true, false, false, "true", "false", "false"], choices);
    for (const name of ["Keep trackers out", "Extra protection", "Ask me every time"])
        await click(`.our-switch[aria-label="${name}"]`);
    await sees("a click changes each of them", [false, true, true, "false", "true", "true"], choices);
    for (const name of ["Keep trackers out", "Extra protection", "Ask me every time"])
        await click(`.our-switch[aria-label="${name}"]`);
    await sees("and the next one changes it back", [true, false, false, "true", "false", "false"], choices);
    const value = name => firefox.run(name => [...document.querySelectorAll(".our-opens")].find(one => one.textContent.startsWith(name)).querySelector(".our-value").textContent, name);
    await click(".our-opens", "Search with");
    await click(".our-option", "Google");
    await sees("here too, everything has a name of its own", [], () => unclear(".our-layer"));
    await sees("another search engine", ["Google", "google"], async () => [await value("Search with"), await firefox.run(async () => (await ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService.getDefault()).id)]);
    const devices = () => firefox.run(() => {
        const row = [...document.querySelectorAll(".our-setting")].find(one => one.textContent.includes("on all your devices"));
        return [...row.querySelectorAll(".our-what, .our-about, .our-push:not([hidden])")].map(one => one.textContent);
    });
    await sees("it knows the box", ["127.0.0.1", "Connected. Your history, favorites, pages and settings are the same on all your devices."], devices);
    const signIn = account => firefox.run(account => {
        const { here } = ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync, before = here.account;
        here.account = account;
        here.tell(account ? "fine" : "alone");
        return before;
    }, account);
    const passwords = () => firefox.run(() => [...document.querySelectorAll(".our-setting")].find(one => one.querySelector(".our-what")?.textContent === "Passwords").querySelector(".our-about").textContent);
    const somebody = await signIn(null), service = "systemd/user/aquarius-sync.service", ownService = join(ours.home, ".config", service);
    if (!["/usr/lib", "/etc"].some(place => existsSync(join(place, service)))) {
        await sees("a computer without the Drive says so, and sends nobody to Files", ["Your devices", "This computer doesn't have Miracle Drive yet. With it, your history, favorites, pages and settings are the same on all your devices."], devices);
        await sees("and that nobody saves passwords there yet", "This browser doesn't save any. With Miracle Drive, your box keeps them and Bitwarden fills them in. Until then you can add a password app yourself, under Add-ons.", passwords);
    }
    mkdirSync(join(ownService, ".."), { recursive: true });
    writeFileSync(ownService, "");
    await signIn(null);
    await sees("one that has it says where to sign in", ["Your devices", "Sign in to Miracle Drive in Files. Then your history, favorites, pages and settings are the same on all your devices.", "Open Files"], devices);
    await sees("and that the passwords come then", "Your box keeps them. Once you are signed in there, Bitwarden comes by itself and fills them in.", passwords);
    await signIn(somebody);

    // --- the lock ------------------------------------------------------------------------------------------------------------------------
    await go(site("news", "www.lightjournal.example"));
    await sees("a page from the address field, and the settings are gone", [null, "lightjournal.example"], async () => [await one("layer"), (await one("address"))[2]]);
    await click(".our-lock");
    await sees("the lock says whose page it is", ["lightjournal.example", "Not secure. Others can read and change what you send"], () => firefox.run(() => [".our-what", ".our-about"].map(name => document.querySelector(`.our-panel .our-whose ${name}`).textContent)));
    await sees("every answer says to what", [["Ask: Camera", "Allow: Camera", "Never: Camera"], []], async () => [(await heard(".our-panel")).filter(name => name.endsWith("Camera")), await unclear(".our-panel")]);
    await sees("with the picture that the list has", true, () => firefox.run(() => {
        const [list, panel] = [".our-chosen", ".our-whose"].map(place => document.querySelector(`${place} .our-picture`)?.src);
        return Boolean(list) && list === panel;
    }));
    // Firefox draws the picture of this site itself, once for the light and once for the dark.
    const turn = isDark => firefox.run(async isDark => {
        const dark = "ui.systemUsesDarkTheme", { firstChild: before } = document.querySelector(".our-chosen .our-place"), seen = [];
        if (isDark)
            Services.prefs.setIntPref(dark, 1);
        else
            Services.prefs.clearUserPref(dark);
        for (const until = Date.now() + 5000; Date.now() < until && seen.at(-1) !== "another";) {
            await new Promise(over => requestAnimationFrame(over));
            const { firstChild: now } = document.querySelector(".our-chosen .our-place");
            seen.push(!now?.naturalWidth ? "nothing" : now === before ? "the old one" : "another");
        }
        return [...new Set(seen)].filter(what => what !== "the old one");
    }, isDark);
    await sees("it gets another one with the dark, and its place is never empty on the way", ["another"], () => turn(true), 0);
    await sees("and with the light", ["another"], () => turn(false), 0);
    await click('.our-panel [aria-label="Camera"] .our-part', "Never");
    await click(".our-panel .our-tool", "Larger");
    const rules = () => firefox.run(() => {
        const site = new (ChromeUtils.importESModule("resource://miracle/site.mjs").Site)(window), chosen = document.querySelector('.our-panel [aria-label="Camera"] [aria-checked="true"]');
        return [site.may("camera"), site.zoom > 1, chosen?.textContent ?? null, document.querySelector(".our-panel .our-size")?.textContent.replace(/^1[^0]\d* /, "more ") ?? null];
    });
    await sees("no camera there, and larger letters", ["block", true, "Never", "more %"], rules);
    await press(ESCAPE);
    await press(CMD, ",");
    await click(".our-opens", "Sites with rules");
    const own = () => firefox.run(() => [...document.querySelectorAll(".our-options .our-small")].map(one => one.parentElement.textContent));
    await sees("the settings have it in their list", ["1", ["www.lightjournal.example", "Camera not allowed"]], async () => [await value("Sites with rules"), (await own()).flatMap(text => text.split(/\d+ %, /))]);
    await click(".our-options .our-small");
    await sees("and there it can be like every other site again", ["None", [], "ask", false, null, null], async () => [await value("Sites with rules"), await own(), ...await rules()]);
    await press(ESCAPE);
    await click(".our-lock");
    await sees("and so it is", ["ask", false, "Ask", "100 %"], rules);
    await press(ESCAPE);

    // --- a file ----------------------------------------------------------------------------------------------------------------------------
    await click(".our-page", "docs");
    await clickOnPage("#file");
    await sees("a file has a card in the column", [["clips.zip", "It is here. Click to open it."]], () => one("jobs"));
    rmSync(join(ours.home, "Downloads/clips.zip"));
    await press(CMD, SHIFT, "y");
    await sees("in the list it says when it isn't there anymore", ["Downloads", [["clips.zip", "gone"]]], () => see("layer", "files"));
    await point(".our-file", "clips.zip");
    await click(".our-file .our-push", "Fetch it again");
    await sees("and it can be fetched again", [["clips.zip", "here"]], () => one("files"));
    await click(".our-top .our-tool", "Close");
    await sees("the cross closes the list", null, () => one("layer"));
    const inField = () => firefox.run(() => [gURLBar.value.replace(/^http:\/\/[\d.:]+/, ""), gURLBar.getAttribute("pageproxystate"), gURLBar.focused, document.documentElement.hasAttribute("our-start")]);
    await write(site("clips.zip"));
    await sees("a file has no page, so its address doesn't stay in the field", ["/docs", "valid", false, false], inField);
    await begin();
    await type(site("clips.zip"));
    await press(ENTER);
    await sees("nor on the start page, where somebody can type the next one", ["", "invalid", true, true], inField);
    // Bitwarden looks at every page. With it, Firefox gives the first one another process while it still asks for it.
    const changes = ["WillChangeBrowserRemoteness", "DidChangeBrowserRemoteness"];
    await firefox.run(changes => {
        window.change = ({ type, target }) => { target.isNavigating = type === changes[0]; };
        changes.forEach(name => addEventListener(name, change, true));
    }, changes);
    await go(site("audition", HOSTS[0]));
    await sees("nor does that of a page, when an add-on looks at it, too", ["http://www.lightjournal.example", "valid", false, false], async () => {
        const [address, ...rest] = await inField();
        return [address.replace(/:\d+\/audition$/, ""), ...rest];
    });
    await firefox.run(changes => changes.forEach(name => removeEventListener(name, change, true)), changes);
    await press(CMD, "w");
    await click(".our-page", "docs");

    // --- a picture ------------------------------------------------------------------------------------------------------------------------------
    const isThere = file => existsSync(file) && readFileSync(file).equals(PICTURE);
    await sees("what a browser that fell has left is gone", 0, waiting);
    const still = await pullOut(site("still.png"), "still.png", ".our-side");
    await sees("a picture that somebody pulls out of a page is a file for other apps", ["still.png", true], () => [basename(still.file), isThere(still.file)]);
    await sees("another page only hears where it is in the web, and so does the column", [false, site("still.png")], async () => [still.isFile, await firefox.run(() => gBrowser.visibleTabs.at(-1).linkedBrowser.currentURI.spec)]);
    await click(".our-page", "still.png", 1);
    const thrown = await pullOut("blob:http://127.0.0.1/thrown-away", "Untitled.png");
    await sees("one that its page has thrown away is painted once more, with the name of the page", ["docs.png", "PNG"], () => [basename(thrown.file), existsSync(thrown.file) && readFileSync(thrown.file).toString("latin1", 1, 4)]);
    for (let many = 0; many < 8; many++)
        await pullOut(site("still.png"), `${many}.png`);
    await sees("only the last eight of them wait", [8, false], () => [waiting(), existsSync(still.file)]);

    // --- the menu on a page -------------------------------------------------------------------------------------------------------------------
    const onPage = () => firefox.run(() => {
        const menu = document.getElementById("contentAreaContextMenu");
        return menu.state === "open" ? [...menu.children].filter(one => !one.hidden).map(one => one.localName === "menuseparator" ? "" : one.label) : [];
    });
    await clickOnPage("#on", 2);
    const PLAIN = ["Open in a new page", "Open in a new window", "Open in a private window", "Save as…", "Copy the address"];
    await sees("it speaks plainly", PLAIN, async () => {
        const labels = await onPage();
        return PLAIN.filter(label => labels.includes(label));
    });
    await sees("and has no line twice, or at its end", [], async () => (await onPage()).filter((label, at, all) => label === "" && !all[at + 1]));
    await click("#context-copylink");
    await sees("an address is copied without what only follows somebody around", [site("lens?size=40"), "The address is copied"], async () => [await firefox.run(() => navigator.clipboard.readText()), await one("said")]);

    // --- a page that comes from somewhere else ---------------------------------------------------------------------------------------------------------
    // How often the start page was there on the way, and whether the keys are for the page.
    await firefox.run(() => {
        window.starts = 0;
        new MutationObserver(() => document.documentElement.hasAttribute("our-start") && window.starts++).observe(document.documentElement, { attributes: true, attributeFilter: ["our-start"] });
    });
    const arrives = () => firefox.run(() => [window.starts, document.activeElement === gBrowser.selectedBrowser]);
    await clickOnPage("#own");
    await sees("a link that wants a page of its own gets one beside it, and nothing else is seen or has the keys on the way", [["docs", "**order**", "location", "mail", "news", "tide"], 0, true], async () => [await one("pages"), ...await arrives()]);
    await press(CMD, "w");
    await click(".our-page", "docs");
    await clickOnPage("#written");
    await sees("what a page writes into a new one can be read there", [["docs", "**bank.example**", "location", "mail", "news", "tide"], 0, true, "Invoice"], async () => [await one("pages"), ...await arrives(), await onFront(() => document.body.textContent)]);
    await sees("and the line at the top says who wrote it, whatever it calls itself", ["", "", "127.0.0.1"], () => one("address"));
    await press(CMD, "w");
    await click(".our-page", "docs");
    await clickOnPage("#named");
    await sees("also with a name behind the address of the empty page", ["about:blank#bank.example", ["", "", "127.0.0.1"]], async () => [await firefox.run(() => gBrowser.currentURI.spec), await one("address")]);
    await go("data:text/html,<title>bank.example</title>");
    await sees("one that nobody made says that", ["", "", "A page without a site"], () => one("address"));
    await press(CMD, "w");
    await begin();
    await press(CMD, ",");
    await sees("somebody is in the settings, over an empty page", "Settings", () => one("layer"));
    // As it is when another app has a link for it. Firefox's core does that, and not a script: whatever a
    // script puts off until it is done happens earlier then.
    const link = address => firefox.run(address => {
        const { OPEN_DEFAULTWINDOW, OPEN_EXTERNAL } = Ci.nsIBrowserDOMWindow, { browserDOMWindow } = window, us = Services.scriptSecurityManager.getSystemPrincipal();
        Services.tm.dispatchToMainThread(() => browserDOMWindow.openURI(Services.io.newURI(address), null, OPEN_DEFAULTWINDOW, OPEN_EXTERNAL, us));
    }, address);
    await link(site("ticket"));
    await sees("and a link from another app comes in its place, with the keys", [null, ["docs", "location", "mail", "news", "tide", "**ticket**"], true], async () => [...await see("layer", "pages"), (await arrives())[1]]);
    await press(CMD, "w");
    await click(".our-page", "docs");
    await firefox.run(() => { window.starts = 0; });
    await link(site("ticket"));
    await sees("beside a page it gets one of its own, and nothing else is seen or has the keys on the way", [["docs", "location", "mail", "news", "tide", "**ticket**"], 0, true], async () => [await one("pages"), ...await arrives()]);
    await press(CMD, "w");
    await click(".our-page", "docs");

    // --- a page that is slow to leave ---------------------------------------------------------------------------------------------------------------
    await begin();
    await go(site("budget", HOSTS[0]));
    const waits = () => firefox.run(() => gBrowser.currentURI.filePath === "/budget" && !gBrowser.selectedTab.hasAttribute("busy"));
    await write(site("docs"));
    await sees("Return counts at once, also while the page in front is busy with something", [["", "127.0.0.1", "Stop"], true], async () => [await one("onItsWay"), await waits()]);
    await click(".our-again");
    await sees("whoever stops it stays there", ["Load it again", true, "valid"], async () => [(await one("onItsWay"))[2], await waits(), (await inField())[1]]);
    await press(CMD, "w");
    await click(".our-page", "docs");

    // --- what a page would like ------------------------------------------------------------------------------------------------------------------
    const before = await firefox.run(() => document.querySelector(".our-side").getBoundingClientRect().top);
    await go(site("pushy"));
    await sees("a page that opens windows by itself is held back, and a bar over it says so", [true, true, true], () => firefox.run(before => {
        const bar = document.querySelector("#tab-notification-deck notification-message"), side = document.querySelector(".our-side").getBoundingClientRect();
        return [bar?.getBoundingClientRect().height > 20, bar?.getBoundingClientRect().left > side.right, side.top === before];
    }, before));
    const opens = '.our-switch[aria-label="It may open other windows"]';
    await firefox.run(() => Services.perms.addFromPrincipal(gBrowser.contentPrincipal, "popup", Services.perms.ALLOW_ACTION));
    await click(".our-lock");
    await click(opens);
    await sees("whoever allowed it can take it back at the lock", ["false", 0], () => firefox.run(opens => [document.querySelector(opens).getAttribute("aria-checked"), Services.perms.testPermissionFromPrincipal(gBrowser.contentPrincipal, "popup")], opens));
    await press(ESCAPE);

    await go(site("docs"));
    await onFront(() => navigator.geolocation.getCurrentPosition(() => {}));
    await sees("one that wants to know where somebody is has to ask, and there is no way to Mozilla's help", [["Block", "Allow"], false], () => firefox.run(() => {
        const question = document.querySelector("#notification-popup popupnotification"), all = selector => [...question?.querySelectorAll(selector) ?? []];
        return [all("moz-button").filter(one => one.checkVisibility()).map(({ label }) => label), all(".popup-notification-learnmore-link").some(one => one.checkVisibility())];
    }));
    await press(ESCAPE);

    // --- other windows ------------------------------------------------------------------------------------------------------------------------------
    await clickOnPage("button");
    await into("small");
    await sees("a small window has our line at the top, and no column", [3, "127.0.0.1", 0], () => firefox.run(() => [document.querySelectorAll(".our-corner .our-control").length, document.querySelector(".our-host").textContent, document.querySelectorAll(".our-side, .our-name, .our-plus, .our-share").length]));
    // The window is gone before the click is over.
    await click('.our-control[title="Close"]').catch(() => {});
    await firefox.goTo();
    await sees("and its cross closes it", 1, windows);
    await into("normal");
    const addon = join(ours.place, "call-sheets");
    mkdirSync(addon);
    Object.entries(ADDON).forEach(([name, text]) => writeFileSync(join(addon, name), text));
    await firefox.run(async place => { await ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs").AddonManager.installTemporaryAddon(await IOUtils.getFile(place)); }, addon);
    await sees("the button of an add-on is beside the address", "nav-bar-customization-target", () => firefox.run(() => document.querySelector(".unified-extensions-item")?.parentNode.id));
    await click(".unified-extensions-item-action-button", "Call sheets", 2);
    await sees("and can't be put away into a menu that isn't here", ["About this add-on", "Remove this add-on…"], () => firefox.run(() => [...document.getElementById("toolbar-context-menu").children].filter(one => one.checkVisibility()).map(({ label, localName }) => label || localName)));
    await press(ESCAPE);
    await sees("whoever removes one can report it, and hears who gets that", "Report it to Mozilla", () => firefox.run(() => new Localization(["branding/brand.ftl", "browser/addonNotifications.ftl"]).formatValue("addon-removal-abuse-report-checkbox")));
    await firefox.run(() => void window.BrowserAddonUI.openAddonsMgr("addons://detail/sheets%40example.com"));
    await sees("the page about it has our words, no way into Mozilla's help, and menus that cover what is behind them", ["In private windows", 0, true], () => firefox.run(() => {
        const { contentDocument: page, contentWindow: inside } = gBrowser.selectedBrowser, menus = [...page.querySelectorAll("panel-list")];
        return [page.querySelector('[data-l10n-id="detail-private-browsing-label"]')?.textContent, [...page.querySelectorAll("a[support-page]")].filter(one => one.checkVisibility()).length, menus.length > 1 && menus.every(one => InspectorUtils.colorToRGBA(inside.getComputedStyle(one).backgroundColor).a === 1)];
    }));
    await press(CMD, "w");
    await click(".unified-extensions-item-action-button", "Call sheets");
    // Its words may be black, and a shadow would become black corners.
    await sees("what hangs from the button of an add-on is white, as it wants, and has our edge", ["rgb(255, 255, 255)", "none", true], () => firefox.run(() => {
        const panel = document.getElementById("customizationui-widget-panel"), paper = panel?.state === "open" ? getComputedStyle(panel.shadowRoot.querySelector("[part~=content]")) : {};
        return [paper.backgroundColor, paper.boxShadow, paper.borderTopColor === getComputedStyle(document.body).borderTopColor];
    }));
    await click("#customizationui-widget-panel browser");
    await into("small");
    await sees("a window of its own says whose it is, whatever it calls itself", [["", "", "Call sheets"], "bank.example — Browse"], async () => [await one("address"), await firefox.run(() => document.title)]);
    await sees("and nobody hears there that they can search", ["Close", "Put away", "Fill the screen", "Address", "Load it again"], () => heard("#nav-bar"));
    await click('.our-control[title="Close"]').catch(() => {});
    await firefox.goTo();
    await into("normal");
    await press(ESCAPE);
    await firefox.run(async () => (await ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs").AddonManager.getAddonByID("sheets@example.com")).uninstall());
    await press(CMD, "t");
    await go(site("addons"));
    await clickOnPage("a");
    await sees("somebody who adds one is asked beside the address, and not in a corner", ["open", "unified-extensions-button", true], () => firefox.run(() => {
        const { state, anchorNode } = document.getElementById("notification-popup"), button = anchorNode?.closest("toolbarbutton");
        return [state, button?.id, button?.checkVisibility()];
    }));
    await firefox.run(() => document.querySelector("#notification-popup popupnotification").secondaryButton.click());
    await press(CMD, "w");
    await press(CMD, SHIFT, "n");
    await into("private");
    const paint = () => firefox.run(() => getComputedStyle(document.body).backgroundColor);
    await sees("a private window knows the favorites and no projects, and there is no way from it into another one", ["Private", ["Mail", "casting"], [], [], 0], async () => [...await see("name", "tiles", "pages", "others"), await firefox.run(() => document.querySelectorAll(".our-hidden").length)]);
    await sees("it is dark by day", "rgb(13, 18, 22)", paint);
    await go(site("secret"));
    await sees("and its name outside doesn't tell what is open", [["**secret**"], "Browse, private window"], async () => [await one("pages"), await firefox.run(() => document.title)]);
    await press(CMD, "w");
    await sees("closing the last page leads back to the start, and somebody can type at once", [[], true, true], () => see("pages", "isStart", "isInField"));
    const { file } = await pullOut(site("still.png"), "still.png");
    await sees("a picture can be pulled out here, too", true, () => isThere(file));
    await click(".our-plus", "", 2);
    await sees("nothing in there is remembered", ["New page", "", "Private pages aren't remembered"], async () => (await one("menu"))[0]);
    await press(ESCAPE);
    await press(CMD, SHIFT, "w").catch(() => {});
    await firefox.goTo();
    await sees("one window is left", 1, windows);
    await sees("and the picture went with the other one", [false, 7], () => [existsSync(file), waiting()]);
    await into("normal");
    await press(CMD, "h");
    await sees("and the history knows nothing of it", false, async () => (await one("entries")).includes("secret"));
    await press(ESCAPE);

    // --- another project ----------------------------------------------------------------------------------------------------------------------------------
    // The new window writes down whether it was ever without a page on the way, and every picture of it says
    // what could be read there.
    await firefox.run(() => {
        const hear = window => {
            Services.obs.removeObserver(hear, "browser-window-before-show");
            const { document } = window, { documentElement: root } = document, stood = window.stood = new Set();
            new window.MutationObserver(() => root.setAttribute("was-empty", "")).observe(root, { attributes: true, attributeFilter: ["our-start"] });
            const read = selector => [...document.querySelectorAll(selector)].filter(one => one.checkVisibility({ visibilityProperty: true })).map(one => (one.querySelector(".our-words") ?? one).textContent);
            const look = () => {
                stood.add(JSON.stringify([".our-name", ".our-heading:not(.our-second)", ".our-page", ".our-new", ".our-other"].map(read)));
                window.requestAnimationFrame(look);
            };
            window.requestAnimationFrame(look);
        };
        Services.obs.addObserver(hear, "browser-window-before-show");
    });
    await click(".our-other", "Family channel");
    await into("normal", "Family channel");
    await sees("it opens with its pages, and with nothing else before them", [["music", "thumbnail", "**casting**"], ["Short film 5"], false], async () => [...await see("pages", "others"), await firefox.run(() => document.documentElement.hasAttribute("was-empty"))]);
    const stood = (await firefox.run(() => [...window.stood])).map(JSON.parse), isWrong = ([name, heading, pages, fresh, others]) => name[0] !== "Family channel" || heading[0] !== "Family channel" || others.includes("Family channel") || pages.length === 0 && fresh.length > 0;
    await sees("it has its name from the first picture on, and nothing in it stands somewhere else first", [], () => stood.filter(isWrong));
    await press(CMD, SHIFT, "w").catch(() => {});
    await firefox.goTo();
    desktop.show("short-film");
    await into("normal", "Short film");

    // --- how large it is ----------------------------------------------------------------------------------------------------------------------------------
    await press(F11);
    await sees("the whole screen is for the page", [true, false, false], () => firefox.run(() => [window.fullScreen, ...[".our-side", ".our-corner"].map(name => document.querySelector(name).checkVisibility() && document.querySelector(name).getBoundingClientRect().bottom > 0)]));
    await press(F11);
    await sees("and back", [220, 1, 1, 1, 1], places);
    await press(F11);
    await mouse(to([600, 0]));
    await sees("the mouse at the top brings the bar for a moment", [true, true], () => firefox.run(() => [window.fullScreen, document.querySelector(".our-corner").getBoundingClientRect().top >= 0]));
    await click(".our-control", "Fill the screen");
    await sees("and the square there gives the window back as it was", [false, true], () => firefox.run(() => [window.fullScreen, window.windowState === window.STATE_NORMAL]));
    await sees("with everything in its place", [220, 1, 1, 1, 1], places);
    await firefox.run(() => window.resizeTo(700, 600));
    await sees("in a small window only the pictures of the pages are left", [56, 1, 1, 1, 1], places);
    await firefox.run(() => window.resizeTo(1120, 700));
    // Between the two events Firefox gives a window its size back, and a rim of 10 points on every side comes on top
    // if the window filled the screen until then. Nothing has a rim here, so this is that moment.
    const size = () => firefox.run(() => [window.innerWidth, window.innerHeight]);
    await sees("it notes how large it is", "1120 700", () => firefox.run(() => SessionStore.getCustomWindowValue(window, "miracle-size")));
    await firefox.run(() => {
        window.dispatchEvent(new Event("SSWindowRestoring"));
        SessionStore.setCustomWindowValue(window, "miracle-size", "800 640");
        window.resizeTo(820, 660);
        window.dispatchEvent(new Event("SSWindowRestored"));
    });
    await sees("and comes back like that, not a little larger", [800, 640], size);
    await firefox.run(() => window.resizeTo(1120, 700));
    await sees("somebody can still make it another size", [1120, 700], size);

    // --- its colors and its words -------------------------------------------------------------------------------------------------------------------------------
    await sees("it has the colors of the desktop", "rgb(237, 243, 245)", paint);
    await look(NIGHT);
    await sees("and changes with it", "rgb(24, 31, 37)", paint);
    const coat = () => firefox.run(() => {
        const popup = [...document.querySelectorAll("menupopup, panel")].find(({ state }) => state === "open");
        const { backgroundColor, color } = popup ? getComputedStyle(popup.shadowRoot.querySelector("[part~=content]")) : {};
        // One that was worked out has its numbers from 0 to 1.
        return [backgroundColor?.replace(/^color\(srgb (.*)\)$/, (all, parts) => `rgb(${parts.split(" ").map(part => Math.round(part * 255)).join(", ")})`), color];
    });
    await click(".our-page", "docs");
    for (const [what, open] of Object.entries({ "the menu under the name": () => click(".our-name"), "the panel at the lock": () => click(".our-lock"), "the menu on a page, whatever the page looks like": () => clickOnPage("p", 2) })) {
        await open();
        await sees(`so does ${what}`, ["rgb(28, 38, 46)", "rgb(234, 241, 244)"], coat);
        await press(ESCAPE);
    }
    // What Firefox's own pages and a website know of our colors.
    const inside = async address => {
        await begin();
        await go(address);
        return onFront(() => getComputedStyle(document.documentElement).getPropertyValue("--our-ground") !== "");
    };
    const insides = [await inside(site("docs")), await inside(site("agreement.pdf")), await inside("about:preferences")];
    await sees("so do Firefox's reader for PDFs and its own pages, but no website", [false, true, true], () => insides);
    await sees("and nothing stands behind Firefox's drawings", 0, () => firefox.run(async () => {
        const drawing = new Image(16, 16), paper = new OffscreenCanvas(16, 16).getContext("2d");
        drawing.src = "chrome://global/skin/icons/arrow-right.svg";
        await drawing.decode();
        paper.drawImage(drawing, 0, 0);
        return paper.getImageData(0, 0, 1, 1).data[3];
    }));
    await sees("no word of Firefox's got lost under ours", [true, []], () => firefox.run(async () => {
        const lost = [];
        let all = 0;
        for (const file of [...document.querySelectorAll("link[rel=localization]")].map(link => link.getAttribute("href"))) {
            const text = ["resource:///", "resource://gre/"].map(place => {
                try {
                    return Cu.readUTF8URI(Services.io.newURI(`${place}localization/en-US/${file}`));
                } catch {
                    return null;
                }
            }).find(text => text !== null) ?? "";
            const ids = [...text.matchAll(/^([a-zA-Z][\w-]*) *=/gm)].map(([, id]) => id);
            const messages = await document.l10n.formatMessages(ids.map(id => ({ id, args: { popupCount: 1, count: 1, tabCount: 1, windowCount: 1 } })));
            lost.push(...ids.filter((id, at) => !messages[at]));
            all += ids.length;
        }
        return [all > 2000, lost];
    }));

    // --- when something of it breaks -----------------------------------------------------------------------------------------------------------------------------------
    let outside = "";
    firefox.program.stderr.on("data", text => { outside += text; });
    await click(".our-page", "docs");
    await past();
    await firefox.run(() => ChromeUtils.importESModule("resource://miracle/window/window.mjs").frameOf(window).layers.front.draw = () => { throw new Error("on purpose, the history"); });
    await click(".our-page", "location");
    await press(CMD, "h");
    await sees("a broken page of ours says so and closes, and the window goes on", [null, "That didn't open", "Short film"], () => see("layer", "said", "name"));
    await firefox.run(() => {
        ChromeUtils.importESModule("resource://miracle/window/window.mjs").frameOf(window).head.draw = () => { throw new Error("on purpose, at https://somewhere.example/page?who=me"); };
        gBrowser.selectedTab = gBrowser.visibleTabs.find(({ label }) => label === "docs");
    });
    await sees("a broken window is Firefox's own again, with every page", [false, 0, true, true, true], () => firefox.run(() => [document.documentElement.hasAttribute("our-window"), document.querySelectorAll('[class^="our-"]').length,
        document.querySelector("#TabsToolbar").checkVisibility(), gBrowser.visibleTabs.some(tab => tab.label === "location"), [...document.querySelectorAll("notification-message")].some(bar => bar.message?.includes("didn't work"))]));
    await firefox.quit();
    await sees("no picture waits any longer than the browser is open", false, () => existsSync(pulled));
    await sees("the journal hears what went wrong, and not where somebody was", [["MiracleOS: Error: on purpose, the history", "MiracleOS: our window didn't work: Error: on purpose, at …"], false], () => [[...new Set(outside.split("\n").filter(line => line.startsWith("MiracleOS: ")).map(line => line.split(" < ")[0]))], outside.includes("somewhere")]);
} catch (error) {
    fail(`it broke off: ${error.stack}`);
}
await finish(ours, "the window", line => line.includes("on purpose"));
