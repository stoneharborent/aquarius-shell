// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetDrive: the page "Miracle Drive"
// =============================================================================
// What stays on this computer (DriveRoom.qml), who is signed in, and where the folder
// lives. If something stands in the way of all that, the page says what, and that
// nobody has to be afraid for their files. As long as nobody is signed in it is the way in
// (DriveDoor.qml). Whose Drive it is hears here who wants an account on it.
// =============================================================================
import QtQuick

import Quickshell

import "drive-plan.js" as Plan
import "settings-plan.js" as Sizes

SettingPage {
    id: root

    Component.onCompleted: Drive.looks++
    Component.onDestruction: Drive.looks--

    readonly property var now: Drive.now
    readonly property bool isShut: ["out", "signIn"].includes(root.now.state)
    readonly property bool isIn: !root.isShut && ![null, "none"].includes(root.now.state)
    readonly property bool isStopped: ["away", "moving"].includes(root.now.state)

    readonly property var frame: root.QsWindow.window
    function ask(about: var): void {
        Ask.sure(root.frame.screen, Object.assign({ glyph: "stack" }, about));
    }

    // --- when it can't be used --------------------------------------------------------------
    component Head: Text { width: parent.width; wrapMode: Text.Wrap; textFormat: Text.PlainText; color: Look.ink; font { family: Look.words; pixelSize: 18; weight: Font.DemiBold } }
    component Lines: Text { width: parent.width; topPadding: 6; wrapMode: Text.Wrap; textFormat: Text.PlainText; color: Look.quiet; lineHeight: 1.2; font { family: Look.words; pixelSize: Look.text } }

    Loader {
        active: root.isShut
        visible: active
        width: parent.width
        sourceComponent: Column {
            Head { text: door.title }
            Lines { text: door.about; bottomPadding: 22 }
            DriveDoor { id: door; width: parent.width }
        }
    }
    Column {
        readonly property bool isStuck: root.now.door ? root.now.door.isStuck : false
        visible: root.now.state === "none"
        width: parent.width
        Head { text: parent.isStuck ? qsTr("Miracle Drive doesn't start") : qsTr("One moment") }
        Lines { text: parent.isStuck ? qsTr("Restart this computer, and try once more. Your files are all still here.") : qsTr("Miracle Drive is just starting.") }
    }
    Repeater {
        model: root.isIn ? root.now.asks : []
        Column {
            id: somebody
            required property var modelData
            width: parent.width
            bottomPadding: 28
            Head { text: qsTr("Give %1 a place on your Drive?").arg(somebody.modelData.email) }
            Lines { text: qsTr("They get a place of their own, and nobody sees the other's files. They asked on “%1”.").arg(somebody.modelData.device) }
            Row {
                topPadding: 14
                spacing: 12
                PushButton { label: qsTr("No"); width: 90; onUse: Drive.tell({ answer: somebody.modelData.id, yes: false }) }
                PushButton { main: true; label: qsTr("Yes, make the account"); onUse: Drive.tell({ answer: somebody.modelData.id, yes: true }) }
            }
        }
    }
    Column {
        readonly property string name: (root.now.lost || "").split("/").pop()
        visible: root.now.state === "away"
        width: parent.width
        bottomPadding: 20
        Head { text: root.now.disk ? qsTr("“%1” is on “%2”").arg(parent.name).arg(root.now.disk) : qsTr("“%1” isn't where it was").arg(parent.name) }
        Lines {
            text: root.now.disk ? qsTr("Plug that drive in, and everything goes on by itself. Until then nothing in your Drive is changed or deleted.")
                : qsTr("Put it back, and everything goes on by itself. Until then nothing in your Drive is changed or deleted.")
        }
    }
    Column {
        id: trip
        readonly property var way: root.now.move || { to: "", disk: "", isUsual: false, phase: "", part: 0, canStop: false }
        visible: root.now.state === "moving"
        width: parent.width
        bottomPadding: 24
        Head { text: trip.way.disk !== "" ? qsTr("Your Drive is moving to “%1”").arg(trip.way.disk) : trip.way.isUsual ? qsTr("Your Drive is moving Home") : qsTr("Your Drive is moving") }
        Lines {
            bottomPadding: 14
            text: ({ finishing: qsTr("Finishing what is on its way first."), copying: qsTr("Copying your files. The old ones stay until all of them have arrived."),
                checking: qsTr("Making sure that every file is the same."), switching: qsTr("Almost there.") })[trip.way.phase] || ""
        }
        Item {
            width: parent.width
            height: 38
            Rectangle {
                width: parent.width - (stop.visible ? stop.width + 20 : 0)
                height: 8
                radius: 4
                anchors.verticalCenter: parent.verticalCenter
                color: Qt.alpha(Look.ink, 0.16)
                Rectangle { width: Math.max(8, parent.width * trip.way.part); height: 8; radius: 4; color: Look.chosen; Behavior on width { NumberAnimation { duration: Look.fade } } }
            }
            PushButton { id: stop; visible: trip.way.canStop; anchors.right: parent.right; width: 90; label: qsTr("Stop"); onUse: Drive.tell({ stay: true }) }
        }
    }

    // --- what stays here ----------------------------------------------------------------------
    DriveRoom { visible: root.isIn && !root.isStopped; width: parent.width }

    // --- the account ----------------------------------------------------------------------------
    SettingMore {
        id: account
        visible: root.isIn
        title: qsTr("Signed in")
        value: root.now.email || ""
        Lines {
            topPadding: 0
            bottomPadding: 14
            text: qsTr("Your other devices call this computer “%1”.").arg(root.now.device || "")
        }
        PushButton {
            width: 130
            label: qsTr("Sign out")
            ready: root.now.state !== "moving"
            onUse: root.ask({
                title: qsTr("Sign out of Miracle Drive?"),
                about: qsTr("What is on this computer stays here. But nothing new comes or goes any more, and what is only in your Drive can't be opened here."),
                yes: qsTr("Sign out"),
                does: () => { account.open = false; Drive.tell({ signOut: true }); }
            })
        }
    }

    // --- where it lives ---------------------------------------------------------------------------
    SettingMore {
        id: home
        // The answer to an older question no longer counts.
        property string picked: ""
        visible: root.isIn && root.now.state !== "moving"
        title: qsTr("Where your Drive lives")
        value: [Drive.place.disk !== "" ? "“" + Drive.place.disk + "”" : Drive.place.inside || qsTr("Home"), Drive.place.name].join(", ")
        onOpenChanged: if (open) Drive.tell({ places: true })
        options: Drive.places.map(one => ({ id: one.path, name: one.name || qsTr("Home"), about: one.free >= 0 ? qsTr("%1 free").arg(Sizes.big(one.free, "disk")) : "" }))
        chosen: (Drive.places.find(one => one.isNow) || { path: "" }).path
        onUse: id => { if (id !== home.chosen) { home.picked = id; Drive.tell({ check: id }); } }
        Lines {
            visible: text !== ""
            topPadding: 0
            bottomPadding: 14
            text: ["places", "check", "move", "stay"].includes(Drive.wrong) ? Drive.why : ""
            color: Look.warning
        }
    }
    Connections {
        target: Drive
        // It may have taken a while, and this has folded up since.
        function onFailed(what: string): void { if (what === "move") home.open = true; }
        function onPlanned(plan: var): void {
            if (plan.picked !== home.picked)
                return;
            const at = Drive.places.find(one => one.path === plan.picked), disk = at ? at.name : plan.disk;
            const name = disk !== "" ? "“" + disk + "”" : qsTr("Home"), notes = plan.notes.join(" ");
            const does = () => { home.open = false; Drive.tell({ move: plan.picked, action: plan.action }); };
            if (plan.action === "use")
                root.ask({ title: qsTr("Use the Drive that is there already?"), about: [qsTr("Your folders are on %1 already, so nothing has to be copied.").arg(name), notes].join(" ").trim(), yes: qsTr("Use it"), does: does });
            else if (plan.action === "fresh")
                root.ask({ title: qsTr("Bring everything again?"), about: [qsTr("Your folders come to %1 once more. What was changed in the lost one and hadn't been sent yet is gone.").arg(name), notes].join(" ").trim(), yes: qsTr("Bring it"), does: does });
            else
                root.ask({
                    title: qsTr("Move your Drive to %1?").arg(name),
                    about: [plan.isSame ? qsTr("That takes only a moment.") : qsTr("%1 have to be copied, and every file is compared before the old ones go to the Trash. You can go on working meanwhile.").arg(Sizes.big(plan.bytes, "disk")), notes].join(" ").trim(),
                    yes: qsTr("Move it"), does: does
                });
        }
    }
}
