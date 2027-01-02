// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Start: opens an app
// =============================================================================
// Every app gets a place of its own among the running programs, as GNOME does it too.
// Without that they all belong to the desktop, and when there is no memory left,
// systemd would end the desktop together with everything that is open.
//
// Many apps never open a second window when they are started again. They only wake the
// one they have. If that is in another project, a click here would seem to do nothing. So the
// app is asked for a new window, and if none comes, the one it has is fetched.
//
// Until its window is there, another click on the same app changes nothing. Whoever clicks twice,
// or once more because nothing has come yet, wants one window.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Wayland

import "../services"

Singleton {
    id: root

    // $1 is the name of the place. Where systemd doesn't look after things (the checks
    // in a container), the app is simply started. The two names would make it listen for
    // the desktop's memory instead of its own, see session/gnome/miracleos-files.
    readonly property string own: 'place="$1-$$.scope"; shift; unset MEMORY_PRESSURE_WATCH MEMORY_PRESSURE_WRITE
[ -S "$XDG_RUNTIME_DIR/systemd/private" ] || exec "$@"
exec systemd-run --user --scope --quiet --collect --expand-environment=no --slice=app.slice --unit="$place" -- "$@"'

    function app(entry: var): void {
        const key = AppIdentity.normaliseId(entry.id), project = Projects.current.key, open = root.windowsOf(key);
        const isHere = open.some(window => Projects.ownerOf(window) === project);
        if (!isHere && late.running && late.key === key && late.project === project)
            return;
        // Our own apps know the projects, and always open what belongs to this one, even if it takes
        // a while. The browser's other window has the pages of the other project, so it stays there.
        const isOther = open.length > 0 && !isHere && !key.startsWith("miracleos-");
        const more = isOther ? Array.from(entry.actions).find(action => action.id === "new-window") : null;
        root.command((more || entry).command, root.placeOf(entry.id), entry.workingDirectory);
        late.expect(key, open, isOther);
    }
    // The same as a click on its icon, for another program. Says so if there is no such app.
    function open(id: string): string {
        const entry = AppIdentity.lookupPinned(id), key = AppIdentity.keyFor(id, entry), project = Projects.current.key;
        const here = root.windowsOf(key).filter(window => Projects.ownerOf(window) === project);
        if (here.length > 0)
            Projects.bring(here.find(window => window === Projects.lately[project]) || here[0]);
        else if (entry)
            root.app(entry);
        else
            return `There is no app "${id}".`;
        return "";
    }
    function windowsOf(key: string): var {
        return key === "" ? [] : ToplevelManager.toplevels.values.filter(window => AppIdentity.keyFor(window.appId || "", AppIdentity.lookup(window.appId)) === key);
    }
    Timer {
        id: late

        property string key: ""
        property string project: ""
        property var before: []
        property bool isOther: false
        property int turns: 0

        function expect(key: string, open: var, isOther: bool): void {
            late.key = key;
            late.project = Projects.current.key;
            late.before = open;
            late.isOther = isOther;
            late.turns = 0;
            late.restart();
        }
        interval: 250
        repeat: true
        onTriggered: {
            const open = root.windowsOf(late.key);
            late.turns++;
            // It came, or somebody went on to something else, or it isn't coming.
            if (open.some(window => !late.before.includes(window)) || Projects.current.key !== late.project || late.turns === 20) {
                late.stop();
            } else if (late.isOther && open.length > 0 && late.turns === 12) {
                late.stop();
                Projects.bring(open.find(window => window === Projects.lately[Projects.ownerOf(window)]) || open[0]);
            }
        }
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
