// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// NewProject: "What are you making?"
// =============================================================================
// Four kinds to start from. Each brings its apps and a wallpaper, and all of it
// can be changed later. Return makes it, also without a name: then it is called
// what it is.
// =============================================================================
import QtQuick

FocusScope {
    id: root

    property int at: 0
    readonly property int card: Math.min(290, (root.width - 80 - 66) / 4)

    signal done()

    function make(): void {
        Projects.make(Projects.kinds[root.at], field.text);
        root.done();
    }

    Text {
        y: 56
        width: parent.width
        horizontalAlignment: Text.AlignHCenter
        text: qsTr("What are you making?")
        color: Look.wallInk
        font { family: Look.words; pixelSize: 30; weight: Font.DemiBold }
    }

    Row {
        id: cards
        anchors.horizontalCenter: parent.horizontalCenter
        y: 136
        spacing: 22

        Repeater {
            model: Projects.kinds

            Item {
                id: kind

                required property var modelData
                required property int index
                readonly property bool chosen: kind.index === root.at

                width: root.card
                height: 352

                Accessible.role: Accessible.RadioButton
                Accessible.name: kind.modelData.name
                Accessible.description: kind.modelData.about
                Accessible.checked: kind.chosen
                Accessible.onPressAction: root.at = kind.index

                BorderImage {
                    anchors.fill: parent
                    anchors.margins: -110
                    opacity: 0.8
                    source: "art/shadow.png"
                    border { left: 200; right: 200; top: 200; bottom: 200 }
                }
                Rounded {
                    anchors.fill: parent
                    radius: 24
                    Rectangle { anchors.fill: parent; color: Look.sheet }
                    Image {
                        width: parent.width
                        height: 190
                        source: "art/wallpaper/" + kind.modelData.picture + ".jpg"
                        fillMode: Image.PreserveAspectCrop
                        sourceSize.height: 760
                    }
                }
                Rectangle {
                    anchors.fill: parent
                    anchors.margins: kind.chosen ? -3 : 0
                    radius: kind.chosen ? 27 : 24
                    color: "transparent"
                    border.width: kind.chosen ? 3 : 1
                    border.color: kind.chosen ? Look.chosen : Look.cardEdge
                }
                Text {
                    x: 22
                    y: 208
                    text: kind.modelData.name
                    color: Look.ink
                    font { family: Look.words; pixelSize: 22; weight: Font.DemiBold }
                }
                Text {
                    x: 22
                    y: 240
                    width: parent.width - 34
                    elide: Text.ElideRight
                    text: kind.modelData.about
                    color: Look.quiet
                    font { family: Look.words; pixelSize: Look.text }
                }
                Row {
                    id: comes
                    x: 22
                    y: 284
                    spacing: 10
                    Repeater {
                        model: ProjectApps.picturesOf(Projects.appsFor(kind.modelData))
                        Image {
                            required property string modelData
                            width: 36
                            height: 36
                            source: modelData
                            sourceSize: Qt.size(72, 72)
                        }
                    }
                }
                Rectangle {
                    visible: kind.modelData.apps.length === 0
                    x: 22
                    y: 284
                    width: 36
                    height: 36
                    radius: 10
                    color: Look.field
                    border.width: 1
                    border.color: Look.sheetEdge
                    Glyph { anchors.centerIn: parent; name: "plus" }
                }
                TapHandler {
                    gesturePolicy: TapHandler.ReleaseWithinBounds
                    onTapped: {
                        root.at = kind.index;
                        field.forceActiveFocus();
                    }
                }
            }
        }
    }

    Row {
        anchors.horizontalCenter: parent.horizontalCenter
        y: cards.y + 352 + 48
        spacing: 12

        Rectangle {
            width: 440
            height: 54
            radius: 16
            color: Look.sheet
            border.width: 1
            border.color: Look.sheetEdge

            TextInput {
                id: field
                anchors.fill: parent
                anchors.leftMargin: 18
                anchors.rightMargin: 18
                verticalAlignment: TextInput.AlignVCenter
                focus: true
                clip: true
                maximumLength: 60
                color: Look.ink
                selectionColor: Look.chosen
                selectedTextColor: Look.chosenInk
                font { family: Look.words; pixelSize: 19; weight: Font.Medium }
                Accessible.role: Accessible.EditableText
                Accessible.name: hint.text
                Keys.onReturnPressed: root.make()
                Keys.onEnterPressed: root.make()
                Keys.onTabPressed: root.at = (root.at + 1) % 4
                Keys.onBacktabPressed: root.at = (root.at + 3) % 4
                Keys.onLeftPressed: event => {
                    event.accepted = field.text === "";
                    if (event.accepted)
                        root.at = Math.max(0, root.at - 1);
                }
                Keys.onRightPressed: event => {
                    event.accepted = field.text === "";
                    if (event.accepted)
                        root.at = Math.min(3, root.at + 1);
                }

                Text {
                    id: hint
                    anchors.fill: parent
                    verticalAlignment: Text.AlignVCenter
                    visible: field.text === ""
                    text: qsTr("Give it a name")
                    color: Look.quiet
                    font: field.font
                }
            }
        }
        Rectangle {
            width: 128
            height: 54
            radius: 16
            color: Look.chosen
            scale: press.pressed ? 0.97 : 1
            Accessible.role: Accessible.Button
            Accessible.name: words.text
            Accessible.onPressAction: root.make()
            Text {
                id: words
                anchors.centerIn: parent
                text: qsTr("Make it")
                color: Look.chosenInk
                font { family: Look.words; pixelSize: 16; weight: Font.DemiBold }
            }
            TapHandler { id: press; gesturePolicy: TapHandler.ReleaseWithinBounds; onTapped: root.make() }
        }
    }
}
