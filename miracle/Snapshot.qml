// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Snapshot: takes a picture of the screen for the wall of projects
// =============================================================================
// The picture stays in memory and is never written to the disk: it may show a
// letter or a password manager. If the engine doesn't answer in time, things go
// on without one, and the card shows the project's wallpaper instead.
// =============================================================================
import QtQuick

import Quickshell.Wayland

Item {
    id: root

    required property var source
    property var then: null

    function take(then: var): void {
        if (root.then !== null)
            return;
        root.then = then;
        view.captureSource = root.source;
        tooLate.restart();
    }
    function finish(picture: var): void {
        if (root.then === null)
            return;
        const then = root.then;
        root.then = null;
        tooLate.stop();
        if (picture)
            Projects.keepPicture(Projects.whose(root.source).key, picture);
        view.captureSource = null;
        then();
    }

    width: root.source ? root.source.width : 0
    height: root.source ? root.source.height : 0

    ScreencopyView {
        id: view
        anchors.fill: parent
        live: false
        paintCursor: false
        onHasContentChanged: if (view.hasContent && root.then !== null)
            view.grabToImage(result => root.finish(result))
    }

    Timer { id: tooLate; interval: 400; onTriggered: root.finish(null) }
}
