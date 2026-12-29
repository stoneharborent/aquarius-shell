// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// DriveDoor: the way into Miracle Drive, where nobody is signed in yet
// =============================================================================
// An email with its password on one side, and a code for a phone on the other. Below them is
// the way to an account of one's own, which the owner of the Drive has to allow first. The
// first start, Settings and Files show the same one, and what it says comes from
// drive-door.js. Once somebody is in, `Drive.now.door` is gone, and what comes then is up to
// whoever shows this. The words above it are theirs to show as well.
//
// `framed`: it lies on a pane of glass of its own size, and has its buttons outside of it.
// =============================================================================
import QtQuick
import Quickshell

import "door-plan.js" as Plan

FocusScope {
    id: root

    property bool framed: false
    // Somebody wants to go on without it.
    signal skipped()

    readonly property var door: Drive.now.door || { drives: null, drive: null, canAsk: true, isStuck: false, code: "", ask: null }
    readonly property var ask: root.door.ask || { state: "", email: null, why: "" }
    readonly property string place: root.door.drive ? root.door.drive.name : ""
    readonly property bool isBack: Drive.now.state === "signIn"
    readonly property bool isAsking: root.ask.email !== null
    readonly property bool isWaiting: ["waiting", "away"].includes(root.ask.state)
    // There was a yes, and only the last step went wrong.
    readonly property bool isMade: root.ask.state === "failed"
    // There is no code yet, and there may be one in a moment.
    readonly property bool isSoon: root.ask.state === "" && (root.door.drive !== null || root.door.drives === null)

    // "in", "new" (an account) or "where" (another Drive). Whoever has asked for an account waits.
    property string page: "in"
    property string before: "in"
    readonly property string at: root.isAsking ? "waiting" : root.page
    property string email: ""
    property string password: ""
    property string address: ""
    readonly property string known: Drive.now.email || ""
    onKnownChanged: {
        if (root.email !== "")
            return;
        root.email = root.known;
        if (root.at === "in" && face.item)
            face.item.goOn();
    }
    Component.onCompleted: root.email = root.known

    // The order that is on its way.
    property string busy: ""
    function tell(order: string, value: var): void {
        root.busy = order;
        Drive.tell({ [order]: value });
    }
    onDoorChanged: if (!Drive.now.door) root.busy = "";
    Connections {
        target: Drive
        function onDid(what: string): void {
            if (what !== root.busy)
                return;
            // Signing in is over when the door is gone.
            if (what !== "enter")
                root.busy = "";
            if (what !== "find")
                root.password = "";
            if (what === "find")
                root.back();
            else if (what === "join")
                root.page = "in";
        }
        function onFailed(what: string): void { if (what === root.busy) root.busy = ""; }
    }

    // --- what it says ------------------------------------------------------------------------
    readonly property string title: root.at === "new" ? qsTr("Make your account")
        : root.at === "where" ? qsTr("Which Drive is yours?")
        : root.at === "in" ? root.isBack ? qsTr("Sign in again") : qsTr("Bring your Drive here")
        : root.isWaiting ? qsTr("Waiting for a yes") : root.ask.state === "no" ? qsTr("The owner said no") : root.ask.state === "over" ? qsTr("Nobody has answered") : qsTr("That didn't work")
    readonly property string about: root.at === "new" ? qsTr("You get a place of your own on the Drive at home.")
        : root.at === "where" ? qsTr("One that isn't at home needs its address.")
        : root.at === "in" ? root.isBack ? qsTr("Your Drive has signed this computer out. The files on it are still here.") : qsTr("Sign in, and your films, scripts and notes are on this computer too.")
        : root.isWaiting ? qsTr("You can go on. Your Drive comes by itself as soon as the owner has said yes.")
        : root.ask.state === "failed" ? root.sentence(root.ask.why) : qsTr("Talk to the owner of the Drive, and then ask once more.")
    function sentence(text: string): string {
        return text === "" ? "" : text.charAt(0).toUpperCase() + text.slice(1) + (/[.!?]$/.test(text) ? "" : ".");
    }
    // What went wrong last, for whoever has to try again.
    readonly property string trouble: {
        const what = Drive.wrong, code = Drive.code;
        if (!["enter", "join", "find"].includes(what))
            return "";
        return what === "find" ? code === 404 ? qsTr("There is no Miracle Drive at that address.") : root.sentence(Drive.why)
            : code === 401 ? qsTr("Wrong email or password.")
            : code === 502 ? qsTr("“%1” doesn't answer. Is it on, and in the same network?").arg(root.place)
            : what === "join" && code === 409 ? qsTr("That email has an account already. Sign in with its password.")
            : root.sentence(Drive.why);
    }

    // --- the main button, and the one that goes back ---------------------------------------------
    readonly property bool isTyped: root.email.trim() !== "" || root.password !== ""
    readonly property string strength: Plan.strength(root.password, root.email)
    readonly property string go: root.busy !== "" ? qsTr("One moment")
        : root.at === "new" ? qsTr("Make account")
        : root.at === "where" ? qsTr("Look there")
        : root.at === "waiting" ? root.isWaiting ? qsTr("Go on") : root.isMade ? qsTr("Sign in") : qsTr("Try again")
        : root.framed && !root.isTyped ? qsTr("Not now") : qsTr("Sign in")
    readonly property bool ready: root.busy === "" && (root.at === "new" ? root.door.drive !== null && Plan.isEmail(root.email) && root.strength !== "short"
        : root.at === "where" ? root.address.trim() !== ""
        : root.at === "waiting" || root.framed && !root.isTyped || root.door.drive !== null && root.email.trim() !== "" && root.password !== "")
    readonly property bool canBack: root.at === "new" || root.at === "where"
    function back(): void {
        root.show(root.at === "where" ? root.before : "in");
    }
    function use(): void {
        if (!root.ready)
            return;
        if (root.at === "new") {
            root.tell("join", { email: root.email.trim(), password: root.password });
        } else if (root.at === "where") {
            root.tell("find", root.address.trim());
        } else if (root.at === "waiting") {
            if (root.isWaiting)
                root.skipped();
            else
                root.leave(root.isMade ? "in" : "new");
        } else if (root.framed && !root.isTyped) {
            root.skipped();
        } else {
            root.tell("enter", { email: root.email.trim(), password: root.password });
        }
    }
    // Nobody waits for that account any more.
    function leave(page: string): void {
        root.email = root.ask.email;
        root.page = page;
        root.tell("leave", true);
    }
    function show(page: string): void {
        Drive.wrong = "";
        if (page === "where") {
            root.address = "";
            root.before = root.page;
            Drive.tell({ look: true });
        } else if (root.page !== "where") {
            // The password for one isn't the password for the other.
            root.password = "";
        }
        root.page = page;
    }
    // One that somebody has just switched on shows up there too.
    Timer { running: root.at === "where" && root.busy === ""; interval: 5000; repeat: true; onTriggered: Drive.tell({ look: "more" }) }
    // One step back. From the first page on it means what it means there.
    Keys.onEscapePressed: event => {
        if (root.canBack && root.busy === "")
            root.back();
        else
            event.accepted = false;
    }

    implicitWidth: !root.framed ? 640 : root.at !== "in" ? 520 : root.door.canAsk ? 880 : 448
    implicitHeight: face.item ? face.item.height : 0
    readonly property int edge: root.framed ? 24 : 0

    Loader {
        id: face
        focus: true
        width: root.width
        sourceComponent: ({ "in": inside, "new": account, "where": others, "waiting": waiting })[root.at]
        onLoaded: {
            item.forceActiveFocus();
            come.restart();
        }
        NumberAnimation { id: come; target: face; property: "opacity"; from: 0; to: 1; duration: Look.fade }
    }

    // --- its parts -----------------------------------------------------------------------------
    component Words: Text { wrapMode: Text.Wrap; textFormat: Text.PlainText; color: Look.quiet; lineHeight: 1.2; font { family: Look.words; pixelSize: Look.text } }
    component Line: Rectangle { width: 1; height: 1; color: Look.line }
    component Link: Text {
        id: link
        signal use()
        color: Look.ink
        activeFocusOnTab: true
        font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold; underline: link.activeFocus }
        Accessible.role: Accessible.Button
        Accessible.name: text
        Accessible.onPressAction: link.use()
        Keys.onReturnPressed: link.use()
        Keys.onEnterPressed: link.use()
        Keys.onSpacePressed: link.use()
        MouseArea { anchors.fill: parent; anchors.margins: -8; cursorShape: Qt.PointingHandCursor; onClicked: link.use() }
    }
    // Which Drive it is about, or what went wrong.
    component Found: Item {
        id: found
        readonly property bool isWrong: root.trouble !== "" || root.door.isStuck
        readonly property int many: (root.door.drives || []).length
        implicitHeight: 13 + words.height
        Glyph {
            x: 2
            y: 14
            size: 17
            line: found.isWrong || !root.door.drive ? 1.6 : 2.4
            name: found.isWrong ? "alert" : root.door.drive ? "tick" : "search"
            color: found.isWrong ? Look.warning : root.door.drive ? Look.accent : Look.quiet
        }
        Flow {
            id: words
            x: 27
            y: 13
            width: found.width - 27
            spacing: 10
            Words {
                width: Math.min(implicitWidth, words.width)
                text: root.trouble !== "" ? root.trouble
                    : root.door.isStuck ? qsTr("Miracle Drive doesn't start here. Restart this computer, and try once more.")
                    : root.door.drive ? (root.isBack || found.many === 0 ? qsTr("Your Drive is on “%1”") : found.many === 1 ? qsTr("Found your Drive at home, on “%1”") : qsTr("One of %2 at home, on “%1”")).replace("%2", found.many).replace("%1", root.place)
                    : root.door.drives === null ? qsTr("Looking for your Drive at home") : qsTr("There is no Drive in this network")
                color: found.isWrong ? Look.warning : Look.quiet
            }
            Link {
                visible: root.isBack || !root.door.isStuck && (root.door.drive || root.door.drives) !== null && (root.trouble === "" || Drive.code === 502)
                text: root.door.drive ? qsTr("Change") : qsTr("Type its address")
                onUse: root.show("where")
            }
        }
    }
    // A code for a phone, or what is in its place while there is none.
    component Paper: Item {
        id: paper
        property string glyph: "stack"
        property bool isSoon: false
        implicitWidth: 150
        implicitHeight: 150
        QrCode {
            anchors.fill: parent
            visible: text !== ""
            opacity: root.ask.state === "away" ? 0.4 : 1
            text: root.door.code
            Behavior on opacity { NumberAnimation { duration: Look.fade } }
        }
        Rectangle {
            anchors.fill: parent
            visible: root.door.code === ""
            radius: 16
            color: Look.field
            Glyph { anchors.centerIn: parent; visible: !paper.isSoon; size: 44; line: 1.2; name: paper.glyph; color: Look.quiet }
        }
    }

    // --- signing in ----------------------------------------------------------------------------------
    Component {
        id: inside
        FocusScope {
            id: it
            // The code is beside the fields, or below them where that is too narrow. In a window its
            // words are under it, or they wouldn't fit either.
            readonly property bool isBeside: root.framed || it.width >= 560
            readonly property int side: !root.door.canAsk || !it.isBeside ? it.width - 2 * root.edge : root.framed ? 400 : it.width - 246
            readonly property real under: Math.max(root.framed ? 192 : 0, fields.y + fields.height + (root.framed ? 14 : 0), !phone.visible ? 0 : phone.y + phone.height + (root.framed ? 20 : 0)) + (root.framed ? 0 : 24)
            width: root.width
            height: it.under + (more.visible ? 47 : 0)
            Component.onCompleted: (root.email === "" ? email : password).focus = true
            // The email is there already, so only the password has to be typed.
            function goOn(): void { if (email.activeFocus) password.forceActiveFocus(); }

            Column {
                id: fields
                x: root.edge
                y: root.edge
                width: it.side
                AskField {
                    id: email
                    width: parent.width
                    height: 48
                    tabs: true
                    glyph: "you"
                    hint: qsTr("Your email")
                    text: root.email
                    onTextChanged: { root.email = text; Drive.wrong = ""; }
                    onAccepted: if (root.ready) root.use(); else password.forceActiveFocus()
                }
                Item { width: 1; height: 12 }
                AskField {
                    id: password
                    width: parent.width
                    height: 48
                    tabs: true
                    secret: true
                    hint: qsTr("Your password")
                    text: root.password
                    onTextChanged: { root.password = text; Drive.wrong = ""; }
                    onAccepted: root.use()
                }
                Found { width: parent.width }
                Item { visible: !root.framed; width: 1; height: 20 }
                PushButton { visible: !root.framed; width: parent.width; height: 46; main: true; label: root.go; ready: root.ready; onUse: root.use() }
            }

            // "or", between two lines.
            Item {
                id: or
                visible: root.door.canAsk
                x: it.isBeside ? fields.x + it.side + 28 : 0
                y: it.isBeside ? root.edge : fields.height + 18
                width: it.isBeside ? 0 : it.width
                height: it.isBeside ? root.framed ? 148 : Math.max(fields.height, phone.height) : 22
                Line { height: it.isBeside ? or.height / 2 - 17 : 1; width: it.isBeside ? 1 : or.width / 2 - 20; y: it.isBeside ? 0 : 11 }
                Line { height: it.isBeside ? or.height / 2 - 17 : 1; width: it.isBeside ? 1 : or.width / 2 - 20; x: or.width - (it.isBeside ? 0 : width); y: it.isBeside ? or.height / 2 + 17 : 11 }
                Text { anchors.centerIn: parent; text: qsTr("or"); color: Look.quiet; font { family: Look.words; pixelSize: Look.text } }
            }

            Item {
                id: phone
                readonly property bool isUnder: it.isBeside && !root.framed
                visible: root.door.canAsk
                x: it.isBeside ? or.x + (root.framed ? 30 : 28) : 0
                y: root.framed ? 22 : it.isBeside ? 0 : or.y + 40
                width: root.framed ? 374 : phone.isUnder ? 190 : it.width
                height: phone.isUnder ? told.y + told.height : Math.max(paper.height, told.y + told.height)
                Paper {
                    id: paper
                    x: phone.isUnder ? 20 : 0
                    glyph: ({ "no": "cross", "failed": "alert" })[root.ask.state] || "stack"
                    isSoon: root.isSoon
                }
                Column {
                    id: told
                    x: phone.isUnder ? 0 : 170
                    y: phone.isUnder ? 162 : 8
                    width: phone.width - x
                    spacing: 4
                    component Told: Words { width: parent.width; horizontalAlignment: phone.isUnder ? Text.AlignHCenter : Text.AlignLeft }
                    Told {
                        color: Look.ink
                        font { pixelSize: phone.isUnder ? 15 : 16; weight: Font.DemiBold }
                        text: root.ask.state === "no" ? qsTr("The answer was no")
                            : root.ask.state === "failed" ? qsTr("That didn't work")
                            : root.ask.state === "away" ? qsTr("Your Drive doesn't answer")
                            : root.door.drive || root.isSoon ? qsTr("Point your iPhone here") : qsTr("Is your Drive on?")
                    }
                    Told {
                        lineHeight: 1.25
                        text: root.ask.state === "no" ? qsTr("Somebody didn't want this computer in your Drive.")
                            : root.ask.state === "failed" ? root.sentence(root.ask.why)
                            : root.ask.state === "away" ? qsTr("This goes on by itself as soon as it is back.")
                            : root.door.isStuck ? qsTr("There is a code here as soon as Miracle Drive has started.")
                            : root.door.drive || root.isSoon ? qsTr("Open its camera, tap what it shows, and say yes there. Nothing to type here.") : qsTr("Its computer has to be on, and in the same network as this one.")
                    }
                    Link {
                        visible: ["no", "failed"].includes(root.ask.state)
                        anchors.horizontalCenter: phone.isUnder ? parent.horizontalCenter : undefined
                        topPadding: 4
                        text: qsTr("Ask once more")
                        color: Look.accent
                        onUse: Drive.tell({ again: true })
                    }
                }
            }

            Line { visible: more.visible; y: it.under; width: it.width }
            Row {
                id: more
                visible: root.door.canAsk && !root.isBack
                y: it.under + 14
                anchors.horizontalCenter: parent.horizontalCenter
                spacing: 7
                Text { text: qsTr("New here?"); color: Look.quiet; font { family: Look.words; pixelSize: 15 } }
                Link { text: qsTr("Create an account"); font.pixelSize: 15; onUse: root.show("new") }
            }
        }
    }

    // --- a new account ------------------------------------------------------------------------------------
    Component {
        id: account
        FocusScope {
            id: it
            width: root.width
            height: rest.y + rest.height
            Column {
                id: fields
                x: root.edge
                y: root.edge
                width: it.width - 2 * root.edge
                AskField {
                    width: parent.width
                    height: 48
                    tabs: true
                    glyph: "you"
                    hint: qsTr("Your email")
                    focus: true
                    text: root.email
                    onTextChanged: { root.email = text; Drive.wrong = ""; }
                    onAccepted: if (root.ready) root.use(); else password.forceActiveFocus()
                }
                Item { width: 1; height: 12 }
                AskField {
                    id: password
                    width: parent.width
                    height: 48
                    tabs: true
                    secret: true
                    readable: true
                    hint: qsTr("A new password")
                    text: root.password
                    tail: root.password === "" ? "" : ({ "short": qsTr("Too short"), "easy": qsTr("Easy to guess"), "good": qsTr("Good"), "strong": qsTr("Strong") })[root.strength]
                    tailInk: root.strength === "easy" ? Look.warning : root.strength === "short" ? Look.quiet : Look.accent
                    onTextChanged: { root.password = text; Drive.wrong = ""; }
                    onAccepted: root.use()
                }
                Found { width: parent.width }
            }
            Line { y: rest.y; width: it.width }
            Column {
                id: rest
                y: Math.max(root.framed ? 183 : 0, fields.y + fields.height + 18)
                width: it.width
                Row {
                    height: 52
                    anchors.horizontalCenter: parent.horizontalCenter
                    spacing: 9
                    Glyph { anchors.verticalCenter: parent.verticalCenter; size: 18; name: "phone"; color: Look.quiet }
                    Words { width: Math.min(implicitWidth, it.width - 40); anchors.verticalCenter: parent.verticalCenter; text: qsTr("The owner of this Drive says yes first, on a phone or a computer.") }
                }
                Buttons { width: parent.width }
            }
        }
    }
    component Buttons: Item {
        id: buttons
        visible: !root.framed
        height: visible ? 58 : 0
        Row {
            y: 12
            anchors.horizontalCenter: parent.horizontalCenter
            spacing: 12
            PushButton { visible: root.canBack; width: 120; height: 46; label: qsTr("Back"); ready: root.busy === ""; onUse: root.back() }
            PushButton { width: 168; height: 46; main: true; label: root.go; ready: root.ready; onUse: root.use() }
        }
    }

    // --- another Drive -----------------------------------------------------------------------------------------
    Component {
        id: others
        FocusScope {
            id: it
            width: root.width
            height: rest.y + rest.height + root.edge
            Flickable {
                id: list
                x: root.edge
                y: root.edge
                width: it.width - 2 * root.edge
                // Of more than three the next one looks out below them.
                height: Math.min(contentHeight, 182)
                contentHeight: rows.height
                interactive: contentHeight > height
                clip: interactive
                boundsBehavior: Flickable.StopAtBounds
                Column {
                    id: rows
                    width: list.width
                    spacing: 4
                    Repeater {
                        model: ScriptModel { values: root.door.drives || []; objectProp: "server" }
                        Place {}
                    }
                }
            }
            Column {
                id: rest
                x: root.edge
                y: list.y + list.height + (list.height > 0 ? 12 : 0)
                width: list.width
                AskField {
                    width: parent.width
                    height: 48
                    tabs: true
                    glyph: "web"
                    hint: qsTr("Its address, like 192.168.1.20")
                    focus: true
                    text: root.address
                    onTextChanged: { root.address = text; Drive.wrong = ""; }
                    onAccepted: root.use()
                }
                Words { visible: root.trouble !== ""; width: parent.width; topPadding: 10; text: root.trouble; color: Look.warning }
                Item { visible: !root.framed; width: 1; height: 8 }
                Buttons { width: parent.width }
            }
        }
    }
    // One of the Drives at home.
    component Place: Rectangle {
        id: one
        required property var modelData
        readonly property bool isIt: root.door.drive !== null && root.door.drive.server === one.modelData.server
        width: parent ? parent.width : 0
        height: 48
        radius: 14
        color: hover.hovered ? Look.lit : Look.field
        border { width: one.activeFocus ? 1.5 : 0; color: Look.accent }
        activeFocusOnTab: true
        Accessible.role: Accessible.RadioButton
        Accessible.name: one.modelData.name
        Accessible.checked: one.isIt
        Accessible.onPressAction: one.pick()
        Keys.onReturnPressed: one.pick()
        Keys.onEnterPressed: one.pick()
        Keys.onSpacePressed: one.pick()
        function pick(): void {
            Drive.tell({ pick: one.modelData.server });
            root.back();
        }
        Glyph { x: 14; anchors.verticalCenter: parent.verticalCenter; name: "stack"; color: Look.quiet }
        Text {
            x: 42
            width: address.x - x - 14
            anchors.verticalCenter: parent.verticalCenter
            elide: Text.ElideRight
            textFormat: Text.PlainText
            text: one.modelData.name
            color: Look.ink
            font { family: Look.words; pixelSize: 15; weight: Font.DemiBold }
        }
        Text {
            id: address
            x: Math.max(parent.width * 0.4, parent.width - 44 - implicitWidth)
            width: Math.min(implicitWidth, parent.width - 44 - x)
            anchors.verticalCenter: parent.verticalCenter
            elide: Text.ElideMiddle
            textFormat: Text.PlainText
            text: Plan.shortAddress(one.modelData.server)
            color: Look.quiet
            font { family: Look.numbers; pixelSize: Look.small }
        }
        Glyph { visible: one.isIt; anchors { right: parent.right; rightMargin: 14; verticalCenter: parent.verticalCenter } size: 17; line: 2.4; name: "tick"; color: Look.accent }
        HoverHandler { id: hover; cursorShape: Qt.PointingHandCursor }
        Tap { onTapped: one.pick() }
    }

    // --- until the owner has said yes --------------------------------------------------------------------------------
    Component {
        id: waiting
        FocusScope {
            id: it
            width: root.width
            height: rest.y + rest.height
            Paper { id: paper; x: root.edge; y: root.edge; glyph: ({ "no": "cross", "failed": "alert" })[root.ask.state] || "stack" }
            Column {
                id: told
                x: paper.x + 174
                y: paper.y + 8
                width: it.width - x - root.edge
                spacing: 4
                Words { width: parent.width; elide: Text.ElideMiddle; wrapMode: Text.NoWrap; text: root.ask.email || ""; color: Look.ink; font { pixelSize: 16; weight: Font.DemiBold } }
                Words {
                    width: parent.width
                    lineHeight: 1.25
                    text: root.ask.state === "away" ? qsTr("“%1” doesn't answer right now. This goes on by itself as soon as it is back.").arg(root.place)
                        : root.isMade ? qsTr("The owner said yes, and your account is there. You can sign in with your password.")
                        : root.isWaiting ? qsTr("The owner of “%1” can say yes on their own computer. If they are here, they can also point their phone at this code.").arg(root.place)
                        : qsTr("There is no account for this email on “%1”.").arg(root.place)
                }
            }
            Line { visible: !root.isMade; y: rest.y; width: it.width }
            Column {
                id: rest
                y: Math.max(paper.y + paper.height, told.y + told.height) + 20
                width: it.width
                Row {
                    visible: !root.isMade
                    height: 47
                    topPadding: 14
                    anchors.horizontalCenter: parent.horizontalCenter
                    spacing: 7
                    Text { text: root.isWaiting ? qsTr("Changed your mind?") : qsTr("Have an account?"); color: Look.quiet; font { family: Look.words; pixelSize: 15 } }
                    Link { text: root.isWaiting ? qsTr("Don't ask any more") : qsTr("Sign in"); font.pixelSize: 15; onUse: root.leave("in") }
                }
                Buttons { width: parent.width; visible: !root.framed && !root.isWaiting }
            }
        }
    }
}
