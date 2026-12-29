// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Start: opens an app
// =============================================================================
// Every app gets a place of its own among the running programs, as GNOME does it too.
// Without that they all belong to the desktop, and when there is no memory left,
// systemd would end the desktop together with everything that is open.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell

Singleton {
    id: root

    // $1 is the name of the place. Where systemd doesn't look after things (the checks
    // in a container), the app is simply started. The two names would make it listen for
    // the desktop's memory instead of its own, see session/gnome/miracleos-files.
    readonly property string own: 'place="$1-$$.scope"; shift; unset MEMORY_PRESSURE_WATCH MEMORY_PRESSURE_WRITE
[ -S "$XDG_RUNTIME_DIR/systemd/private" ] || exec "$@"
exec systemd-run --user --scope --quiet --collect --expand-environment=no --slice=app.slice --unit="$place" -- "$@"'

    function app(entry: var): void {
        root.command(entry.command, root.placeOf(entry.id), entry.workingDirectory);
    }
    // The permissions window finds the app's name in here, so it has to be exact.
    function placeOf(id: string): string {
        return "app-" + id.replace(/[^A-Za-z0-9_.]/g, sign => "\\x" + sign.charCodeAt(0).toString(16).padStart(2, "0"));
    }
    // A program that has no icon of its own.
    function command(words: var, place: string, folder: string): void {
        Quickshell.execDetached({ command: ["sh", "-c", root.own, "sh", place, ...words], workingDirectory: folder });
    }
}
