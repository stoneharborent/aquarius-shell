// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// settings.mjs: the page with the settings
// =============================================================================
// What somebody may want to change, in plain words and in rows like those of the
// desktop's own settings (miracle/SettingRow.qml). Firefox has hundreds more, and the last
// row leads there.
// =============================================================================
import { hasDrive, vaultOf } from "../account.mjs";
import { BITWARDEN, bringBack } from "../passwords.mjs";
import { complain } from "../complain.mjs";
import { part } from "../parts.mjs";
import { engines, isOn, searchWith, turn } from "../settings.mjs";
import { forget, sites } from "../site.mjs";
import { Sync } from "../sync.mjs";
import { clearRows } from "./history.mjs";
import { Layer } from "./layer.mjs";

const FILES = "miracleos-files", { prefs } = Services;
const FOLDER = "browser.download.dir", CUSTOM = "browser.download.folderList", ASKS = "browser.download.useDownloadDir";
const STATES = {
    nowhere: "This computer doesn't have Miracle Drive yet. With it, your history, favorites, pages and settings are the same on all your devices.",
    alone: "Sign in to Miracle Drive in Files. Then your history, favorites, pages and settings are the same on all your devices.",
    busy: "Connected. Your history, favorites, pages and settings are the same on all your devices.",
    fine: "Connected. Your history, favorites, pages and settings are the same on all your devices.",
    away: "It can't be reached right now. As soon as it can, everything catches up by itself.",
    "signed out": "It doesn't know this computer anymore. Sign in to Miracle Drive in Files again.",
    refused: "Something doesn't fit there. The browser tries again every minute, and nothing is lost here.",
};
const WITHOUT = "This browser doesn't save any. With Miracle Drive, your box keeps them and Bitwarden fills them in. Until then you can add a password app yourself, under Add-ons.";

// Which browser the links from other apps go to. The system finds ours by the command that starts it.
const shell = () => Cc["@mozilla.org/browser/shell-service;1"].getService(Ci.nsIShellService);
async function openFiles() {
    const { Subprocess } = part("resource://gre/modules/Subprocess.sys.mjs");
    await Subprocess.call({ command: await Subprocess.pathSearch(FILES), arguments: [] });
}

export class Choices extends Layer {
    constructor(frame) {
        super(frame, "Settings");
        const { window, pieces } = frame, clear = pieces.push("Clear…", () => frame.pop(clearRows(frame), clear));
        this.shows = [];
        this.sheet = pieces.make("div.our-settings", {},
            this.words("Searching"),
            this.engine(),
            this.words("Your privacy"),
            this.switch("Keep trackers out", "They follow you from site to site to learn what you do", () => isOn("blocksTrackers"), is => turn("blocksTrackers", is)),
            this.switch("Extra protection", "Makes it much harder for a website to break in. Pages are a little slower.", () => isOn("enhancedSecurity"), is => turn("enhancedSecurity", is)),
            this.sites(),
            this.row("Clear your history", "And what sites have stored here in that time", clear),
            this.words("Your box"),
            this.box(),
            this.passwords(),
            this.words("Downloads"),
            this.folder(),
            this.switch("Ask me every time", "Where a file goes, and what it is called", () => !prefs.getBoolPref(ASKS, true), is => prefs.setBoolPref(ASKS, !is)),
            this.words("This browser"),
            this.standard(),
            this.row("Add-ons", "Small programs that add something to the browser", pieces.push("Open", () => window.BrowserAddonUI.openAddonsMgr("addons://list/extension"))),
            this.row("Everything else", "The long list of Firefox, for those who want to turn every knob", pieces.push("Open", () => window.openPreferences())),
            this.row("What is inside", `Mozilla's Firefox ${Services.appinfo.version} shows the pages. The window around them, and the way to your box, are ours.`, pieces.push("Licenses", () => window.openTrustedLinkIn("about:license", "tab"))));
        this.body.append(this.sheet);
        Services.obs.addObserver(this.hears = () => this.isOpen && this.draw(), "miracle-sync");
        window.addEventListener("unload", () => Services.obs.removeObserver(this.hears, "miracle-sync"), { once: true });
    }
    open() {
        this.isOpen = true;
    }
    shut() {
        this.isOpen = false;
    }
    draw() {
        for (const show of this.shows)
            Promise.resolve(show()).catch(complain);
    }
    // `show` brings it in line with how things are, now and whenever something changes.
    keep(row, show) {
        this.shows.push(show);
        return row;
    }
    async change(work) {
        try {
            await work();
        } catch (error) {
            complain(error);
        }
        this.draw();
    }

