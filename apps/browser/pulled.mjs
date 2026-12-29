// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pulled.mjs: a picture that somebody pulls out of a page
// =============================================================================
// Firefox only says where such a picture is in the web, and a folder can't do anything with
// that. Here the picture itself comes along as a file, the way the site has sent it.
//
// It waits in the memory of the computer and never on the disk, because it may be from a private
// window. The last few stay until the browser is closed: another app may ask something first,
// for example what to do with one that has the same name.
//
// Some pages throw a picture away as soon as it shows, and some computers have lost their way into
// the web by then. Then it is painted once more, from what is on the screen.
//
// Other pages hear where it is in the web, as before, and don't get the file. Otherwise a page
// could look at what another one shows only to this person.
// =============================================================================
import { complain } from "./complain.mjs";
import { part } from "./parts.mjs";

const { DownloadPaths } = part("resource://gre/modules/DownloadPaths.sys.mjs");
const { FileUtils } = part("resource://gre/modules/FileUtils.sys.mjs");
const { NetUtil } = part("resource://gre/modules/NetUtil.sys.mjs");
const { PrivateBrowsingUtils } = part("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");
const { PERSIST_FLAGS_FROM_CACHE, PERSIST_FLAGS_AUTODETECT_APPLY_CONVERSION, PERSIST_FLAGS_FAIL_ON_BROKEN_LINKS } = Ci.nsIWebBrowserPersist;
const ADDRESS = "application/x-moz-file-promise-url", NAME = "application/x-moz-file-promise-dest-filename", SEEN = "application/x-moz-nativeimage";
const FROM = ["https:", "http:", "data:", "blob:"], NAMELESS = ["data:", "blob:"], LONG = 60, MANY = 8;
const KINDS = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
const room = PathUtils.join(Services.env.get("XDG_RUNTIME_DIR") || PathUtils.tempDir, "pulled-pictures");

// Only the name of the error: the rest of it has the name of the picture in it, or of the page.
const tell = error => complain("a picture that was pulled out of a page:", error.name);
const clear = folder => IOUtils.remove(folder, { recursive: true, ignoreAbsent: true }).catch(tell);
let kept = null;                        // [{ folder, window }], the last one at the end

// The same way as "Save Image As", so it mostly comes out of what the browser has at hand.
function save(address, file, { contentPrincipal, cookieJarSettings, documentURI }, isPrivate) {
    const saver = Cc["@mozilla.org/embedding/browser/nsWebBrowserPersist;1"].createInstance(Ci.nsIWebBrowserPersist), asks = Cc["@mozilla.org/referrer-info;1"].createInstance(Ci.nsIReferrerInfo);
    asks.init(Ci.nsIReferrerInfo.EMPTY, true, documentURI);
    saver.persistFlags = PERSIST_FLAGS_FROM_CACHE | PERSIST_FLAGS_AUTODETECT_APPLY_CONVERSION | PERSIST_FLAGS_FAIL_ON_BROKEN_LINKS;
    return new Promise((done, fail) => {
        const { STATE_STOP, STATE_IS_NETWORK } = Ci.nsIWebProgressListener;
        saver.progressListener = {
            QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener"]),
            onStateChange(progress, request, state, status) {
                if (state & STATE_STOP && state & STATE_IS_NETWORK)
                    Components.isSuccessCode(status) ? done() : fail(Components.Exception("", status));
            },
            onProgressChange() {}, onLocationChange() {}, onStatusChange() {}, onSecurityChange() {}, onContentBlockingEvent() {},
        };
        saver.saveURI(address, contentPrincipal, 0, asks, cookieJarSettings, null, null, new FileUtils.File(file), Ci.nsIContentPolicy.TYPE_IMAGE, isPrivate);
    });
}
function paint(seen, kind) {
    const all = Cc["@mozilla.org/image/tools;1"].getService(Ci.imgITools).encodeImage(seen, kind);
    return new Uint8Array(NetUtil.readInputStream(all, all.available()));
}

// It gets its name once all of it is there: half a picture would look like a whole one.
async function bring(folder, name, saves, seen) {
    const coming = PathUtils.join(folder, ".coming"), kind = KINDS[name.split(".").pop().toLowerCase()];
    await IOUtils.makeDirectory(folder, { permissions: 0o700 });
    try {
        await saves(coming);
    } catch (error) {
        if (!seen || !kind)
            throw error;
        await IOUtils.write(coming, paint(seen, kind));
    }
    await IOUtils.move(coming, PathUtils.join(folder, name));
}

function pull(window, { target: browser, dataTransfer: data }) {
    // Firefox begins twice, the first time with empty hands.
    const types = data.mozItemCount ? data.mozTypesAt(0) : null, has = type => types.contains(type) ? data.mozGetDataAt(type, 0) : null;
    if (browser.localName !== "browser" || !types?.contains(ADDRESS))
        return;
    const address = URL.parse(has(ADDRESS)), isPrivate = PrivateBrowsingUtils.isWindowPrivate(window);
    if (!FROM.includes(address?.protocol))
        return;
    const folder = PathUtils.join(room, Services.uuid.generateUUID().toString().slice(1, 9)), given = has(NAME) || "picture";
    // Firefox would call every one of these "Untitled". The name of the page says at least where it was.
    const name = DownloadPaths.sanitize(NAMELESS.includes(address.protocol) && browser.contentTitle ? given.replace(/^.*(?=\.)/, () => browser.contentTitle.slice(0, LONG)) : given);
    bring(folder, name, file => save(address.URI, file, browser, isPrivate), has(SEEN)).catch(tell);
    kept.push({ folder, window });
    if (kept.length > MANY)
        clear(kept.shift().folder);
    // Whoever is outside of the browser gets this one, and pages get "text/uri-list" with the one in the web.
    data.mozSetDataAt("text/x-moz-url", `${PathUtils.toFileURI(PathUtils.join(folder, name))}\n${name}`, 0);
    ["text/x-moz-url-data", "text/x-moz-url-desc"].forEach(type => data.mozClearDataAt(type, 0));
}

export function letPicturesCome(window) {
    if (!kept) {
        kept = [];
        clear(room);                    // of a browser that fell
        IOUtils.profileBeforeChange.addBlocker("MiracleOS: pictures that were pulled out of pages", () => clear(room));
    }
    window.addEventListener("dragstart", event => {
        try {
            pull(window, event);
        } catch (error) {
            tell(error);                // then it goes the way Firefox does it
        }
    }, true);
    if (PrivateBrowsingUtils.isWindowPrivate(window))
        window.addEventListener("unload", () => {
            kept.filter(one => one.window === window).forEach(({ folder }) => clear(folder));
            kept = kept.filter(one => one.window !== window);
        }, { once: true });
}
