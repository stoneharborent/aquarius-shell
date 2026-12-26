// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// ProjectCard: one project on the wall, as a small picture of its desktop
// =============================================================================
// The picture is how you left it. A project that has not been open since the
// computer started shows its wallpaper and its apps instead.
//
// Click to go there. The three dots open a menu, and so does a right click.
// =============================================================================
import QtQuick

Item {
    id: root

    required property var project
    property bool chosen: false
    property bool renaming: false
    property bool dots: root.chosen || hover.hovered
    readonly property var picture: Projects.pictures[root.project.key] || null

    signal use()
    signal menu()
    signal renamed(string name)
    signal letBe()

    // What has been typed so far.
    readonly property alias typed: field.text

    onRenamingChanged: if (root.renaming) {
        field.text = root.project.name;
        field.selectAll();
        field.forceActiveFocus();
    } else {
        // Or the field keeps catching the keys while nobody sees it.
        field.focus = false;
    }

    Accessible.role: Accessible.Button
    Accessible.name: qsTr("Project: %1").arg(root.project.name)
    Accessible.description: Projects.about(root.project)
    Accessible.onPressAction: root.use()

    HoverHandler { id: hover }

    BorderImage {
        anchors.fill: frame
        anchors.margins: -110
        opacity: 0.75
        source: "art/shadow.png"
        border { left: 200; right: 200; top: 200; bottom: 200 }
    }

    Item {
        id: frame
        width: parent.width
        height: Math.round(parent.width / 1.6)

        Rounded {
            anchors.fill: parent
            radius: 14

            Loader {
                anchors.fill: parent
                active: root.picture === null
                sourceComponent: Item {
                    Wallpaper { anchors.fill: parent; wall: root.project.wall }
                    Row {
                        anchors.centerIn: parent
                        spacing: 12
                        Repeater {
                            model: ProjectApps.picturesOf(root.project.apps).slice(0, 5)
                            Image {
                                required property string modelData
                                width: 44
                                height: 44
                                source: modelData
                                sourceSize: Qt.size(88, 88)
                            }
                        }
                    }
                }
            }
            Image {
                anchors.fill: parent
                visible: root.picture !== null
                source: root.picture ? root.picture.url : ""
                fillMode: Image.PreserveAspectCrop
                mipmap: true
            }
        }

        Rectangle {
            anchors.fill: parent
            anchors.margins: root.chosen ? -3 : 0
            radius: root.chosen ? 17 : 14
            color: "transparent"
            border.width: root.chosen ? 3 : 1
            border.color: root.chosen ? Look.chosen : Look.cardEdge
        }

        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            onClicked: event => event.button === Qt.RightButton ? root.menu() : root.use()
        }

        Rectangle {
            id: more
            visible: root.dots
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: 12
            width: 40
            height: 32
            radius: 11
            color: Look.chosen
            Accessible.role: Accessible.Button
            Accessible.name: qsTr("What you can do with %1").arg(root.project.name)
            Accessible.onPressAction: root.menu()
            Glyph { anchors.centerIn: parent; name: "dots"; size: 22; line: 3; color: Look.chosenInk }
            Tap { onTapped: root.menu() }
        }
    }

    Text {
        visible: !root.renaming
        x: 4
        y: frame.height + 12
        width: parent.width - 8
        elide: Text.ElideRight
        text: root.project.name
        color: Look.wallInk
        font { family: Look.words; pixelSize: 17; weight: Font.DemiBold }
    }
    Text {
        x: 4
        y: frame.height + 38
        width: parent.width - 8
        elide: Text.ElideRight
        text: Projects.about(root.project)
        color: Look.wallQuiet
        font { family: Look.words; pixelSize: Look.text }
    }

    Rectangle {
        visible: root.renaming
        x: -8
        y: frame.height + 7
        width: Math.max(190, Math.min(parent.width, field.contentWidth + 40))
        height: 30
        radius: 9
        color: Look.sheet
        border.width: 2
        border.color: Look.chosen

        TextInput {
            id: field
            anchors.fill: parent
            anchors.leftMargin: 11
            anchors.rightMargin: 11
            verticalAlignment: TextInput.AlignVCenter
            clip: true
            maximumLength: 60
            color: Look.ink
            selectionColor: Look.chosen
            selectedTextColor: Look.chosenInk
            font { family: Look.words; pixelSize: 17; weight: Font.DemiBold }
            Accessible.role: Accessible.EditableText
            Accessible.name: qsTr("The project's new name")
            Keys.onReturnPressed: root.renamed(field.text)
            Keys.onEnterPressed: root.renamed(field.text)
            Keys.onEscapePressed: root.letBe()
        }
    }
}
