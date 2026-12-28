// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Our own browser: what there is to show in a window
// =============================================================================
// The pages with their pictures, the other projects, the favorites and the history, as the
// window gets them to draw. A pretend desktop, a pretend phone and a pretend box are there
// too, because half of it comes from them.
//
//   node tests/browser-shown-tests.mjs /usr/lib64/firefox
// =============================================================================
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import * as r from "../apps/browser/records.mjs";
import { through } from "./firefox.mjs";
import { OurBrowser } from "./our-browser.mjs";
import { Device, PretendBox } from "./pretend-box.mjs";

const ours = new OurBrowser(), wait = time => new Promise(over => setTimeout(over, time));
let failed = 0, done = 0, firefox;
// Looks again and again for a while, because everything takes a moment in a browser.
async function sees(what, wanted, look, time = 5000) {
    done++;
    let found;
    for (const end = Date.now() + time; ; await wait(100)) {
        found = await look();
        if (JSON.stringify(found) === JSON.stringify(wanted))
            return;
        if (Date.now() > end)
            break;
    }
    failed++;
    console.log(`  FAIL ${what}: got ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`);
}

// --- the desktop, the sites and the phone ---------------------------------------------------------------
const settings = join(ours.home, ".config/miracleos"), commands = join(ours.place, "commands"), names = { "short-film": "Short film", family: "Family channel", novel: "Novel" };
mkdirSync(settings, { recursive: true });
mkdirSync(commands);
function desktop(project) {
    writeFileSync(join(settings, "new.json"), JSON.stringify({ project, screens: { one: project }, projects: Object.fromEntries(Object.entries(names).map(([key, name]) => [key, { ...name && { name }, apps: [] }])) }));
    renameSync(join(settings, "new.json"), join(settings, "desktop.json"));
}
// Goes to the project it is asked for, like the real one. The one of the family is on the other screen.
const command = join(commands, "miracleos-desktop"), asked = () => readFileSync(join(commands, "asked"), "utf8").trim().split("\n").at(-1);
writeFileSync(join(commands, "asked"), "");
writeFileSync(command, `#!/bin/sh
echo "$*" >> "${commands}/asked"
sleep 0.2
case "$2" in
    family) sed 's/"screens":{/&"two":"family",/' ;;
    *) sed 's/"project":"[^"]*"/"project":"'"$2"'"/' ;;
esac < "${settings}/desktop.json" > "${settings}/new.json" && mv "${settings}/new.json" "${settings}/desktop.json"
`);
chmodSync(command, 0o755);

const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16"/></svg>';
const sites = createServer((request, answer) => {
    const name = request.url.slice(1);
    if (name === "picture.svg")
        answer.writeHead(200, { "Content-Type": "image/svg+xml" }).end(PICTURE);
    else if (name === "favicon.ico")
        answer.writeHead(404).end();
    else
        answer.writeHead(200, { "Content-Type": "text/html", "Set-Cookie": `${name}=1; Max-Age=9999` }).end(`<title>${name}</title>${name === "docs" ? '<link rel="icon" href="/picture.svg">' : ""}`);
});
await new Promise(ready => sites.listen(0, "127.0.0.1", ready));
const site = name => `http://127.0.0.1:${sites.address().port}/${name}`;

const box = new PretendBox(), phone = new Device(box), FILM = crypto.randomUUID(), CHANNEL = crypto.randomUUID(), NOVEL = crypto.randomUUID();
const page = (group, title, at) => ({ id: crypto.randomUUID(), group, url: site(title), title, seen: `2026-12-2${at}T10:00:00.000Z` });
const onPhone = async () => {
    await phone.sync();
    return r.sessionOf(phone.book);
};

