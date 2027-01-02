// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// passwords.mjs: Bitwarden, and the way to the passwords
// =============================================================================
// The passwords are in the box, and Bitwarden gets them from there (repository
// aquarius-browser, docs/specs/2026-12-06-box-sync.md, §5). It asks the system for the
// address only once, right after it was installed. If it were there from the start,
// whoever signs in later would have to type that address into it. So it comes when the box
// has a place for passwords, and knows the way from its first moment on.
//
// Whoever throws it out doesn't get it back by itself.
// =============================================================================
import { signedIn, vaultOf } from "./account.mjs";
import { complain } from "./complain.mjs";
import { part } from "./parts.mjs";

const { EnterprisePoliciesManager } = part("resource://gre/modules/EnterprisePoliciesParent.sys.mjs");
const { NativeManifests } = part("resource://gre/modules/NativeManifests.sys.mjs");
const { setTimeout, clearTimeout } = part("resource://gre/modules/Timer.sys.mjs");
export const BITWARDEN = "{446900e4-71c2-419f-a6a7-df9c091e268b}", CAME = "miracle.bitwarden";
const FROM = "https://addons.mozilla.org/firefox/downloads/latest/bitwarden-password-manager/latest.xpi";
const OFTEN = 600000, LONG = 10000;

const { lookupManifest } = NativeManifests;
NativeManifests.lookupManifest = async function (type, name, context) {
    if (type === "storage" && name === BITWARDEN) {
        const account = await signedIn(), base = account && vaultOf(account);
        if (base)
            return { manifest: { data: { environment: { base } } } };
    }
    return lookupManifest.call(this, type, name, context);
};

// For Firefox it is a part of the system. So it doesn't open a page of its own when it comes,
// and it works in private windows too. And the button of every add-on is in the bar: Firefox would put
// it into a menu that isn't here.
const default_area = "navbar";
EnterprisePoliciesManager.prototype.setExtensionSettings({ "*": { default_area }, [BITWARDEN]: { default_area, installation_mode: "normal_installed", private_browsing: true } });

// The box can be there and not have a place for passwords yet.
async function isThere(vault) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), LONG);
    try {
        return (await fetch(`${vault}/alive`, { signal: stop.signal, credentials: "omit", cache: "no-store" })).ok;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
}
export async function bring(account) {
    const vault = vaultOf(account);
    if (!vault || Services.prefs.getBoolPref(CAME, false) || !await isThere(vault))
        return;
    const { AddonManager } = part("resource://gre/modules/AddonManager.sys.mjs");
    if (!await AddonManager.getAddonByID(BITWARDEN))
        await (await AddonManager.getInstallForURL(FROM, { id: BITWARDEN })).install();
    Services.prefs.setBoolPref(CAME, true);
}
// Somebody threw it out, or it has never been here, and now it is wanted.
export async function bringBack(account) {
    Services.prefs.clearUserPref(CAME);
    await bring(account);
}

// Somebody can sign in at any moment, and the place for the passwords can come later than that.
let last = 0;
export function look(account) {
    if (!account || Date.now() - last < OFTEN)
        return;
    last = Date.now();
    bring(account).catch(error => complain("Bitwarden didn't come:", error));
}
