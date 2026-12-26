// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetProjects: the page "Projects and apps"
// =============================================================================
import QtQuick

import Quickshell

import "../services"

SettingPage {
    id: root

    readonly property int many: Projects.shown.length

    title: root.many === 1 ? qsTr("You have one project") : qsTr("You have %1 projects").arg(root.many)
    about: qsTr("%1 is open.").arg(Desk.projectName)
    note: qsTr("Every project keeps its own windows, apps and wallpaper.")
    picture: Item {
        Repeater {
            // The open one in front.
            model: Projects.shown.slice().sort((a, b) => a.open - b.open || a.last - b.last).slice(-3)
            Item {
                id: card
                required property var modelData
                required property int index
                readonly property int back: Math.min(3, root.many) - 1 - card.index
                x: 46 + card.back * 32
                y: 58 - card.back * 21
                width: 184
                height: 115
                Rounded { anchors.fill: parent; radius: 11; Wallpaper { anchors.fill: parent; wall: card.modelData.wall } }
                Rectangle { anchors.fill: parent; radius: 11; color: "transparent"; border { width: card.back === 0 ? 2.5 : 1; color: card.back === 0 ? Look.chosen : Look.cardEdge } }
                Row {
                    visible: card.back === 0
                    anchors.centerIn: parent
                    spacing: 6
                    Repeater { model: ProjectApps.picturesOf(card.modelData.apps).slice(0, 4); Image { required property string modelData; width: 26; height: 26; source: modelData; sourceSize: Qt.size(52, 52) } }
                }
            }
        }
    }

    SettingRow {
        first: true
        title: qsTr("All projects")
        about: qsTr("Rename them, put them away, or start a new one")
        PushButton { label: qsTr("Open the wall"); onUse: Panels.toggle("wall", Panels.screen || Quickshell.screens[0]) }
    }
    SettingWords { text: qsTr("What opens with what"); bottomPadding: 6 }
    Repeater {
        model: [["web", qsTr("Links and websites")], ["mail", qsTr("Email")], ["video", qsTr("Videos")], ["music", qsTr("Music and sound")], ["pictures", qsTr("Pictures")], ["pages", qsTr("PDF pages")]].filter(kind => kind[0] in Settings.opens)
        SettingMore {
            id: one
            required property var modelData
            required property int index
            readonly property var about_: Settings.opens[one.modelData[0]] || { now: "", all: [] }
            readonly property var now: one.about_.all.find(app => app.id === one.about_.now)
            first: one.index === 0
            title: one.modelData[1]
            value: one.now ? one.now.name : qsTr("Asks you")
            chosen: one.about_.now
            options: one.about_.all.map(app => {
                const id = app.id.replace(/\.desktop$/, ""), entry = AppIdentity.lookupPinned(id);
                return { id: app.id, name: app.name, picture: ProjectApps.pictureFor(AppIdentity.normaliseId(id), entry, id) };
            })
            onUse: id => { Settings.tell({ opens: [one.modelData[0], id] }); one.open = false; }
        }
    }
}
