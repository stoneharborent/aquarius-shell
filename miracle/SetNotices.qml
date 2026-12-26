// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetNotices: the page "Notifications"
// =============================================================================
import QtQuick

import "desk.js" as DeskFile

SettingPage {
    id: root

    // The apps of all your projects, those you used lately, and any other that has
    // something to say or was hushed before. Not every app there is.
    readonly property var apps: {
        const ids = Projects.all.reduce((all, project) => all.concat(project.apps), []).concat(Desk.used, Notices.items.map(item => item.key), Desk.hush);
        const known = ProjectApps.everyApp();
        return known.filter(app => ids.some(id => DeskFile.same(id, app.key)));
    }
    function hush(key: string): void {
        const rest = Desk.hush.filter(id => !DeskFile.same(id, key));
        Desk.set("hush", rest.length < Desk.hush.length ? rest : rest.concat([key]));
    }

    title: Notices.quiet ? qsTr("Nothing disturbs you") : qsTr("They come in the bar")
    about: Notices.quiet ? qsTr("Everything waits in the list behind the bell.") : qsTr("One at a time, and never over your work.")
    picture: Item {
        Wallpaper { anchors.fill: parent; wall: Projects.current.wall }
        Rectangle {
            width: parent.width
            height: 40
            color: Look.bar
            Mark { x: 12; anchors.verticalCenter: parent.verticalCenter; size: 20 }
            Glyph { anchors { right: parent.right; rightMargin: 14; verticalCenter: parent.verticalCenter } size: 18; name: Notices.quiet ? "moon" : "bell" }
            Rectangle {
                anchors { right: parent.right; rightMargin: 44; verticalCenter: parent.verticalCenter }
                width: Notices.quiet ? 0 : 172
                height: 28
                radius: 9
                clip: true
                color: Look.pill
                border { width: 1; color: Look.pillEdge }
                Behavior on width { NumberAnimation { duration: Look.glide; easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve } } }
                Rectangle { x: 11; anchors.verticalCenter: parent.verticalCenter; width: 7; height: 7; radius: 4; color: Look.accent }
                Text { x: 27; anchors.verticalCenter: parent.verticalCenter; text: qsTr("Footage copied"); color: Look.ink; font { family: Look.words; pixelSize: Look.small; weight: Font.DemiBold } }
            }
        }
    }

    SettingSwitch {
        first: true
        title: qsTr("Quiet")
        about: qsTr("Nothing shows in the bar. Only what can't wait, like an empty battery.")
        on: Notices.quiet
        onUse: Notices.setQuiet(!Notices.quiet)
    }
    SettingSwitch {
        title: qsTr("Light up the bar")
        about: qsTr("For when you don't hear or see it at first")
        on: Desk.saved.flash === true
        onUse: { Desk.set("flash", !on); Settings.set("flash", Desk.saved.flash); }
    }
    SettingWords { text: qsTr("Who may show something in the bar") }
    Repeater {
        model: root.apps
        SettingRow {
            id: one
            required property var modelData
            required property int index
            readonly property bool on: !Desk.hush.some(id => DeskFile.same(id, one.modelData.key))
            first: one.index === 0
            height: 56
            AppPicture { parent: one; anchors.verticalCenter: parent.verticalCenter; width: 32; height: 32; source: one.modelData.picture; name: one.modelData.name }
            Text { parent: one; x: 46; anchors.verticalCenter: parent.verticalCenter; width: parent.width - 110; elide: Text.ElideRight; textFormat: Text.PlainText; text: one.modelData.name; color: Look.ink; font { family: Look.words; pixelSize: 15; weight: Font.Medium } }
            Switch { on: one.on; label: one.modelData.name; onUse: root.hush(one.modelData.key) }
        }
    }
}
