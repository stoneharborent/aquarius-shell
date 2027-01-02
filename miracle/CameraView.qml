// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// CameraView: what the camera sees, from the small pictures of camera.js
// =============================================================================
// The next picture is loaded behind the one that shows, so nothing flickers.
// =============================================================================
import QtQuick

Item {
    id: root

    property bool frontIsA: true
    readonly property bool sees: Shots.frame !== "" && (a.status === Image.Ready || b.status === Image.Ready)

    component Picture: Image {
        anchors.fill: parent
        fillMode: Image.PreserveAspectCrop
        cache: false
        asynchronous: true
    }
    Picture { id: a; visible: root.frontIsA; onStatusChanged: if (status === Image.Ready) root.frontIsA = true }
    Picture { id: b; visible: !root.frontIsA; onStatusChanged: if (status === Image.Ready) root.frontIsA = false }

    Connections {
        target: Shots
        function onFrameChanged(): void {
            if (Shots.frame === "") {
                a.source = b.source = "";
                return;
            }
            const behind = root.frontIsA ? b : a;
            // One that takes long is waited for, and the ones in between are skipped.
            if (behind.status !== Image.Loading)
                behind.source = "file://" + Shots.frame;
        }
    }
}
