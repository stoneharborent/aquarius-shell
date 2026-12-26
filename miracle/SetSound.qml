// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetSound: the page "Sound"
// =============================================================================
import QtQuick

import Quickshell.Services.Pipewire

SettingPage {
    id: root

    readonly property var mouths: Pipewire.nodes.values.filter(node => node.audio && node.isSink && !node.isStream)
    // A monitor is what a speaker plays, recorded back. Nobody speaks into that.
    readonly property var ears: Pipewire.nodes.values.filter(node => node.audio && !node.isSink && !node.isStream)
    readonly property var ear: Pipewire.defaultAudioSource
    function named(node: var): string {
        return node ? node.nickname || node.description || node.name : "";
    }
    function choices(nodes: var): var {
        return nodes.map(node => ({ id: node.name, name: root.named(node), about: "" }));
    }
    PwObjectTracker { objects: [root.ear] }

    title: Levels.hasSound ? root.named(Pipewire.defaultAudioSink) : qsTr("Nothing plays sound here")
    about: !Levels.hasSound ? qsTr("Connect a speaker or headphones.") : Levels.muted ? qsTr("It is silent now.") : qsTr("Your sound comes out here.")
    picture: Item {
        Row {
            anchors.centerIn: parent
            spacing: 5
            Repeater {
                model: 25
                Rectangle {
                    required property int index
                    // The shape of a word: soft at both ends.
                    readonly property real tall: Math.abs(Math.sin(index * 1.9) * 0.55 + Math.sin(index * 0.73) * 0.45) * Math.sin((index + 1) / 26 * Math.PI)
                    anchors.verticalCenter: parent.verticalCenter
                    width: 5
                    height: 6 + 150 * tall * Levels.sound
                    radius: 2.5
                    color: Levels.sound > 0 ? Look.accent : Look.quiet
                    Behavior on height { NumberAnimation { duration: Look.fade; easing.type: Easing.OutCubic } }
                }
            }
        }
    }

    SettingRow {
        visible: Levels.hasSound
        first: true
        title: qsTr("Volume")
        SettingSlider { width: root.room * 0.67; label: qsTr("Volume"); level: Levels.sound; onMoved: level => Levels.setSound(level) }
    }
    SettingMore {
        visible: root.mouths.length > 0
        title: qsTr("Plays on")
        value: root.named(Pipewire.defaultAudioSink)
        options: root.choices(root.mouths)
        chosen: Pipewire.defaultAudioSink ? Pipewire.defaultAudioSink.name : ""
        onUse: id => { Pipewire.preferredDefaultAudioSink = root.mouths.find(node => node.name === id); open = false; }
    }
    SettingMore {
        visible: root.ears.length > 0
        title: qsTr("Listens with")
        value: root.named(root.ear)
        options: root.choices(root.ears)
        chosen: root.ear ? root.ear.name : ""
        onUse: id => { Pipewire.preferredDefaultAudioSource = root.ears.find(node => node.name === id); open = false; }
    }
    SettingRow {
        visible: root.ear !== null && root.ear.audio !== null
        title: qsTr("Microphone")
        about: qsTr("Say something. The line moves when it hears you.")
        SettingSlider {
            width: root.room * 0.5
            label: qsTr("Microphone")
            level: root.ear && root.ear.audio ? root.ear.audio.volume : 0
            live: Math.pow(Math.max(0, peak.peak), 0.5)
            onMoved: level => root.ear.audio.volume = level
            PwNodePeakMonitor { id: peak; node: root.ear; enabled: root.visible && root.ear !== null }
        }
    }
    SettingSwitch {
        title: qsTr("Small sounds")
        about: qsTr("When something goes wrong, or needs you")
        on: Settings.values.chimes === true
        onUse: Settings.set("chimes", !on)
    }
}
