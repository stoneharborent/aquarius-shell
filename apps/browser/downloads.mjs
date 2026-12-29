// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// downloads.mjs: the files that came from the web
// =============================================================================
// Firefox fetches them and remembers them. This says what there is, without a word on how
// that looks. A private window only knows its own, and forgets them when it closes.
//
// Nothing that was fetched is ever opened or started by itself.
// =============================================================================
import { part } from "./parts.mjs";

const { Downloads } = part("resource://gre/modules/Downloads.sys.mjs");
const { DownloadHistory } = part("resource://gre/modules/DownloadHistory.sys.mjs");
const { DownloadPaths } = part("resource://gre/modules/DownloadPaths.sys.mjs");
const { FileUtils } = part("resource://gre/modules/FileUtils.sys.mjs");
const { PlacesUtils } = part("resource://gre/modules/PlacesUtils.sys.mjs");

const { history } = PlacesUtils, PACKED = /\.(zip|7z|rar|tar|gz|bz2|xz|zst|iso|dmg)$/i, SIGNS = { video: "video", image: "photo", audio: "sound" };
const timeOf = ({ startTime, endTime }) => Number(startTime ?? endTime ?? 0);

function signOf(name) {
    if (PACKED.test(name))
        return "box";
    try {
        const type = Cc["@mozilla.org/mime;1"].getService(Ci.nsIMIMEService).getTypeFromExtension(name.split(".").at(-1));
        return SIGNS[type.split("/")[0]] ?? "page";
    } catch {
        return "page";
    }
}
// "asks" is one that Firefox thinks is dangerous. It lies there under another name until somebody decides.
function stateOf({ stopped, succeeded, deleted, target, error, hasBlockedData, hasPartialData }) {
    if (!stopped)
        return "runs";
    if (succeeded)
        return deleted || !target.exists ? "gone" : "here";
    if (error)
        return error.becauseBlockedByReputationCheck && hasBlockedData ? "asks" : "failed";
    return hasPartialData ? "rests" : "stopped";
}

// It is over when the file is here. Somebody who stops it knows that.
const fetch = one => one.start().catch(error => {
    if (!one.canceled)
        throw error;
});

export class Fetched {
    // `tell` hears that something is different.
    static async start(isPrivate, tell) {
        const fetched = new Fetched();
        Object.assign(fetched, { all: new Set(), paces: new WeakMap(), tell, sessionList: await Downloads.getList(isPrivate ? Downloads.PRIVATE : Downloads.PUBLIC) });
        fetched.list = isPrivate ? fetched.sessionList : await DownloadHistory.getList({ type: Downloads.PUBLIC });
        await fetched.list.addView(fetched);
        return fetched;
    }
    end() {
        return this.list.removeView(this);
    }
    onDownloadAdded(one) {
        this.all.add(one);
        this.tell();
    }
    onDownloadChanged() {
        this.tell();
    }
    onDownloadRemoved(one) {
        this.all.delete(one);
        this.tell();
    }

    // The last one first: { one, name, host, sign, state, done, size, part, left, at }.
    read(most = Infinity) {
        return [...this.all].sort((a, b) => timeOf(b) - timeOf(a)).slice(0, most).map(one => {
            const { target, source, currentBytes = 0, totalBytes = 0, hasProgress } = one, state = stateOf(one), name = target.path ? PathUtils.filename(target.path) : source.url;
            return {
                one, name, state, sign: signOf(name), host: URL.parse(source.originalUrl ?? source.url)?.hostname.replace(/^www\./, "") ?? "", at: new Date(timeOf(one)),
                done: currentBytes, size: state === "here" ? target.size ?? 0 : totalBytes, part: hasProgress && totalBytes > 0 ? currentBytes / totalBytes : 0, left: state === "runs" ? this.left(one) : 0,
            };
        });
    }
    // In seconds, or 0 if nobody knows. The web gets slower and faster all the time, so this follows it slowly.
    left(one) {
        const { speed, currentBytes, totalBytes } = one, now = speed > 0 && totalBytes > 0 ? (totalBytes - currentBytes) / speed : 0, before = this.paces.get(one) ?? 0;
        const left = now && before ? before + (now - before) * .2 : now;
        this.paces.set(one, left);
        return left;
    }
    // Whether the files are still where they were.
    look(items) {
        return Promise.all(items.filter(({ state }) => state === "here" || state === "gone").map(({ one }) => one.refresh()));
    }

    // --- what somebody does with it -----------------------------------------------------------------
    async open({ one }) {
        await (one.launch ? one : await Downloads.createDownload(one)).launch();
    }
    show({ one }) {
        new FileUtils.File(one.target.path).reveal();
    }
    rest({ one }) {
        return one.cancel();
    }
    // Nothing half stays behind.
    async stop({ one }) {
        await one.cancel();
        await one.removePartialData();
    }
    // Goes on where it was. One that was done, or is from an earlier day, begins anew. If there is a file
    // with its name by now, it gets another one.
    async again({ one }) {
        if (one.start && !one.succeeded) {
            await fetch(one).catch(async error => {
                if (error.result !== Cr.NS_ERROR_NOT_RESUMABLE)
                    throw error;
                // That site can't go on in the middle, so it comes from the beginning.
                await one.removePartialData();
                await fetch(one);
            });
            return;
        }
        const target = DownloadPaths.createNiceUniqueFile(new FileUtils.File(one.target.path)), fresh = await Downloads.createDownload({ source: { url: one.source.url }, target });
        await this.sessionList.add(fresh);
        await this.sessionList.remove(one);
        await fetch(fresh);
    }
    allow({ one }) {
        return one.unblock();
    }
    // Only off the list. The file stays, unless it is a dangerous one.
    async drop({ one }) {
        const { url } = one.source;
        if (URL.canParse(url) && history.canAddURI(Services.io.newURI(url)))
            await history.remove(url);
        if (one.hasBlockedData)
            await one.confirmBlock();
        await this.sessionList.remove(one);
        await one.finalize(true);
    }
    async clear() {
        this.sessionList.removeFinished();
        if (this.list !== this.sessionList)
            await history.removeVisitsByFilter({ transition: history.TRANSITIONS.DOWNLOAD });
    }
}