// --- the browser --------------------------------------------------------------------------------------------
// What a window gets to draw, in short: `**` is the page in front, and one that sleeps stands in brackets.
const begin = () => firefox.run(() => {
    window.shown ??= new (ChromeUtils.importESModule("resource://miracle/shown.mjs").Shown)(window, () => window.told = (window.told ?? 0) + 1);
});
const shown = (...what) => firefox.run((...what) => {
    const { shown } = window, short = {
        pages: () => shown.pages.map(({ title, inFront, sleeps }) => sleeps ? `(${title})` : inFront ? `**${title}**` : title),
        others: () => shown.others.filter(({ count }) => count > 0).map(({ name, count }) => [name, count]),
        favorites: () => shown.favorites.map(({ title }) => title),
        favorite: () => shown.favorite?.title ?? null,
    };
    return what.map(name => (short[name] ?? (() => shown[name]))());
}, ...what);
const does = (name, ...given) => firefox.run((name, given) => void window.shown[name](...given), name, given);
const groupId = name => firefox.run(name => window.shown.others.find(one => one.name === name).id, name);
const go = address => firefox.run(async address => {
    const browser = gBrowser.selectedBrowser;
    browser.fixupAndLoadURIString(address, { triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}) });
    do
        await new Promise(over => setTimeout(over, 30));
    while (gBrowser.selectedTab.hasAttribute("busy") || browser.currentURI.spec !== address);
}, address);
const meet = () => firefox.run(async () => {
    const { here } = ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync;
    here.now();
    while (here.running)
        await new Promise(over => setTimeout(over, 20));
});
// Every window by the name it shows, and which one is in front.
const screen = () => firefox.run(() => {
    const { here } = ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync, { windows } = ChromeUtils.importESModule("resource://miracle/pages.mjs");
    return windows().map(window => here.pages.groups().find(({ id }) => id === here.pages.groupIn(window)).name);
});
async function intoFront() {
    await firefox.goTo(await firefox.run(() => {
        const { NavigableManager } = ChromeUtils.importESModule("chrome://remote/content/shared/NavigableManager.sys.mjs"), { windows } = ChromeUtils.importESModule("resource://miracle/pages.mjs");
        return NavigableManager.getIdForBrowsingContext(windows()[0].browsingContext);
    }));
    await begin();
}
const read = (...given) => firefox.run(async (...given) => (await ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync.here.visits.read(...given)).map(({ title }) => title), ...given);
const visits = (name, ...given) => firefox.run((name, given) => ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync.here.visits[name](...given.map(one => typeof one === "number" ? new Date(one) : one)), name, given);

