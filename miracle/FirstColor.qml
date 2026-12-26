// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FirstColor: the color of everything that stands out
// =============================================================================
import QtQuick

FirstPage {
    id: root

    title: qsTr("Choose your color")
    about: qsTr("It shows up everywhere, even in the star when your computer starts.")
    width: 660
    height: dots.height + 48

    Keys.onLeftPressed: dots.step(-1)
    Keys.onRightPressed: dots.step(1)

    ColorDots { id: dots; x: (parent.width - width) / 2; y: 24 }
}
