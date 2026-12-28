// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// favorites.mjs: the favorites, and where Firefox keeps them
// =============================================================================
// Firefox has a folder for the bookmarks that are always in view. What lies directly in
// it are the favorites. Folders in it stay on this computer, because the other devices
// don't have any.
//
// The records have long ids and Firefox has short ones. A favorite of another device gets
// a short one made from its long one, and one that was made here the other way round.
// =============================================================================
import { complain } from "./complain.mjs";
import { part } from "./parts.mjs";
import { idsOf, isWeb, nameId, sessionOf, weave } from "./records.mjs";

const { PlacesUtils } = part("resource://gre/modules/PlacesUtils.sys.mjs");

const { bookmarks } = PlacesUtils, FOLDER = bookmarks.toolbarGuid, source = bookmarks.SOURCES.SYNC;

// Nine bytes are twelve letters.
export function short(id) {
    const bytes = nameId(id).replaceAll("-", "").match(/../g).slice(0, 9).map(pair => Number.parseInt(pair, 16));
    return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_");
}
const long = guid => nameId(`miracle-favorite|${guid}`);

export class Favorites {
    constructor(book, changed) {
        this.book = book;
        this.gone = new Set();          // thrown away here, and not written down yet
        this.hear = events => {
            for (const { type, guid, parentGuid, oldParentGuid } of events) {
                if (type === "bookmark-removed" && parentGuid === FOLDER || type === "bookmark-moved" && oldParentGuid === FOLDER && parentGuid !== FOLDER)
                    this.gone.add(guid);
                else if (type === "bookmark-added" || type === "bookmark-moved")
                    this.gone.delete(guid);
            }
            changed();
        };
        PlacesObservers.addListener(["bookmark-added", "bookmark-removed", "bookmark-moved", "bookmark-title-changed", "bookmark-url-changed"], this.hear);
    }
    // What is in the folder, with the ids of both sides.
    async here() {
        const known = new Map(this.book.all("Favorite").map(({ id }) => [short(id), id]));
        const { children = [] } = await PlacesUtils.promiseBookmarksTree(FOLDER);
        return children.filter(one => one.type === PlacesUtils.TYPE_X_MOZ_PLACE && isWeb(one.uri)).map(({ guid, index, title, uri }) => ({ guid, index, id: known.get(guid) ?? long(guid), title, url: uri }));
    }
    // --- what somebody does with them -------------------------------------------------------------
    // In front of `next`, or behind all others when that is null. One that is there already only moves when
    // somebody says where to.
    async add({ title, url }, next) {
        const here = await this.here(), old = here.find(one => one.url === address(url)), index = here.find(({ id }) => id === next)?.index ?? bookmarks.DEFAULT_INDEX;
        if (!old)
            await bookmarks.insert({ parentGuid: FOLDER, title, url, index });
        else if (next !== undefined && next !== old.id)
            await bookmarks.update({ guid: old.guid, parentGuid: FOLDER, index: old.index < index ? index - 1 : index });
    }
    async remove({ url }) {
        for (const { guid } of (await this.here()).filter(one => one.url === address(url)))
            await bookmarks.remove(guid);
    }

    // --- the folder and the records ---------------------------------------------------------------
    async look() {
        const here = await this.here(), found = new Map(here.map(one => [one.id, one])), records = this.book.all("Favorite");
        const gone = new Set([...this.gone].flatMap(guid => [long(guid), ...records.map(({ id }) => id).filter(id => short(id) === guid)]));
        this.gone.clear();
        // One that two devices added has two records and is only shown once. The other one stays as it is:
        // if every device threw one away, both would be gone. But when somebody throws away the one
        // they see, the other one must not take its place.
        const thrown = new Set(records.filter(({ id }) => gone.has(id)).map(({ fields }) => address(fields.url)));
        records.filter(({ id, fields }) => !found.has(id) && thrown.has(address(fields.url))).forEach(({ id }) => gone.add(id));
        const shown = new Map(sessionOf(this.book).favorites.map(one => [one.id, one]));
        return weave(idsOf(this.book, "Favorite").filter(id => !gone.has(id)), [here.map(({ id }) => id)]).map(id => {
            const { title, url } = this.book.records.get(id)?.fields ?? {}, one = found.get(id);
            return { id, title: one && one.title !== shown.get(id)?.title ? one.title : title, url: one && one.url !== address(url) ? one.url : url };
        });
    }
    // Brings the folder to what the records say.
    async show() {
        const here = new Map((await this.here()).map(one => [one.id, one])), wanted = sessionOf(this.book).favorites.filter(one => isWeb(one.url) && !this.gone.has(short(one.id)) && !this.gone.has(here.get(one.id)?.guid)), guids = [];
        for (const { id, title, url } of wanted) {
            const old = here.get(id), guid = old?.guid ?? short(id);
            try {
                if (!old)
                    await bookmarks.insert({ guid, parentGuid: FOLDER, title, url, source });
                else if (old.title !== title || old.url !== address(url))
                    await bookmarks.update({ guid, title, url, source });
                guids.push(guid);
            } catch (error) {
                complain(error);         // the others still get there
            }
        }
        for (const { id, guid } of here.values())
            if (this.book.records.get(id)?.deletedAt)
                await bookmarks.remove(guid, { source });
        if (guids.length > 1)
            await bookmarks.reorder(FOLDER, guids, { source });
    }
}
// "https://apple.com" is "https://apple.com/" in Firefox.
const address = url => URL.canParse(url) ? new URL(url).href : url;
