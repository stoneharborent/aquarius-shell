// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pretend-desktop.mjs: a desktop with projects for the browser's tests
// =============================================================================
// Like the real one it writes down which project is open, and it has a command that goes to
// another one. Here a test can look what it was asked.
// =============================================================================
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export class PretendDesktop {
    // `names` is { "short-film": "Short film" }, and a test may change it. The project `elsewhere` opens on
    // a second screen.
    constructor(ours, names, elsewhere = "") {
        const settings = join(ours.home, ".config/miracleos"), commands = join(ours.place, "commands");
        Object.assign(this, { names, settings, commands });
        mkdirSync(settings, { recursive: true });
        mkdirSync(commands);
        writeFileSync(join(commands, "asked"), "");
        this.answer(`echo "$*" >> "${commands}/asked"
sleep 0.2
case "$2" in
    "${elsewhere}") sed 's/"screens":{/&"two":"${elsewhere}",/' ;;
    *) sed 's/"project":"[^"]*"/"project":"'"$2"'"/' ;;
esac < "${settings}/desktop.json" > "${settings}/new.json" && mv "${settings}/new.json" "${settings}/desktop.json"`);
    }
    // What the browser finds around itself.
    get env() {
        return { XDG_CURRENT_DESKTOP: "MiracleOS:GNOME", PATH: `${this.commands}:${process.env.PATH}` };
    }
    // This project is open, and `other` on a second screen.
    show(project, other) {
        const projects = Object.fromEntries(Object.entries(this.names).map(([key, name]) => [key, { ...name && { name }, apps: [] }]));
        writeFileSync(join(this.settings, "new.json"), JSON.stringify({ project, screens: { one: project, ...other && { two: other } }, projects }));
        renameSync(join(this.settings, "new.json"), join(this.settings, "desktop.json"));
    }
    // What its command does.
    answer(script) {
        const command = join(this.commands, "miracleos-desktop");
        writeFileSync(command, `#!/bin/sh\n${script}\n`);
        chmodSync(command, 0o755);
    }
    // The last thing that it was asked for.
    get asked() {
        return readFileSync(join(this.commands, "asked"), "utf8").trim().split("\n").at(-1);
    }
}
