// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// our-browser.mjs: our own browser for the tests, as a computer gets it
// =============================================================================
// Makes the folder it starts from (apps/browser/app/make.sh) and opens it with its own
// launcher. Everything of it is in one folder, and that is gone when the test is over.
// =============================================================================
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Firefox } from "./firefox.mjs";

const here = path => fileURLToPath(new URL(`../${path}`, import.meta.url));

export class OurBrowser {
    place = realpathSync(mkdtempSync(join(tmpdir(), "miracle-browser-")));
    app = join(this.place, "app");
    home = join(this.place, "home");
    data = join(this.home, ".local/share/miracleos/browser");

    // `from` is the folder of a Firefox.
    make(from) {
        execFileSync(here("apps/browser/app/make.sh"), [from, this.app, here("apps/browser")]);
    }
    // Gives it once our own part runs too.
    async start({ port, prefs, args = [], env = {} }) {
        this.firefox = await Firefox.start(here("session/gnome/miracleos-browser"), this.data, {
            port, args, env: { HOME: this.home, MIRACLE_BROWSER: this.app, XDG_DATA_HOME: "", XDG_CACHE_HOME: "", XDG_STATE_HOME: "", XDG_CONFIG_HOME: "", XDG_RUNTIME_DIR: this.place, AQUARIUS_SYNC_STATE: "", XDG_CURRENT_DESKTOP: "GNOME", ...env },
            // Without the first one the door for tests turns off half of what makes it ours.
            prefs: { "remote.prefs.recommended": false, ...prefs },
        });
        const isThere = await this.firefox.run(async () => {
            for (let tries = 0; tries < 200 && !ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync.here; tries++)
                await new Promise(over => setTimeout(over, 50));
            return !!ChromeUtils.importESModule("resource://miracle/sync.mjs").Sync.here;
        });
        if (!isThere)
            throw new Error(`Our own part doesn't start. It said: ${this.firefox.said.slice(-3000)}`);
        return this.firefox;
    }
    async remove() {
        await this.firefox?.end();
        rmSync(this.place, { recursive: true, force: true, maxRetries: 5 });
    }
}
