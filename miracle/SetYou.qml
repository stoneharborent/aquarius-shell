// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetYou: the page "You"
// =============================================================================
import QtQuick

SettingPage {
    id: root

    Component.onCompleted: Settings.wantsPerson = true
    Component.onDestruction: Settings.wantsPerson = false
    function nameOf(what: string): string {
        const one = Settings.lists[what].find(one => one.id === Settings.chosen[what]);
        return one ? one.name : "";
    }

    title: Settings.yourName
    about: Settings.you.user && Settings.you.user !== Settings.yourName ? qsTr("This computer calls you %1.").arg(Settings.you.user) : ""
    picture: Item {
        Image { anchors.fill: parent; source: "art/wallpaper/sunrise.jpg"; sourceSize: Qt.size(640, 400); fillMode: Image.PreserveAspectCrop }
        Rectangle {
            anchors.centerIn: parent
            width: 104
            height: 104
            radius: 52
            color: Look.chosen
            Text { anchors.centerIn: parent; text: Settings.yourName.trim().charAt(0).toUpperCase(); color: Look.chosenInk; font { family: Look.words; pixelSize: 50; weight: Font.DemiBold } }
        }
    }

    SettingMore {
        id: naming
        first: true
        title: qsTr("Your name")
        value: Settings.yourName
        onOpenChanged: if (open) { name.text = Settings.yourName; name.forceActiveFocus(); name.all(); } else name.focus = false
        Row {
            spacing: 10
            AskField { id: name; width: root.room - 130; hint: qsTr("What are you called?"); onAccepted: save.use() }
            PushButton { id: save; width: 120; height: 42; main: true; label: qsTr("Save"); ready: name.text.trim() !== ""; onUse: { if (ready) Settings.choose("name", name.text.trim()); naming.open = false; } }
        }
    }
    SettingMore {
        id: secret
        property bool busy: false
        title: qsTr("Password")
        value: secret.busy ? qsTr("Changing it") : done.running ? qsTr("Changed") : qsTr("Change it")
        onOpenChanged: if (open) old.forceActiveFocus(); else for (const field of [old, fresh, again]) { field.clear(); field.focus = false; }
        function change(): void {
            if (!go.ready)
                return;
            secret.busy = true;
            Settings.tell({ password: [old.text, fresh.text] });
        }
        Connections {
            target: Settings
            function onDid(what: string): void {
                if (what !== "password")
                    return;
                secret.busy = false;
                secret.open = false;
                done.restart();
            }
            function onWrongChanged(): void { if (Settings.wrong.startsWith("password")) secret.busy = false; }
        }
        Timer { id: done; interval: 6000 }
        Column {
            width: parent.width
            spacing: 10
            Text {
                visible: Settings.wrong.startsWith("password")
                width: parent.width
                wrapMode: Text.Wrap
                text: Settings.wrong === "password-old" ? qsTr("The old password isn't right.") : Settings.wrong === "password-new" ? qsTr("The new one is too easy to guess. Make it longer, or use a few words.") : qsTr("It wasn't changed. Try it once more.")
                color: Look.warning
                font { family: Look.words; pixelSize: Look.small; weight: Font.Medium }
            }
            AskField { id: old; width: parent.width; secret: true; hint: qsTr("The password you have now"); KeyNavigation.tab: fresh; onAccepted: fresh.forceActiveFocus() }
            AskField { id: fresh; width: parent.width; secret: true; hint: qsTr("A new one"); KeyNavigation.tab: again; KeyNavigation.backtab: old; onAccepted: again.forceActiveFocus() }
            AskField { id: again; width: parent.width; secret: true; hint: qsTr("The new one again"); KeyNavigation.backtab: fresh; onAccepted: secret.change() }
            PushButton { id: go; width: parent.width; height: 42; main: true; label: qsTr("Change the password"); ready: !secret.busy && old.text !== "" && fresh.text.length >= 6 && again.text === fresh.text; onUse: secret.change() }
        }
    }
    SettingMore {
        title: qsTr("Language")
        about: qsTr("Counts from the next time you sign in")
        value: root.nameOf("language")
        options: Settings.lists.language
        chosen: Settings.chosen.language
        onUse: id => { Settings.choose("language", id); open = false; }
    }
    SettingMore {
        title: qsTr("Where you are")
        about: qsTr("Sets the clock, and when the sun goes down")
        value: root.nameOf("zone")
        options: Settings.lists.zone
        chosen: Settings.chosen.zone
        onUse: id => { Settings.choose("zone", id); open = false; }
    }
}
