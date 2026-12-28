// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// start.mjs: what our browser does when it starts
// =============================================================================
// miracle.cfg runs this very early, when there is no window yet and not even the folder
// of the person. So most of it waits for the pages of the last time.
// =============================================================================
import { part } from "./parts.mjs";

const { BrowserDOMWindow } = part("resource:///modules/BrowserDOMWindow.sys.mjs");
const { NativeManifests } = part("resource://gre/modules/NativeManifests.sys.mjs");
const { PrivateBrowsingUtils } = part("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");
const { SessionStartup } = part("moz-src:///browser/components/sessionstore/SessionStartup.sys.mjs");
const { setTimeout } = part("resource://gre/modules/Timer.sys.mjs");
const BACK = "sessionstore-windows-restored", BITWARDEN = "{446900e4-71c2-419f-a6a7-df9c091e268b}";
const ours = name => ChromeUtils.importESModule(`resource://miracle/${name}.mjs`);

// Its own name, in every sentence, and its own picture.
L10nRegistry.getInstance().registerSources([new L10nFileSource("9-miracle", "app", Services.locale.availableLocales, "resource://miracle/name/")]);
const names = Services.dirsvc.get("GreD", Ci.nsIFile);
["miracle", "name", "chrome.manifest"].forEach(step => names.append(step));
// The picture is found from where the file really is, and "miracle" is a link to there.
names.normalize();
Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(names);

// Bitwarden asks the system where the passwords are. Whoever is signed in to a box has them
// there, and doesn't have to type its address.
const lookup = NativeManifests.lookupManifest;
NativeManifests.lookupManifest = async function (type, name, context) {
    if (type === "storage" && name === BITWARDEN) {
        const account = await ours("account").signedIn(), base = account && ours("account").vaultOf(account);
        if (base)
            return { manifest: { data: { environment: { base } } } };
    }
    return lookup.call(this, type, name, context);
};

// A link from another app opens in the project somebody is in. Firefox takes the window that was
// used last, and that one can be in another project, where nobody sees it. If an empty page is in
// front there, the link goes into that one.
const { openURI } = BrowserDOMWindow.prototype, { OPEN_EXTERNAL, OPEN_DEFAULTWINDOW, OPEN_CURRENTWINDOW, OPEN_NEWWINDOW } = Ci.nsIBrowserDOMWindow;
BrowserDOMWindow.prototype.openURI = function (address, info, where, flags, ...rest) {
    const pages = flags & OPEN_EXTERNAL && where === OPEN_DEFAULTWINDOW && !PrivateBrowsingUtils.isWindowPrivate(this.win) ? ours("sync").Sync.here?.pages : null;
    if (!pages)
        return openURI.call(this, address, info, where, flags, ...rest);
    const here = pages.windowHere(), window = here ?? this.win;
    const place = here === null ? OPEN_NEWWINDOW : pages.hasRoom(window) ? OPEN_CURRENTWINDOW : where;
    return window === this.win ? openURI.call(this, address, info, place, flags, ...rest) : window.browserDOMWindow.openURI(address, info, place, flags, ...rest);
};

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
heard(BACK).then(() => {
    const isLate = SessionStartup.willRestore() && [...Services.wm.getEnumerator("navigator:browser")].every(isPrivate);
    return ours("sync").Sync.start(PathUtils.join(PathUtils.profileDir, "miracle.sqlite"), ours("account").signedIn, isLate ? late() : null);
}).catch(error => console.error("MiracleOS:", error));