    // --- the kinds of rows ------------------------------------------------------------------------------
    words(text) {
        return this.frame.pieces.make("h2.our-title", {}, text);
    }
    row(title, about, ...inside) {
        const { pieces } = this.frame;
        inside.filter(({ textContent: words }) => words).forEach(one => pieces.tell(one, one.textContent, title));
        return pieces.make("div.our-setting", {}, pieces.make("div.our-two", {}, pieces.make("b.our-what", {}, title), pieces.make("span.our-about", {}, about)), ...inside);
    }
    // Where its second line is.
    about(row) {
        return row.querySelector(".our-about");
    }
    switch(title, about, is, does) {
        const { pieces } = this.frame, one = pieces.toggle(title, () => this.change(() => does(!is())));
        return this.keep(this.row(title, about, one), () => one.setAttribute("aria-checked", is()));
    }
    // One that opens a list below itself. `read` gives { value, items }.
    list(title, about, read, item) {
        const { pieces } = this.frame, value = pieces.make("span.our-value"), place = pieces.make("div.our-options", { hidden: true, role: item.role ?? "group", "aria-label": title });
        const head = pieces.make("button.our-setting.our-opens", { "aria-expanded": "false", "aria-description": about, click: () => {
            place.hidden = !place.hidden;
            head.setAttribute("aria-expanded", !place.hidden);
        } }, pieces.make("span.our-two", {}, pieces.make("b.our-what", {}, title), pieces.make("span.our-about", {}, about)), value, pieces.glyph("right", 14));
        return this.keep(pieces.make("div.our-group", {}, head, place), async () => {
            const { value: text, items } = await read();
            pieces.write(value, text);
            pieces.tell(head, title, text);
            head.disabled = items.length === 0;
            if (items.length === 0)
                place.hidden = true;
            pieces.fill(place, items, { id: ({ id }) => id, make: one => item.make(one), show: (row, one) => item.show(row, one) });
        });
    }

    // --- the rows ----------------------------------------------------------------------------------------
    engine() {
        const { pieces } = this.frame;
        return this.list("Search with", "What you type at the top goes there", async () => {
            const { chosen, names } = await engines();
            return { value: chosen, items: names.map(name => ({ id: name, isChosen: name === chosen })) };
        }, {
            role: "radiogroup",
            make: ({ id }) => pieces.make("button.our-option", { role: "radio", click: () => this.change(() => searchWith(id)) }, pieces.make("span.our-words", {}, id), pieces.glyph("tick", 17)),
            show: (row, { isChosen }) => row.setAttribute("aria-checked", isChosen),
        });
    }
    sites() {
        const { pieces } = this.frame;
        return this.list("Sites with rules of their own", "Set them with the lock beside the address", async () => {
            const all = await sites();
            return { value: all.length === 0 ? "None" : String(all.length), items: all.map(one => ({ id: one.host, ...one })) };
        }, {
            make: ({ host }) => pieces.make("div.our-option", {}, pieces.make("span.our-words", {}, host), pieces.make("span.our-words.our-about"),
                pieces.name(pieces.button("our-small", "", () => this.change(() => forget(host)), pieces.glyph("cross", 13)), "Like every other site again", host)),
            show: (row, { words }) => pieces.write(row.children[1], words),
        });
    }
    box() {
        const { pieces } = this.frame, files = pieces.push("Open Files", () => openFiles().catch(complain)), row = this.row("Your devices", "", files);
        return this.keep(row, async () => {
            const there = await hasDrive(), { state: now = "alone", account } = Sync.here ?? {}, state = now === "alone" && !there ? "nowhere" : now;
            pieces.write(row.querySelector(".our-what"), account ? new URL(account.server).hostname : "Your devices");
            pieces.write(this.about(row), STATES[state]);
            files.hidden = state !== "alone" && state !== "signed out";
        });
    }
    passwords() {
        const { frame: { window, pieces } } = this, { AddonManager } = part("resource://gre/modules/AddonManager.sys.mjs"), row = this.row("Passwords", ""), button = pieces.push("", () => this.change(() => this.next?.()));
        row.append(button);
        return this.keep(row, async () => {
            const { account } = Sync.here ?? {}, vault = account && vaultOf(account), warden = await AddonManager.getAddonByID(BITWARDEN), there = account || await hasDrive();
            const [about, text, next] = warden ? [vault ? "Bitwarden keeps them in your box and fills them in" : "Bitwarden fills them in", "Set up Bitwarden", () => window.openTrustedLinkIn(warden.optionsURL, "tab")]
                : vault ? ["Bitwarden can keep them in your box and fill them in", "Bring Bitwarden", () => bringBack(account)]
                : [there ? "Your box keeps them. Once you are signed in there, Bitwarden comes by itself and fills them in." : WITHOUT, "", null];
            this.next = next;
            pieces.write(this.about(row), about);
            pieces.write(button, text);
            button.hidden = !next;
        });
    }
    folder() {
        const { frame: { window, pieces } } = this, { Downloads } = part("resource://gre/modules/Downloads.sys.mjs"), row = this.row("Where they go", "", pieces.push("Choose…", async () => {
            const picker = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
            picker.init(window.browsingContext, "Where your downloads go", Ci.nsIFilePicker.modeGetFolder);
            if (await new Promise(done => picker.open(done)) !== Ci.nsIFilePicker.returnOK)
                return;
            prefs.setComplexValue(FOLDER, Ci.nsIFile, picker.file);
            prefs.setIntPref(CUSTOM, 2);
            this.draw();
        }));
        return this.keep(row, async () => pieces.write(this.about(row), (await Downloads.getPreferredDownloadsDirectory()).replace(Services.dirsvc.get("Home", Ci.nsIFile).path, "Home").replaceAll("/", " › ")));
    }
    standard() {
        const { pieces } = this.frame, button = pieces.push("Open links here", () => this.change(() => shell().setDefaultBrowser(false))), row = this.row("Links from other apps", "", button);
        return this.keep(row, () => {
            const is = shell().isDefaultBrowser(false);
            pieces.write(this.about(row), is ? "They open here" : "They open in another browser");
            button.hidden = is;
        });
    }
}
