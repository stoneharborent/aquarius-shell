// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Questions: what Files has to ask, and what it says when something went wrong
// =============================================================================
// Always in the middle of the screen, with everything else dimmed. `front` is the
// window somebody is busy in, or the last one of them.
// =============================================================================
import QtQuick

import Quickshell

import "../../miracle"
import "plan.js" as Plan

Scope {
    id: root

    property var front: null
    readonly property var screen: root.front ? root.front.screen : Quickshell.screens[0]
    readonly property string icon: Qt.resolvedUrl("../../miracle/art/icons/files.png")

    function ask(about: var): void {
        Ask.sure(root.screen, Object.assign({ picture: root.icon }, about));
    }
    function tell(title: string, about: string): void {
        root.ask({ title: title, about: about, no: "", yes: qsTr("All right"), does: () => {} });
    }
    // What isn't on this computer. A number and what it counts stay in one line.
    function rest(away: var): string {
        const whole = words => words.replace(/ /g, "\u00a0");
        return qsTr("The rest, %1 with %2, is only in your Drive, and there is no Trash for that.").arg(whole(Words.many(away.files, "files"))).arg(whole(Plan.sizeText(away.bytes)));
    }

    // On every screen, because all of them are dimmed.
    Variants {
        model: Quickshell.screens
        LazyLoader {
            required property var modelData
            active: Ask.shown
            Question { screen: modelData }
        }
    }

    Connections {
        target: Worker

        // Something with that name is there already.
        function onAsked(clash: var): void {
            const folder = Plan.nameOf(Plan.parentOf(clash.path)), about = one => one.folder ? Words.day(one.changed, true) : qsTr("%1, %2").arg(Plan.sizeText(one.size)).arg(Words.day(one.changed, true));
            const answer = how => all => Worker.tell({ answer: clash.id, how: how, all: all });
            root.ask({
                title: qsTr("“%1” is in %2 already").arg(clash.name).arg(folder),
                about: clash.folders ? qsTr("Both can become one folder. Then you are asked about files with the same name.")
                    : clash.alike ? qsTr("They look the same: %1.").arg(about(clash.old))
                    : qsTr("The one that is there: %1.\nThe new one: %2.").arg(about(clash.old)).arg(about(clash.fresh)),
                no: qsTr("Skip it"), doesNot: answer("skip"),
                // What is only in Miracle Drive is never written over from here.
                other: clash.folders ? qsTr("Make it one") : clash.away ? "" : qsTr("Replace"), doesOther: answer("replace"),
                yes: qsTr("Keep both"), does: answer("both"),
                // Who copies a card for the second time only wants what is new on it.
                stay: clash.alike, ticked: clash.alike,
                tick: !clash.many ? "" : clash.alike ? qsTr("Do this for all that look the same") : qsTr("The same for all of them")
            });
        }
        // A drive without a Trash, or something that isn't on this computer.
        function onWithout(paths: var, called: string, away: var): void {
            const some = paths.length > 1, isRest = !!away && away.rest, about = isRest ? qsTr("What was on this computer is in the Trash. %1").arg(root.rest(away))
                : !away ? some ? qsTr("This drive has no Trash, so they can't be brought back.") : qsTr("This drive has no Trash, so it can't be brought back.")
                : some ? qsTr("They are only in your Drive, and there is no Trash for that. They go from all of your devices.") : qsTr("It is only in your Drive, and there is no Trash for that. It goes from all of your devices.");
            root.ask({ title: qsTr("Delete %1 for good?").arg(called), about: about, no: some && !isRest ? qsTr("Keep them") : qsTr("Keep it"), yes: qsTr("Delete"), does: () => Worker.tell({ "delete": paths }) });
        }
        // The main folders of Miracle Drive belong to all devices. Then it says once more what to throw away.
        function onEverywhere(paths: var, called: string, away: var): void {
            const some = paths.length > 1;
            root.ask({
                title: qsTr("Delete %1 on all devices?").arg(called),
                about: away.files > 0 ? qsTr("What is on this computer goes to the Trash. %1").arg(root.rest(away))
                    : some ? qsTr("On this computer they go to the Trash, so they can be brought back. From all others they are gone.") : qsTr("On this computer it goes to the Trash, so it can be brought back. From all others it is gone."),
                no: some ? qsTr("Keep them") : qsTr("Keep it"), yes: qsTr("Delete"), does: () => Worker.tell({ trash: paths, sure: true })
            });
        }
        // It goes from this computer, but never from Miracle Drive.
        function onLeaves(said: var): void {
            const view = root.front ? root.front.view : null, files = said.leaves.map(path => ({ path: path })), some = said.number > 1;
            if (said.stays.length > 0)
                root.tell(qsTr("Not all of it can be only in your Drive"), said.stays.slice(0, 4).map(one => qsTr("“%1”: %2").arg(Plan.nameOf(one.path)).arg(one.reason)).join("\n"));
            if (view)
                view.say((some ? qsTr("%1 leave this computer and stay in your Drive.") : qsTr("%1 leaves this computer and stays in your Drive.")).arg(Words.name(said)), qsTr("Undo"),
                    () => Worker.tell({ keep: files, here: true }));
        }
        function onArrived(path: string): void {
            if (root.front)
                root.front.view.say(qsTr("“%1” is here now.").arg(Plan.nameOf(path)), qsTr("Open"), () => Worker.tell({ open: [path], app: "" }));
        }
        function onBroke(): void {
            root.tell(qsTr("That broke off in the middle"), qsTr("What has arrived is complete, and everything else is still where it was. Do the same once more, and only the rest is copied."));
        }
        function onEnded(job: var): void {
            if (job.wrong.length > 0) {
                root.sayWrong(job);
                return;
            }
            const view = root.front ? root.front.view : null, where = job.to ? Plan.nameOf(job.to) : "";
            if (job.state !== "done" || job.kind === "send" || job.kind === "keep")
                return;
            if (job.kind === "fetch") {
                if (job.seconds > 4 && view)
                    view.say((job.number === 1 ? qsTr("%1 is here now.") : qsTr("%1 are here now.")).arg(Words.name(job)), "", null);
                return;
            }
            if (job.seconds > 4 && job.made.length > 0 && (!view || !root.front.active))
                root.tellAway(job, where);
            if (!view)
                return;
            const count = Words.name(job), one = job.number === 1;
            if (job.kind === "trash" && job.number > 0)
                view.say([job.partly ? qsTr("What was here is in the Trash.") : (one ? qsTr("%1 is in the Trash.") : qsTr("%1 are in the Trash.")).arg(count),
                    !job.shared ? "" : one ? qsTr("It goes from your other devices, too.") : qsTr("They go from your other devices, too.")].join(" ").trim(), qsTr("Undo"), () => view.undo());
            else if (job.kind === "copy" || job.kind === "move")
                root.sayCopied(job, count, where);
        }
        function onClosed(path: string): void {
            root.tell(qsTr("No app here can open “%1”").arg(Plan.nameOf(path)), qsTr("Click it with the right button and choose “Open with” to try one anyway."));
        }
        function onUnplug(drive: var): void {
            if (root.front)
                root.front.view.say(qsTr("You can unplug %1 now.").arg(Words.drive(drive)), "", null);
        }
        function onMounted(drive: string, folder: string): void {
            if (root.front)
                root.front.view.go(folder);
        }
        function onFailed(what: string, why: string, drive: var): void {
            if (why !== "")
                root.tell((what === "eject" ? qsTr("%1 can't go yet") : qsTr("%1 can't be opened")).arg(Words.drive(drive)),
                    why === "busy" ? qsTr("An app still uses something on it. Close that first, and try again.")
                    : why === "job" ? qsTr("Files still has something to do on it. Try again when that is done.") : why);
        }
    }

    // Short ones can be seen anyway, unless something was left out.
    function sayCopied(job: var, count: string, where: string): void {
        const copied = job.kind === "copy", skipped = job.skipped || 0;
        const left = skipped === 0 ? "" : job.number === 0 ? qsTr("All of it is in %1 already.").arg(where) : skipped === 1 ? qsTr("1 was there already.") : qsTr("%1 were there already.").arg(skipped);
        const text = job.number === 0 ? (copied ? qsTr("Nothing was copied.") : qsTr("Nothing was moved.")) : (copied ? qsTr("%1 copied to %2.") : qsTr("%1 moved to %2.")).arg(count).arg(where);
        // Elsewhere the same pull with the mouse would have moved it.
        const kept = !job.kept || job.number === 0 ? "" : job.number === 1 ? qsTr("It stays in your Drive.") : qsTr("They stay in your Drive.");
        // Without a word of its own, it still takes away the line about something earlier.
        const says = left !== "" || kept !== "" || job.seconds > 4;
        root.front.view.say(says ? [text, left, kept].filter(part => part !== "").join(" ") : "", "", null);
    }

    // Somebody is busy elsewhere, or closed the window. A click on the notification shows
    // what arrived.
    function tellAway(job: var, where: string): void {
        const title = ({ copy: qsTr("%1 copied"), move: qsTr("%1 moved"), zip: qsTr("The zip is ready") })[job.kind];
        if (title)
            Quickshell.execDetached(["miracleos-files", "--tell", title.replace("%1", Words.name(job)),
                job.kind === "zip" ? Plan.nameOf(job.made[0]) : qsTr("You find it in %1.").arg(where), job.made[0]]);
    }

    function sayWrong(job: var): void {
        const whole = job.wrong.find(one => ["full", "unplugged", "spoiled"].includes(one.why)), to = job.to ? Plan.nameOf(job.to) : "";
        const breaking = job.wrong.find(one => one.why === "errors");
        if (job.kind === "fetch" && job.wrong[0].why === "noRoom")
            root.tell(qsTr("There isn't enough room for %1").arg(Words.many(job.wrong.length, job.wrong.length === job.number ? job.word : "things")),
                qsTr("This computer needs %1 more. As soon as there is room, the rest comes by itself.").arg(Plan.sizeText(job.need)));
        else if (whole && whole.why === "full")
            root.tell(qsTr("There isn't enough room on %1").arg(to), job.need ? qsTr("It needs %1 more. Nothing was copied.").arg(Plan.sizeText(job.need)) : qsTr("What fitted is there. Nothing half was left behind."));
        else if (whole && whole.why === "spoiled")
            root.tell(qsTr("The drive with “%1” may be breaking").arg(Plan.nameOf(whole.path)), qsTr("Not everything could be saved on it, so don't rely on what is new there. Everything is still where it was."));
        else if (whole)
            root.tell(qsTr("%1 was unplugged").arg(job.pulled ? job.pulled.name : to), job.pulled && !job.pulled.to ? qsTr("What had arrived is safe in %1. The rest is still on it.").arg(to)
                : qsTr("What had arrived is safe there. Everything else is still where it was."));
        else if (breaking)
            root.sayBreaking(job, breaking.name || "");
        else if (job.kind === "undo" || job.kind === "redo")
            root.tell(qsTr("Not all of it could be undone"), root.reasons(job.wrong));
        else
            root.tell(job.wrong.length === 1 ? qsTr("“%1” stayed where it is").arg(Plan.nameOf(job.wrong[0].path)) : qsTr("%1 stayed where they are").arg(Words.many(job.wrong.length, "things")), root.reasons(job.wrong));
    }
    // A drive had errors while something was copied from it. The one in the computer has no name.
    function sayBreaking(job: var, name: string): void {
        const others = job.wrong.filter(one => one.why !== "errors"), text = [qsTr("There were errors while it was being read, so files may be missing in the copy without anybody knowing which."),
            job.kind === "copy" ? "" : qsTr("Nothing was taken off it."),
            name === "" ? qsTr("Best keep a second copy of everything that matters to you on another drive.")
                : qsTr("Don't erase it yet. Plug it in once more, best with another cable or card reader, and copy it again. You can skip what is there already.")].filter(part => part !== "").join(" ");
        root.tell(name === "" ? qsTr("The disk of this computer may be breaking") : qsTr("“%1” may be breaking").arg(name), others.length > 0 ? `${root.lines(others)}\n\n${text}` : text);
    }
    function reasons(wrong: var): string {
        return wrong.length === 1 ? qsTr("Because %1.").arg(Words.why(wrong[0].why)) : root.lines(wrong);
    }
    function lines(wrong: var): string {
        return wrong.slice(0, 4).map(one => qsTr("“%1”: %2").arg(Plan.nameOf(one.path)).arg(Words.why(one.why))).concat(wrong.length > 4 ? [qsTr("and %1 more").arg(wrong.length - 4)] : []).join("\n");
    }
}
