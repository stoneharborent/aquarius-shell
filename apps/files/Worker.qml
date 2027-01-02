// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Worker: the helper that does everything with files, and what it has told
// =============================================================================
// One helper (worker.js) for all windows. What belongs to one folder or one
// question goes out as a signal, and the window it is for listens. What is true for
// all of them, like the drives and the jobs, is kept here.
//
// If the helper falls over it starts again, and `began` tells the windows to ask
// for everything once more. A job that was busy is gone then. What it had half
// done has a hidden name, and the new helper throws that away.
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell
import Quickshell.Io

import "../../miracle"
import "plan.js" as Plan

Singleton {
    id: root

    property var places: ({ home: Quickshell.env("HOME"), own: {}, drives: [], bin: 0 })
    property var can: ({ zip: false, ready: false })
    property var past: ({ undo: null, redo: null })
    property var jobs: []
    // Whether the helper is there and listens.
    property bool awake: false

    signal began()
    signal listed(string folder, var files, var said)
    signal changed(string folder, var files, var gone)
    signal counted(string folder, var rows, string wrong)
    signal enlarged(string path, var said)  // a sharp picture of it
    signal described(string path, var facts)
    signal summed(int tag, var sum)
    signal used(string path, var names)
    signal offered(string path, var apps)
    signal found(string text, string folder, var files, bool done)
    signal made(string path, int tag)
    signal renamed(string from, string to, int tag)
    signal taken(string name, int tag)
    signal ended(var job)
    signal asked(var clash)
    signal without(var paths, string called, var away)  // the Trash can't have these
    signal everywhere(var paths, string called, var away)   // main folders of Miracle Drive go from all devices
    signal broke()                          // the helper fell over in the middle of something
    signal closed(string path)              // no app opens it
    signal stepped(string way, int tag)     // the quick look wants the next one, or its name, or the Trash
    signal mounted(string drive, string folder)
    signal unplug(var drive)
    signal failed(string what, string why, var drive)
    signal came(string path, string device) // where something came into Miracle Drive from
    signal leaves(var said)                 // it goes from this computer, and stays in Miracle Drive
    signal arrived(string path)             // what somebody wanted to open is here now
    signal unseen(string path, string why)  // no quick look at something that isn't here

    function tell(order: var): void {
        helper.write(JSON.stringify(order) + "\n");
    }
    property int tags: 0
    function tag(): int { return ++root.tags; }

    // --- pictures and lengths ----------------------------------------------------------
    // Asked for by everything that can be seen. A big folder has thousands, so they
    // are kept in one plain list, and `told` counts when something came.
    readonly property var facts: ({})
    readonly property var wishes: new Map()
    readonly property var nothing: ({ picture: "", seconds: 0 })
    property int told: 0
    function fact(path: string): var {
        void root.told;
        return root.facts[path] || root.nothing;
    }
    // --- Miracle Drive --------------------------------------------------------------------
    // Its part at the left, see cloud.js. And where the files stand that a window shows:
    // { folder: { name: mark } }. What is on this computer and in step has no mark.
    property var cloud: ({ root: "", state: "", lost: "", disk: "", chooses: false, waits: false, rows: [] })
    readonly property var marks: ({})
    property int marked: 0
    readonly property var away: ({ state: "away" })
    function markOf(file: var): var {
        void root.marked;
        const own = root.marks[Plan.parentOf(file.path)];
        return own && own[Plan.nameOf(file.path)] || (file.away ? root.away : null);
    }
    function holds(path: string): bool { return root.cloud.root !== "" && Plan.isInside(path, root.cloud.root); }
    // It keeps its files there, so that folder stays where it is.
    function needs(path: string): bool { return root.cloud.root !== "" && Plan.isInside(root.cloud.root, path); }
    readonly property bool reaches: root.cloud.root !== "" && !["offline", "signIn", "moving", "away"].includes(root.cloud.state)
    onReachesChanged: root.wakeUp()

    // Its time belongs to it: the same name can hold something else later, on a card
    // that was wiped or after a second export, and then it has to be read again.
    function address(fact: var): string {
        return fact.picture === "" ? "" : "file://" + fact.picture.split("/").map(encodeURIComponent).join("/") + "?" + fact.changed;
    }
    function pictureOf(path: string): string { return root.address(root.fact(path)); }
    // Gives a wish, if it still has to be found out. It can be forgotten again, by
    // everything that asked for it: the same file can be seen in two places. A file
    // that changes gets a new one. What is being written has nothing to show yet. And what
    // couldn't be looked into while it was only in Miracle Drive can be once it is here.
    function want(file: var): var {
        const known = root.facts[file.path], before = root.wishes.get(file.path);
        if (file.folder || file.writing || known && known.changed === file.changed && !(known.away && !file.away && known.picture === ""))
            return null;
        if (before && before.file.changed === file.changed && !before.file.away === !file.away) {
            before.many++;
            return before;
        }
        const one = { file: file, many: 1, tries: 0, rests: false };
        root.wishes.set(file.path, one);
        wish.restart();
        return one;
    }
    function forget(one: var): void {
        if (--one.many > 0 || root.wishes.get(one.file.path) !== one)
            return;
        root.wishes.delete(one.file.path);
        wish.restart();
    }
    Timer {
        id: wish
        interval: 60
        onTriggered: root.tell({ about: [...root.wishes.values()].filter(one => !one.rests).map(({ file }) => ({ path: file.path, real: file.real, changed: file.changed, id: file.id, size: file.size })) })
    }
    // Miracle Drive couldn't be reached for these: once more, but not for ever.
    function wakeUp(): void {
        const all = [...root.wishes.values()].filter(one => one.tries > 0 && one.rests);
        all.forEach(one => one.rests = false);
        if (all.length > 0)
            wish.restart();
    }
    Timer { id: later; interval: 20000; onTriggered: if (root.reaches) root.wakeUp() }
    Timer { id: news; interval: 50; onTriggered: root.told++ }

    // --- jobs ------------------------------------------------------------------------------
    // A small one is over before anybody could read what it says.
    readonly property var shown: root.jobs.filter(job => job.kind !== "make" && job.kind !== "rename")
    // What goes to and from Miracle Drive is only told as one: its service goes on without us.
    readonly property bool busy: root.jobs.some(job => !["fetch", "send", "keep"].includes(job.kind))
    function hearJob(job: var): void {
        const over = ["done", "stopped"].includes(job.state), at = root.jobs.findIndex(one => one.id === job.id);
        if (over)
            root.jobs = root.jobs.filter(one => one.id !== job.id);
        else if (at < 0)
            root.jobs = root.jobs.concat([job]);
        else
            root.jobs = root.jobs.map(one => one.id === job.id ? job : one);
        if (over)
            root.ended(job);
    }

    function hear(line: string): void {
        let said;
        try {
            said = JSON.parse(line);
        } catch (error) {
            console.warn("the helper of Files says", line);
            return;
        }
        if (said.list !== undefined) {
            if (root.marks[said.list]) {
                delete root.marks[said.list];
                root.marked++;
            }
            root.listed(said.list, said.files, said);
        } else if (said.changed !== undefined && said.gone) {
            root.changed(said.changed, said.files, said.gone);
        } else if (said.about !== undefined) {
            // An answer about what it was before says nothing about what it is now.
            const wished = root.wishes.get(said.about), now = wished ? wished.file : root.facts[said.about];
            if (now && now.changed !== said.changed)
                return;
            root.facts[said.about] = { changed: said.changed, picture: said.picture, seconds: said.seconds, away: !!now?.away };
            if (wished && said.more) {
                wished.rests = true;            // the rest of it comes in a moment
            } else if (wished && said.again && ++wished.tries < 4) {
                wished.rests = true;
                later.restart();
            } else {
                root.wishes.delete(said.about);
            }
            news.start();
        } else if (said.marks !== undefined) {
            root.marks[said.marks] = said.of;
            root.marked++;
        } else if (said.cloud) {
            root.cloud = said.cloud;
        } else if (said.job) {
            root.hearJob(said.job);
        } else if (said.places) {
            root.places = said.places;
        } else if (said.can) {
            root.can = said.can;
            root.awake = true;
            root.began();
            if (root.wishes.size > 0)
                wish.restart();
        } else if (said.inside !== undefined) {
            root.counted(said.inside, said.rows, said.wrong || "");
        } else if (said.large !== undefined) {
            root.enlarged(said.large, said);
        } else if (said.facts !== undefined) {
            root.described(said.facts, said);
        } else if (said.sum !== undefined) {
            root.summed(said.sum, said);
        } else if (said.used !== undefined) {
            root.used(said.used, said.in);
        } else if (said.apps !== undefined) {
            root.offered(said.apps, said);
        } else if (said.found !== undefined) {
            root.found(said.found, said.in, said.files, said.done);
        } else if (said.ask) {
            root.asked(said.ask);
        } else if (said.past) {
            root.past = said.past;
        } else if (said.made !== undefined) {
            root.made(said.made, said.tag || 0);
        } else if (said.renamed) {
            root.renamed(said.renamed[0], said.renamed[1], said.tag || 0);
        } else if (said.taken !== undefined) {
            root.taken(said.taken, said.tag || 0);
        } else if (said.cannot && said.main) {
            root.everywhere(said.cannot, Words.name(said), said.away);
        } else if (said.cannot) {
            root.without(said.cannot, Words.name(said), said.away || null);
        } else if (said.start) {
            Start.command(said.start, Start.placeOf(said.app), "");
        } else if (said.closed !== undefined) {
            root.closed(said.closed);
        } else if (said.step !== undefined) {
            root.stepped(said.step, said.tag || 0);
        } else if (said.mounted !== undefined) {
            root.mounted(said.mounted, said.folder);
        } else if (said.unplug !== undefined) {
            root.unplug(said.unplug);
        } else if (said.added !== undefined) {
            root.came(said.added, said.device);
        } else if (said.leaves) {
            root.leaves(said);
        } else if (said.ready !== undefined) {
            root.arrived(said.ready);
        } else if (said.unseen !== undefined) {
            root.unseen(said.unseen, said.why);
        } else if (said.wrong !== undefined) {
            root.failed(said.wrong, said.why, said.drive);
        }
    }

    Process {
        id: helper
        running: true
        command: ["gjs", "-m", decodeURIComponent(String(Qt.resolvedUrl("worker.js")).replace("file://", ""))]
        stdinEnabled: true
        stdout: SplitParser { onRead: line => root.hear(line) }
        stderr: SplitParser { onRead: line => console.warn("worker.js:", line) }
        onExited: code => {
            console.warn("the helper of Files ended with", code);
            root.awake = false;
            if (root.busy)
                root.broke();
            root.jobs = [];
            again.start();
        }
    }
    Timer { id: again; interval: 700; onTriggered: helper.running = true }
}
