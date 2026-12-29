// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// account.mjs: who this computer is for the box
// =============================================================================
// Somebody signs in once, for the Drive, and the Drive's own service keeps that in a file
// only this person can read (repository aquarius-drive, linux/src/paths.ts). The browser
// goes along with it: for the box the two are one computer. It never writes that file, and
// what stands in it goes nowhere but to the box.
// =============================================================================
import { complain } from "./complain.mjs";
import { isWeb } from "./records.mjs";

const { env, dirsvc } = Services, home = dirsvc.get("Home", Ci.nsIFile).path;
const states = env.get("XDG_STATE_HOME") || PathUtils.join(home, ".local", "state");
const file = PathUtils.join(env.get("AQUARIUS_SYNC_STATE") || PathUtils.join(states, "aquarius-sync"), "session.json");
const services = ["/usr/lib", "/etc", env.get("XDG_CONFIG_HOME") || PathUtils.join(home, ".config")].map(place => PathUtils.join(place, "systemd", "user", "aquarius-sync.service"));

// { server, token }, or null as long as nobody signed in.
export async function signedIn() {
    try {
        const { server, token } = await IOUtils.readJSON(file);
        return isWeb(server) && token ? { server, token } : null;
    } catch (error) {
        if (error.name !== "NotFoundError")
            complain("the sign-in can't be read:", error.name);
        return null;
    }
}
// Not every computer has the Drive's service, and without it nobody can sign in.
export const hasDrive = async () => (await Promise.all(services.map(service => IOUtils.exists(service)))).includes(true);
// The passwords are in the same box, behind another door (docs/specs/2026-12-06-box-sync.md, §5).
export function vaultOf({ server }) {
    const { hostname } = new URL(server);
    return hostname.endsWith(".ts.net") ? `https://${hostname}:8443` : null;
}
