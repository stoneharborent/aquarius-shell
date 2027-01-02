// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Landing: a place where files that are pulled along can be let go
// =============================================================================
// It only says where it is and which `folder` they would go into, "" for none. Load
// looks for the one under the mouse. `wide` is the folder that is shown: it takes
// what is let go beside all the others.
// =============================================================================
import QtQuick

Item {
    id: root

    required property var view
    property string folder: ""
    property bool wide: false

    // Files were held over it for a while: now it has to open.
    signal held()

    // Files hang over it, and can go in.
    readonly property bool over: root.view.load.over === root

    anchors.fill: parent

    // Whether this point of the window is on it, and on a part that can be seen.
    function holds(x: real, y: real): bool {
        if (root.folder === "" || !root.visible)
            return false;
        for (let one = root; one; one = one.parent)
            if ((one === root || one.clip) && !one.contains(one.mapFromItem(null, x, y)))
                return false;
        return true;
    }
    Component.onCompleted: root.view.load.landings.push(root)
    Component.onDestruction: {
        const all = root.view?.load?.landings, at = all ? all.indexOf(root) : -1;
        if (at >= 0)
            all.splice(at, 1);
    }
}
