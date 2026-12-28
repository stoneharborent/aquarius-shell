// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// parts.mjs: the parts of Firefox that we use
// =============================================================================
// Firefox moves its own parts to other folders now and then. From version 162 to 163 it
// was ten of them. What they are called and what they do stays the same, so one that isn't
// where it was is looked for by its name.
// =============================================================================

// Everything is in two archives. This is where a part can be in them, and how its address begins.
const PLACES = [["GreD", "modules/", "resource://gre/modules/"], ["GreD", "moz-src/", "moz-src:///"], ["XCurProcD", "modules/", "resource:///modules/"]];

function find(name) {
    for (const [folder, inside, address] of PLACES) {
        const archive = Services.dirsvc.get(folder, Ci.nsIFile), reader = Cc["@mozilla.org/libjar/zip-reader;1"].createInstance(Ci.nsIZipReader);
        archive.append("omni.ja");
        reader.open(archive);
        try {
            const place = [...reader.findEntries(`${inside}*${name}`)].find(entry => entry.endsWith(`/${name}`));
            if (place)
                return address + place.slice(inside.length);
        } finally {
            reader.close();
        }
    }
    return null;
}

// `address` is where the part usually is.
export function part(address) {
    try {
        return ChromeUtils.importESModule(address);
    } catch (error) {
        const place = find(address.slice(address.lastIndexOf("/") + 1));
        if (!place || place === address)
            throw error;
        return ChromeUtils.importESModule(place);
    }
}
