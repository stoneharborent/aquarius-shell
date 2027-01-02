// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FirstReady: the end of the first start, and three things worth knowing
// =============================================================================
import QtQuick

FirstPage {
    id: root

    title: First.firstName !== "" ? qsTr("You're ready, %1").arg(First.firstName) : qsTr("You're ready")
    about: qsTr("Three things in the bar on top are worth knowing.")
    go: qsTr("Begin")
    width: 760
    height: 150

    Component.onCompleted: root.forceActiveFocus()

    Row {
        x: 12
        Repeater {
            model: [
                { glyph: "projects", name: qsTr("Your project's name"), about: qsTr("Click it to see all your projects, or to make a new one") },
                { glyph: "plus", name: qsTr("The plus"), about: qsTr("Every other app. Drag one into the bar to keep it there") },
                { glyph: "search", name: qsTr("The looking glass"), about: qsTr("Finds apps, files and the web. Just type") }
            ]
            Item {
                id: thing
                required property var modelData
                width: 245
                height: root.height

                Rectangle {
                    x: 14
                    y: 22
                    width: 40
                    height: 40
                    radius: 12
                    color: Look.field
                    Glyph { anchors.centerIn: parent; size: 21; name: thing.modelData.glyph; color: Look.accent }
                }
                Text {
                    x: 66
                    y: 22
                    width: 172
                    height: 40
                    verticalAlignment: Text.AlignVCenter
                    text: thing.modelData.name
                    color: Look.ink
                    font { family: Look.words; pixelSize: 15; weight: Font.DemiBold }
                }
                Text {
                    x: 14
                    y: 74
                    width: 218
                    wrapMode: Text.Wrap
                    text: thing.modelData.about
                    color: Look.quiet
                    lineHeight: 20
                    lineHeightMode: Text.FixedHeight
                    font { family: Look.words; pixelSize: Look.text }
                }
            }
        }
    }
}