try {
    mkdirSync(join(ours.home, ".local/state/aquarius-sync"), { recursive: true });
    writeFileSync(join(ours.home, ".local/state/aquarius-sync/session.json"), JSON.stringify({ server: await box.serve(), token: "good" }));
    phone.change(session => {
        session.groups.push({ id: FILM, name: "Short film" }, { id: CHANNEL, name: "Family channel" }, { id: NOVEL, name: "Novel" }, { id: crypto.randomUUID(), name: "Empty" });
        session.tabs.push(page(NOVEL, "chapter", 1), page(r.DEFAULT_GROUP, "news", 1), page(FILM, "location", 2), page(FILM, "casting", 3), page(CHANNEL, "music", 1), page(CHANNEL, "thumbnail", 2));
        session.favorites.push({ id: crypto.randomUUID(), title: "Docs", url: site("docs") }, { id: crypto.randomUUID(), title: "Mail", url: site("mail") });
    });
    const day = 86400000, noon = new Date(new Date().setHours(12, 0, 0, 0) - day);
    phone.book.absorb([["lens", 0, "Lens rental, 40 mm"], ["permit", 1, "Night permit"], ["tide", 2, "Tide table 100%"], ["premiere", 30, "The premiere"]].map(([name, days, title]) => r.historyRecord({ url: site(name), title, visitedAt: new Date(noon - days * day), visitCount: 1 })));
    await phone.sync();
    desktop("short-film");
    ours.make(process.argv[2] ?? "/usr/lib64/firefox");
    firefox = await ours.start({ port: 2834, prefs: through(9), env: { XDG_CURRENT_DESKTOP: "MiracleOS:GNOME", PATH: `${commands}:${process.env.PATH}` } });

    // --- a window of a project --------------------------------------------------------------------------------
    await begin();
    await sees("the window has the name of the project and its pages, and an empty one isn't a page", ["Short film", ["(location)", "(casting)"], true], () => shown("name", "pages", "isStart"));
    await sees("the other projects say how much is open in them", [[["Tabs", 1], ["Family channel", 2], ["Novel", 1]], ["Docs", "Mail"]], () => shown("others", "favorites"));
    const early = await firefox.run(() => {
        const { Sync } = ChromeUtils.importESModule("resource://miracle/sync.mjs"), { here } = Sync;
        Sync.here = null;
        const { name, pages, others, favorites } = window.shown;
        Sync.here = here;
        return [name, pages.length, others, favorites];
    });
    await sees("before the records are read there is a name, and there are pages", ["Short film", 2, [], []], () => early);

    // --- pictures ------------------------------------------------------------------------------------------------
    const picture = (list, at) => firefox.run((list, at) => window.shown[list][at].picture.replace(/^(moz-remote-image|data|page-icon):.*?(\w*)$/, "$1 $2"), list, at);
    await sees("where nobody was yet there is no picture", ["", ""], async () => [await picture("pages", 0), await picture("favorites", 0)]);
    await go(site("docs"));
    await sees("a page brings its own", ["**docs**", "moz-remote-image"], async () => [(await shown("pages"))[0].find(title => title.includes("docs")), (await picture("pages", 0)).split(" ")[0]]);
    await sees("a favorite has it too once somebody was there", ["page-icon docs", "Docs"], async () => [await picture("favorites", 0), ...await shown("favorite")]);
    phone.change(({ tabs }) => tabs.push(page(FILM, "docs", 4)));
    await phone.sync();
    await meet();
    await sees("and a page that sleeps", ["(docs)", "page-icon docs"], async () => [(await shown("pages"))[0].at(-1), await picture("pages", 3)]);

    const waking = await firefox.run(async () => {
        const seen = new Set(), before = gBrowser.selectedTab, { tab } = window.shown.pages.at(-1), look = () => {
            const { title, host, picture } = window.shown.pages.at(-1);
            seen.add([title, host, picture !== "", window.shown.isStart, window.shown.favorite?.title ?? ""].join());
        };
        gBrowser.selectedTab = tab;
        do {
            look();
            await new Promise(over => setTimeout(over, 3));
        } while (window.SessionStore.isTabRestoring(tab) || tab.hasAttribute("busy"));
        look();
        gBrowser.selectedTab = before;
        await ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync.here.pages.sleep(tab);
        return [...seen];
    });
    await sees("while it wakes up it keeps its name and its picture", ["docs,127.0.0.1,true,false,Docs"], () => waking);

    // --- what a page is doing ---------------------------------------------------------------------------------------
    const doing = () => firefox.run(() => {
        const { loads, sound, uses } = window.shown.pages[0];
        return [loads, sound, uses];
    });
    await firefox.run(() => {
        gBrowser.updateBrowserSharing(gBrowser.selectedBrowser, { webRTC: { sharing: "camera" } });
        gBrowser.selectedTab.toggleMuteAudio();
    });
    await sees("which one uses the camera, and which one is silent", [false, "off", "camera"], doing);
    await firefox.run(() => gBrowser.resetBrowserSharing(gBrowser.selectedBrowser));
    await sees("and when that is over", [false, "off", ""], doing);
    await firefox.run(() => {
        gBrowser.selectedTab = gBrowser.addTab("https://nowhere.example/map", { triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}) });
    });
    await sees("a page that can't be reached has the name of its site", "**nowhere.example**", async () => (await shown("pages"))[0].find(title => title.startsWith("**")));
    await firefox.run(() => gBrowser.removeTab(gBrowser.selectedTab));

    // --- the window hears of everything, once -------------------------------------------------------------------------
    const told = work => firefox.run(`async () => {
        await new Promise(over => setTimeout(over, 600));
        window.told = 0;
        (${work})();
        await new Promise(over => window.requestAnimationFrame(() => window.requestAnimationFrame(over)));
        return window.told;
    }`);
    await sees("ten changes at once are one", 1, () => told(() => {
        const other = gBrowser.tabs.find(tab => !tab.selected);
        for (let times = 0; times < 5; times++) {
            gBrowser.hideTab(other);
            gBrowser.showTab(other);
        }
    }));
    await sees("and nothing is none", 0, () => told(() => {}));

    // --- what somebody does --------------------------------------------------------------------------------------------
    await does("open");
    await sees("a new page is the start", [true, 4], async () => [(await shown("isStart"))[0], (await shown("pages"))[0].length]);
    await firefox.run(() => gBrowser.selectedTab = window.shown.pages[0].tab);
    await does("open");
    await sees("and one empty page is enough, with the cursor in the address", [true, 1, true], () => firefox.run(() => [window.shown.isStart, gBrowser.visibleTabs.filter(tab => window.isBlankPageURL(tab.linkedBrowser.currentURI.spec)).length, gURLBar.focused]));
    await firefox.run(() => window.shown.move(window.shown.pages[0].tab));
    await sees("a page can go to the end", ["location", "casting", "docs", "docs"], async () => (await onPhone()).tabs.filter(({ group }) => group === FILM).map(({ title }) => title));
    await firefox.run(() => window.shown.move(window.shown.pages[1].tab, window.shown.pages[0].tab));
    await sees("or before another one", ["casting", "location", "docs", "docs"], async () => (await onPhone()).tabs.filter(({ group }) => group === FILM).map(({ title }) => title));

    const starred = async () => (await onPhone()).favorites.map(({ title }) => title);
    await go(site("weather"));
    await does("star");
    await sees("the page in front becomes a favorite on every device", [["Docs", "Mail", "weather"], ["weather"]], async () => [await starred(), await shown("favorite")]);
    phone.change(({ favorites }) => favorites.push({ id: crypto.randomUUID(), title: "Weather twice", url: site("weather") }));
    await phone.sync();
    await meet();
    await does("star");
    await sees("and then it isn't one any more, also when two devices had added it", [["Docs", "Mail"], [null], 2], async () => [await starred(), await shown("favorite"), phone.book.all("Favorite").length]);

    // --- another project -------------------------------------------------------------------------------------------------
    await does("visit", await groupId("Family channel"));
    await sees("the desktop goes there too, and the browser gets a window there", ["project family miracleos-browser", ["Family channel", "Short film"]], async () => [asked(), await screen()]);
    await intoFront();
    await sees("with its pages, and the last one of the phone in front", ["Family channel", ["(music)", "**thumbnail**"], [["Tabs", 1], ["Short film", 5], ["Novel", 1]]], () => shown("name", "pages", "others"));
    await does("visit", await groupId("Short film"));
    await sees("back in the first one is the window from before", ["project short-film miracleos-browser", ["Short film", "Family channel"]], async () => [asked(), await screen()]);
    await intoFront();
    await does("visit", await groupId("Tabs"));
    await sees("a group without a project is shown right here", ["project short-film miracleos-browser", ["Tabs", "Family channel"], ["**news**"]], async () => [asked(), await screen(), ...await shown("pages")]);
    writeFileSync(command, "#!/bin/sh\nexit 1\n");
    await does("visit", await groupId("Short film"));
    await sees("the project somebody is in needs no way there", ["Short film", "Family channel"], screen);
    await does("visit", await groupId("Novel"));
    await sees("without an answer from the desktop another one is shown here, too", ["Novel", "Family channel"], screen);

    // --- where somebody was ------------------------------------------------------------------------------------------------
    await sees("the last page comes first", ["Lens rental, 40 mm", "Night permit", "Tide table 100%", "The premiere"], async () => (await read()).slice(-4));
    await sees("every word has to be there, in the name or in the address", [["Lens rental, 40 mm"], ["Night permit"], ["Tide table 100%"], []], () => Promise.all([read("RENTAL lens"), read("127.0.0.1 /permit night"), read("100%"), read("0%0")]));
    const steps = await firefox.run(async () => {
        const { visits } = ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync.here, found = [];
        for (let page = await visits.read("", null, 2); page.length > 0; page = await visits.read("", page.at(-1), 2))
            found.push(...page.map(({ id }) => id));
        return [found.length === new Set(found).size, JSON.stringify(found) === JSON.stringify((await visits.read()).map(({ id }) => id))];
    });
    await sees("page by page it is the same list", [true, true], () => steps);
    const past = async () => {
        await phone.sync();
        return phone.book.all("History").map(({ fields }) => fields.url.replace(site(""), "")).filter(name => ["lens", "permit", "tide", "premiere", "docs"].includes(name)).sort();
    };
    await firefox.run(async () => {
        const { visits } = ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync.here;
        await visits.drop((await visits.read("permit"))[0].id);
    });
    await sees("one that is thrown away is gone on the phone too", ["docs", "lens", "premiere", "tide"], past);
    const left = () => firefox.run(async (...pages) => {
        const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs"), found = [];
        for (const page of pages)
            found.push((await PlacesUtils.history.fetch(page, { includeVisits: true }))?.visits.length > 0);
        return [...found, Services.cookies.cookies.length > 0, Services.perms.getAllByTypes(["camera"]).length, Services.perms.getAllByTypes(["trackingprotection"]).length];
    }, site("docs"), site("tide"), site("permit"));
    await firefox.run(address => ["camera", "trackingprotection"].forEach(type => Services.perms.addFromPrincipal(Services.scriptSecurityManager.createContentPrincipal(Services.io.newURI(address), {}), type, Services.perms.ALLOW_ACTION)), "https://call.example");
    await sees("and in Firefox", [true, true, false, true, 1, 1], left);
    // Firefox throws old visits away by itself when there are too many. The records keep them for a year.
    await go(site("premiere"));
    await firefox.run(async () => {
        Services.prefs.setIntPref("places.history.expiration.max_pages", 0);
        const over = new Promise(done => Services.obs.addObserver(function seen() {
            Services.obs.removeObserver(seen, "places-expiration-finished");
            done();
        }, "places-expiration-finished"));
        Cc["@mozilla.org/places/expiration;1"].getService(Ci.nsIObserver).observe(null, "places-debug-start-expiration", "100");
        await over;
    });
    await sees("what Firefox forgets by itself stays on the phone, and what somebody sees again there is new", ["docs", "lens", "premiere", "premiere", "tide"], past);
    const stays = async () => {
        const { tabs, favorites } = await onPhone();
        return [tabs.map(({ title }) => title), favorites.map(({ title }) => title)];
    }, open = await stays();
    await visits("clear", new Date().setHours(0, 0, 0, 0));
    await sees("today is cleared, with what sites have stored today", [["lens", "premiere", "tide"], [false, true, false, false, 1, 1]], async () => [await past(), await left()]);
    await visits("clear");
    await sees("and then everything, but not what somebody set for a site", [[], [false, false, false, false, 0, 1]], async () => [await past(), await left()]);
    await sees("open pages and favorites stay", open, stays);

    // --- a private window -----------------------------------------------------------------------------------------------------
    await firefox.run(async () => {
        const window = OpenBrowserWindow({ private: true });
        await new Promise(there => Services.obs.addObserver(function seen(one) {
            if (one === window) {
                Services.obs.removeObserver(seen, "browser-delayed-startup-finished");
                there();
            }
        }, "browser-delayed-startup-finished"));
    });
    const handles = await firefox.send("WebDriver:GetWindowHandles");
    for (const handle of handles) {
        await firefox.goTo(handle);
        if (await firefox.run(() => PrivateBrowsingUtils.isWindowPrivate(window)))
            break;
    }
    await begin();
    await go(site("secret"));
    await sees("a private window knows its own pages and the favorites", ["Private", ["**secret**"], [], ["Docs", "Mail"]], () => shown("name", "pages", "others", "favorites"));
} catch (error) {
    failed++;
    console.log(`  FAIL it broke off: ${error.stack}`);
}
const wrong = (firefox?.said ?? "").split("\n").filter(line => /MiracleOS:|\/\/miracle|miracle\.cfg/.test(line));
if (wrong.length > 0) {
    failed++;
    console.log(`  FAIL something went wrong inside: ${wrong.slice(0, 5).join("\n")}`);
}
console.log(`  ${done - failed} of ${done} checks on what there is to show passed`);
await ours.remove();
process.exit(failed ? 1 : 0);
