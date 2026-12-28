// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// start.mjs: what our browser does when it starts
// =============================================================================
// miracle.cfg runs this very early, when there is no window yet and not even the folder
// of the person. So most of it waits for the pages of the last time.
// =============================================================================
const { NativeManifests } = ChromeUtils.importESModule("resource://gre/modules/NativeManifests.sys.mjs");
const READY = "sessionstore-windows-restored", BITWARDEN = "{446900e4-71c2-419f-a6a7-df9c091e268b}";
const ours = name => ChromeUtils.importESModule(`resource://miracle/${name}.mjs`);

// Its own name, in every sentence.
L10nRegistry.getInstance().registerSources([new L10nFileSource("9-miracle", "app", Services.locale.availableLocales, "resource://miracle/name/")]);
const names = Services.dirsvc.get("GreD", Ci.nsIFile);
["miracle", "name", "chrome.manifest"].forEach(part => names.append(part));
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

Services.obs.addObserver(async function begin() {
    Services.obs.removeObserver(begin, READY);
    try {
        const { Sync } = ours("sync");
        Sync.here = await Sync.start(PathUtils.join(PathUtils.profileDir, "miracle.sqlite"), ours("account").signedIn);
    } catch (error) {
        console.error("MiracleOS:", error);
    }
}, READY);
