// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FirstProject: what you begin with
// =============================================================================
// The same four kinds as on the wall of projects, only smaller.
// =============================================================================
import QtQuick

FirstPage {
    id: root

    title: qsTr("What are you making first?")
    about: qsTr("It brings the right apps along. You can change all of it later.")
    width: 700
    height: 252

    Row {
        id: cards
        x: 22
        y: 22
        spacing: 12

        Repeater {
            model: Projects.kinds

            Item {
                id: kind
                required property var modelData
                required property int index
                readonly property bool chosen: kind.index === First.kind

                width: 155
                height: 148
                Accessible.role: Accessible.RadioButton
                Accessible.name: kind.modelData.name
                Accessible.description: kind.modelData.about
                Accessible.checked: kind.chosen
                Accessible.onPressAction: First.kind = kind.index

                Rounded {
                    width: parent.width
                    height: 92
                    radius: 14
                    Image {
                        anchors.fill: parent
                        source: "art/wallpaper/" + kind.modelData.picture + ".jpg"
                        fillMode: Image.PreserveAspectCrop
                        sourceSize.height: 380
                    }
                }
                Rectangle {
                    width: parent.width + (kind.chosen ? 6 : 0)
                    height: 92 + (kind.chosen ? 6 : 0)
                    x: kind.chosen ? -3 : 0
                    y: kind.chosen ? -3 : 0
                    radius: kind.chosen ? 17 : 14
                    color: "transparent"
                    border { width: kind.chosen ? 3 : 1; color: kind.chosen ? Look.chosen : Look.cardEdge }
                }
                Text {
                    x: 2
                    y: 102
                    text: kind.modelData.name
                    color: Look.ink
                    font { family: Look.words; pixelSize: 16; weight: Font.DemiBold }
                }
                Text {
                    x: 2
                    y: 124
                    width: parent.width
                    elide: Text.ElideRight
                    text: kind.modelData.about
                    color: Look.quiet
                    font { family: Look.words; pixelSize: 12 }
                }
                Tap {
                    onTapped: {
                        First.kind = kind.index;
                        field.forceActiveFocus();
                    }
                }
            }
        }
    }
    AskField {
        id: field
        x: 22
        y: 188
        width: parent.width - 44
        hint: qsTr("Give it a name, or leave it empty")
        text: First.project
        focus: true
        onTextChanged: First.project = field.text
        onAccepted: root.use()
        Keys.onTabPressed: First.kind = (First.kind + 1) % 4
        Keys.onBacktabPressed: First.kind = (First.kind + 3) % 4
    }
}
