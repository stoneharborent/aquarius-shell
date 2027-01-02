// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FirstYou: what you are called, and your password if there is no account yet
// =============================================================================
import QtQuick

import "first-plan.js" as Plan

FirstPage {
    id: root

    readonly property bool makes: First.makes && !First.made
    readonly property string missing: root.makes ? Plan.missing(name.text, password.text, again.text)
        : name.text.trim() === "" ? "name" : ""
    // Nobody is told off before they had a chance to type.
    readonly property string trouble: First.wrong === "make" ? qsTr("That didn't work. Try it once more.")
        : root.missing === "short" && password.text !== "" && !password.activeFocus ? qsTr("Your password needs at least %1 letters or numbers").arg(Plan.SHORTEST)
        : root.missing === "different" && again.text.length >= password.text.length ? qsTr("The two passwords are not the same")
        : ""

    title: qsTr("What's your name?")
    about: root.makes ? qsTr("And a password, so that only you can use this computer.") : qsTr("You see it when you sign in.")
    ready: root.missing === ""
    width: 460
    height: fields.height + 44

    does: () => {
        First.call(name.text);
        if (root.makes)
            First.makeAccount(password.text);
        else
            root.next();
    }
    Connections {
        target: First
        function onDid(what: string): void {
            if (what === "make")
                root.next();
        }
    }

    Column {
        id: fields
        x: 22
        y: 22
        width: parent.width - 44
        spacing: 10

        AskField {
            id: name
            width: parent.width
            glyph: "you"
            hint: qsTr("Your name")
            text: First.name
            focus: true
            enabled: !First.made
            KeyNavigation.tab: password
            onAccepted: root.makes ? password.forceActiveFocus() : root.use()
        }
        AskField {
            id: password
            visible: root.makes
            width: parent.width
            secret: true
            hint: qsTr("A password")
            KeyNavigation.tab: again
            onAccepted: again.forceActiveFocus()
        }
        AskField {
            id: again
            visible: root.makes
            width: parent.width
            secret: true
            hint: qsTr("The same password once more")
            KeyNavigation.tab: name
            onAccepted: root.use()
        }
        Text {
            width: parent.width
            topPadding: 4
            leftPadding: 2
            wrapMode: Text.Wrap
            textFormat: Text.PlainText
            text: root.trouble || (name.text.trim() === "" ? qsTr("Your first name is enough.")
                : qsTr("Your account is called %1").arg(First.user || Plan.accountName(name.text, First.others)))
            color: root.trouble !== "" ? Look.warning : Look.quiet
            font { family: Look.words; pixelSize: Look.small; weight: Font.Medium }
        }
    }
}
