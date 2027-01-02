// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// StatusSound: whether you would hear something
// =============================================================================
import QtQuick

import Quickshell.Services.Pipewire

Glyph {
    id: root

    readonly property var audio: Pipewire.defaultAudioSink ? Pipewire.defaultAudioSink.audio : null
    readonly property bool silent: root.audio === null || root.audio.muted || root.audio.volume === 0

    name: root.silent ? "sound-off" : "sound"
    color: root.silent ? Look.quiet : Look.ink

    Accessible.role: Accessible.StaticText
    Accessible.name: root.silent ? qsTr("Sound is off") : qsTr("Sound is on")

    // Without this Quickshell never fills in the volume.
    PwObjectTracker { objects: [Pipewire.defaultAudioSink] }
}
