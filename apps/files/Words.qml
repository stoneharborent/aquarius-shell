// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Words: what Files says about files, jobs, and what went wrong
// =============================================================================
pragma Singleton

import QtQuick

import Quickshell

import "plan.js" as Plan

Singleton {
    id: root

    readonly property var one: ({ clips: qsTr("1 clip"), photos: qsTr("1 photo"), sounds: qsTr("1 sound"), folders: qsTr("1 folder"), files: qsTr("1 file"), things: qsTr("1 thing") })
    readonly property var more: ({ clips: qsTr("%1 clips"), photos: qsTr("%1 photos"), sounds: qsTr("%1 sounds"), folders: qsTr("%1 folders"), files: qsTr("%1 files"), things: qsTr("%1 things") })
    function many(count: int, what: string): string {
        return count === 1 ? root.one[what] : root.more[what].arg(count.toLocaleString(Qt.locale(), "f", 0));
    }
    // "2 folders, 38 clips, 214 GB"
    function together(files: var): string {
        const folders = files.filter(file => file.folder && !Plan.isClip(file)), rest = files.filter(file => !folders.includes(file));
        const size = rest.reduce((sum, file) => sum + file.size, 0), out = [];
        if (folders.length > 0)
            out.push(root.many(folders.length, "folders"));
        if (rest.length > 0)
            out.push(root.many(rest.length, Plan.wordFor(rest)));
        if (size > 0)
            out.push(Plan.sizeText(size));
        return out.join(", ");
    }
    // One is called by its name, more are counted.
    function called(files: var): string {
        return files.length === 1 ? qsTr("“%1”").arg(Plan.shortName(files[0])) : root.many(files.length, Plan.wordFor(files));
    }

    // Why there is nothing to see in a folder.
    function nothingIn(wrong: string, bin: bool): string {
        return ({ gone: qsTr("This folder isn't there any more."), closed: qsTr("This folder is closed for you."), slow: qsTr("No answer yet. A drive may be waking up.") })[wrong] || wrong
            || (bin ? qsTr("The Trash is empty.") : qsTr("Nothing in here yet."));
    }

    // What a drive is called. Many camera cards have no name of their own.
    function drive(one: var): string {
        return one.name || (one.card === "Camera" ? qsTr("Camera card") : one.card ? qsTr("%1 card").arg(one.card) : qsTr("Drive"));
    }

    // What a copy beside the first one is called.
    readonly property string twin: qsTr("%1 copy")

    // The same for what the helper tells: { number, word, first }.
    function name(some: var): string {
        return some.number === 1 ? qsTr("“%1”").arg(some.first) : root.many(some.number, some.word);
    }

    // "Dec 23", or with the year if it was another one, and what time it was today, written
    // like on the bar.
    function day(seconds: real, exact: bool): string {
        if (!(seconds > 0))
            return "";
        const then = new Date(seconds * 1000), now = new Date(), locale = Qt.locale();
        const clock = Qt.formatTime(then, "h:mm AP");
        if (then.toDateString() === now.toDateString())
            return exact ? qsTr("Today, %1").arg(clock) : clock;
        const text = then.toLocaleDateString(locale, then.getFullYear() === now.getFullYear() ? "MMM d" : "MMM d, yyyy");
        return exact ? text + ", " + clock : text;
    }

    // --- jobs ------------------------------------------------------------------------------
    function job(one: var): string {
        const text = ({ copy: qsTr("Copying %1"), move: qsTr("Moving %1"), trash: qsTr("Throwing away %1"), "delete": qsTr("Deleting %1"),
            restore: qsTr("Bringing back %1"), zip: qsTr("Zipping %1") })[one.kind];
        return text ? text.arg(root.many(one.number, one.word)) : one.kind === "undo" ? qsTr("Undoing it") : qsTr("Doing it again");
    }
    function left(one: var): string {
        if (one.state === "waiting")
            return qsTr("Waits for the other one");
        if (one.state === "counting")
            return qsTr("Looking how much it is");
        if (one.state === "asking")
            return qsTr("Waits for your answer");
        if (one.state === "ending")
            return qsTr("Making sure all of it is there");
        const seconds = Plan.timeLeft(one.done, one.all, one.seconds);
        if (one.kind === "undo" || one.kind === "redo" || one.all === 0)
            return one.name;
        if (seconds === 0)
            return qsTr("%1 of %2").arg(Plan.sizeText(one.done)).arg(Plan.sizeText(one.all));
        if (seconds < 55)
            return qsTr("Less than a minute left");
        const minutes = Math.round(seconds / 60), hours = Math.floor(minutes / 60);
        if (minutes < 60)
            return minutes === 1 ? qsTr("1 minute left") : qsTr("%1 minutes left").arg(minutes);
        return hours === 1 ? qsTr("1 hour and %1 minutes left").arg(minutes % 60) : qsTr("%1 hours left").arg(Math.round(minutes / 60));
    }
    // What can be undone: "Undo moving", "Undo the new name".
    readonly property var undoing: ({ copy: qsTr("Undo copying"), move: qsTr("Undo moving"), trash: qsTr("Undo throwing away"), restore: qsTr("Undo bringing back"),
        make: qsTr("Undo the new folder"), rename: qsTr("Undo the new name"), zip: qsTr("Undo the zip") })
    readonly property var redoing: ({ copy: qsTr("Copy again"), move: qsTr("Move again"), trash: qsTr("Throw away again"), restore: qsTr("Bring back again"),
        make: qsTr("Make the folder again"), rename: qsTr("Give the name again"), zip: qsTr("Zip again") })

    // --- what went wrong -------------------------------------------------------------------------
    function why(reason: string): string {
        return ({ gone: qsTr("it isn't there any more"), closed: qsTr("it is closed for you"), locked: qsTr("nothing can be written there"),
            cannot: qsTr("this kind of file can't go there"), inside: qsTr("a folder can't go into itself"), large: qsTr("it is larger than 4 GB, and that drive can't take files that large"),
            changed: qsTr("it changed while it was being copied"), newer: qsTr("it was saved again in the meantime, and only the older one has arrived"),
            filled: qsTr("there is something new in it") })[reason] || reason;
    }
    function wrongName(what: string, name: string): string {
        return ({ empty: qsTr("A name needs at least one letter."), sign: qsTr("A name can't have a “/” in it."), long: qsTr("That name is too long."),
            taken: qsTr("“%1” is there already.").arg(name) })[what] || "";
    }
}
