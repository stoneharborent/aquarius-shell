// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// start.mjs: what our browser does when it starts
// =============================================================================
// miracle.cfg runs this very early, when there is no window yet and not even the folder
// of the person. So most of it waits for the pages of the last time.
// =============================================================================
import { complain } from "./complain.mjs";
import { part } from "./parts.mjs";

const { AppConstants } = part("resource://gre/modules/AppConstants.sys.mjs");
const { BrowserDOMWindow } = part("resource:///modules/BrowserDOMWindow.sys.mjs");
const { PrivateBrowsingUtils } = part("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");
const { SessionStartup } = part("moz-src:///browser/components/sessionstore/SessionStartup.sys.mjs");
const { setTimeout } = part("resource://gre/modules/Timer.sys.mjs");
const READ = "sessionstore-state-read", BACK = "sessionstore-windows-restored";
const ours = name => ChromeUtils.importESModule(`resource://miracle/${name}.mjs`);

// Its own name, in every sentence, the words that it says differently (app/words.py), and its own picture.
const inside = (...steps) => {
    const file = Services.dirsvc.get("GreD", Ci.nsIFile);
    steps.forEach(step => file.append(step));
    return file;
};
Services.io.getProtocolHandler("resource").QueryInterface(Ci.nsIResProtocolHandler).setSubstitution("miracle-words", Services.io.newFileURI(inside("words")));
L10nRegistry.getInstance().registerSources([new L10nFileSource("9-miracle", "app", Services.locale.availableLocales, "resource://miracle-words/")]);
// The picture is found from where the file really is, and "miracle" is a link to there.
const names = inside("miracle", "name", "chrome.manifest");
names.normalize();
Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(names);

// Bitwarden's way to the box, and our window around the pages.
const { look } = ours("passwords");
ours("window/window").start();

// A link from another app opens in the project somebody is in. Firefox takes the window that was
// used last, and that one can be in another project, where nobody sees it. If an empty page is in
// front there, the link goes into that one.
const { openURI, createContentWindowInFrame } = BrowserDOMWindow.prototype, { OPEN_EXTERNAL, OPEN_DEFAULTWINDOW, OPEN_CURRENTWINDOW, OPEN_NEWWINDOW } = Ci.nsIBrowserDOMWindow;
BrowserDOMWindow.prototype.openURI = function (address, info, where, flags, ...rest) {
    const pages = flags & OPEN_EXTERNAL && where === OPEN_DEFAULTWINDOW && !PrivateBrowsingUtils.isWindowPrivate(this.win) ? ours("sync").Sync.here?.pages : null;
    if (!pages)
        return openURI.call(this, address, info, where, flags, ...rest);
    const here = pages.windowHere(), window = here ?? this.win;
    const place = here === null ? OPEN_NEWWINDOW : pages.hasRoom(window) ? OPEN_CURRENTWINDOW : where;
    const opened = window === this.win ? openURI.call(this, address, info, place, flags, ...rest) : window.browserDOMWindow.openURI(address, info, place, flags, ...rest);
    // The empty page left the keys to the address field.
    if (place === OPEN_CURRENTWINDOW) {
        ours("coming").ask(window.gBrowser.selectedBrowser, address.spec);
        window.gBrowser.selectedBrowser.focus();
    }
    return opened;
};
// And this is a link in a page that wants a page of its own.
BrowserDOMWindow.prototype.createContentWindowInFrame = function (address, ...rest) {
    const browser = createContentWindowInFrame.call(this, address, ...rest);
    if (browser)
        ours("coming").openedByPage(browser, address);
    return browser;
};

// Firefox has read what was open the last time, and no window is drawn yet. What stands in this text when
// we are done is what comes back.
Services.obs.addObserver(function read(text) {
    Services.obs.removeObserver(read, READ);
    try {
        text.QueryInterface(Ci.nsISupportsString);
        const state = JSON.parse(text.data || "{}"), project = ours("projects").openProject(), { gather, sizeOf } = ours("last");
        if (!state.windows?.length)
            return;
        if (project && gather(state, project.key))
            text.data = JSON.stringify(state);
        // In here Firefox looks how large the first window has to be.
        for (const [name, value] of Object.entries(sizeOf(state.windows[0])))
            Services.xulStore.setValue(AppConstants.BROWSER_CHROME_URL, "main-window", name, String(value));
    } catch (error) {
        complain(error);
    }
}, READ);

const isPrivate = window => PrivateBrowsingUtils.isWindowPrivate(window);
const heard = (topic, isIt = () => true) => new Promise(done => Services.obs.addObserver(function hear(window) {
    if (isIt(window)) {
        Services.obs.removeObserver(hear, topic);
        done();
    }
}, topic));
// Firefox says when the windows of the last time are back. Whoever begins with a private window doesn't
// have them yet. They come with the first one that isn't private, and then it says so again, unless
// that one is closed at once.
async function late() {
    const again = heard(BACK);
    await heard("browser-delayed-startup-finished", window => !isPrivate(window));
    await Promise.race([again, new Promise(over => setTimeout(over, 5000))]);
}
async function who() {
    const account = await ours("account").signedIn();
    look(account);
    return account;
}
heard(BACK).then(() => {
    const isLate = SessionStartup.willRestore() && [...Services.wm.getEnumerator("navigator:browser")].every(isPrivate);
    return ours("sync").Sync.start(PathUtils.join(PathUtils.profileDir, "miracle.sqlite"), who, isLate ? late() : null);
}).catch(complain);
