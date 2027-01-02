// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SettingsView: the list on the left, and the page that is chosen
// =============================================================================
// Typing goes to "Find a setting" from anywhere in the window. The arrow keys walk
// through the list, and Escape empties the search.
// =============================================================================
import QtQuick

FocusScope {
    id: root

    // It fills the screen, so it has no corners to round and none to pull on.
    property bool filling: false

    signal moved()
    signal sized(int edges)
    signal hidden()
    signal filled()
    signal closed()

    readonly property var found: Settings.find(field.text)
    readonly property var pages: root.found.filter(one => one !== null)
    // Something else asked for a page that the search would hide.
    Connections {
        target: Settings
        function onPageChanged(): void {
            if (!root.pages.some(one => one.id === Settings.page))
                field.clear();
        }
    }
    function step(by: int): void {
        if (root.pages.length === 0)
            return;
        const at = root.pages.findIndex(one => one.id === Settings.page);
        Settings.page = root.pages[at < 0 ? 0 : Math.max(0, Math.min(root.pages.length - 1, at + by))].id;
    }

    Rectangle {
        anchors.fill: parent
        radius: root.filling ? 0 : 14
        color: Look.ground
        border { width: root.filling ? 0 : 1; color: Look.sheetEdge }
    }

    // --- the bar of the window -----------------------------------------------------
    Item {
        width: parent.width
        height: 52

        MouseArea {
            anchors.fill: parent
            property point from
            onPressed: event => from = Qt.point(event.x, event.y)
            onPositionChanged: event => { if (Math.abs(event.x - from.x) + Math.abs(event.y - from.y) > 6) root.moved(); }
            onDoubleClicked: root.filled()
        }

        Row {
            x: 10
            anchors.verticalCenter: parent.verticalCenter
            Repeater {
                model: [["cross", qsTr("Close"), () => root.closed()], ["minus", qsTr("Put away"), () => root.hidden()], ["square", qsTr("Fill the screen"), () => root.filled()]]
                Rectangle {
                    id: button
                    required property var modelData
                    width: 25
                    height: 28
                    radius: 8
                    color: over.hovered ? Look.lit : "transparent"
                    Accessible.role: Accessible.Button
                    Accessible.name: button.modelData[1]
                    Accessible.onPressAction: button.modelData[2]()
                    Glyph { anchors.centerIn: parent; size: 16; name: button.modelData[0]; color: over.hovered ? Look.ink : Look.quiet }
                    HoverHandler { id: over }
                    Tap { onTapped: button.modelData[2]() }
                }
            }
        }
        Text {
            x: 97
            anchors.verticalCenter: parent.verticalCenter
            text: qsTr("Settings")
            color: Look.ink
            font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
        }
    }

    // --- the list --------------------------------------------------------------------
    AskField {
        id: field
        x: 16
        y: 64
        width: 226
        focus: true
        glyph: "search"
        hint: qsTr("Find a setting")
        onTextChanged: if (field.text !== "" && root.pages.length > 0) Settings.page = root.pages[0].id
        Keys.onDownPressed: root.step(1)
        Keys.onUpPressed: root.step(-1)
        Keys.onEscapePressed: field.clear()
    }
    Flickable {
        id: flick
        y: 114
        width: 258
        height: parent.height - 122
        contentHeight: list.height + 16
        boundsBehavior: Flickable.StopAtBounds
        interactive: contentHeight > height
        clip: true

        Column {
            id: list
            x: 16
            y: 8
            width: 226
            spacing: 2

            Repeater {
                model: root.found

                Item {
                    id: one

                    required property var modelData
                    readonly property bool line: one.modelData === null
                    readonly property bool on: !one.line && Settings.page === one.modelData.id

                    width: 226
                    height: one.line ? 13 : 40

                    Accessible.role: one.line ? Accessible.Separator : Accessible.PageTab
                    Accessible.name: words.text
                    Accessible.selected: one.on
                    Accessible.onPressAction: Settings.page = one.modelData.id

                    Rectangle { visible: one.line; x: 12; y: 6; width: 202; height: 1; color: Look.line }
                    Rectangle {
                        visible: !one.line
                        anchors.fill: parent
                        radius: 12
                        color: one.on ? Look.chosen : hover.hovered ? Look.lit : "transparent"
                        Glyph { x: 12; anchors.verticalCenter: parent.verticalCenter; size: 19; name: one.line ? "" : one.modelData.glyph; color: words.color }
                        Text {
                            id: words
                            x: 43
                            width: parent.width - 51
                            anchors.verticalCenter: parent.verticalCenter
                            elide: Text.ElideRight
                            text: one.line ? "" : Settings.names[one.modelData.id]
                            color: one.on ? Look.chosenInk : Look.ink
                            font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                        }
                    }
                    HoverHandler { id: hover; enabled: !one.line }
                    Tap { enabled: !one.line; onTapped: Settings.page = one.modelData.id }
                }
            }
        }
    }
    Text {
        visible: root.found.length === 0
        x: 28
        y: 126
        width: 202
        wrapMode: Text.Wrap
        text: qsTr("Nothing is called that. Try another word.")
        color: Look.quiet
        font { family: Look.words; pixelSize: Look.text }
    }
    Rectangle { x: 258; y: 52; width: 1; height: parent.height - 52; color: Look.line }

    // --- the page ----------------------------------------------------------------------
    Loader {
        id: page
        anchors { fill: parent; leftMargin: 259; topMargin: 52; bottomMargin: 1 }
        source: ({
            color: "SetColor.qml", screen: "SetScreen.qml", sound: "SetSound.qml", networks: "SetNetworks.qml", bluetooth: "SetBluetooth.qml",
            notices: "SetNotices.qml", projects: "SetProjects.qml", keys: "SetKeys.qml", easier: "SetEasier.qml",
            you: "SetYou.qml", drive: "SetDrive.qml", battery: "SetBattery.qml", computer: "SetComputer.qml"
        })[Settings.page]
        onLoaded: arrive.restart()
        NumberAnimation { id: arrive; target: page; property: "opacity"; from: 0; to: 1; duration: Look.fade * 1.5 }
    }

    // --- pulling on its edges ------------------------------------------------------------
    Repeater {
        model: root.filling ? [] : [Qt.LeftEdge, Qt.RightEdge, Qt.TopEdge, Qt.BottomEdge, Qt.LeftEdge | Qt.TopEdge, Qt.RightEdge | Qt.TopEdge, Qt.LeftEdge | Qt.BottomEdge, Qt.RightEdge | Qt.BottomEdge]
        MouseArea {
            required property int modelData
            readonly property bool beside: modelData & (Qt.LeftEdge | Qt.RightEdge)
            readonly property bool above: modelData & (Qt.TopEdge | Qt.BottomEdge)
            readonly property int thick: beside && above ? 12 : 5
            x: modelData & Qt.RightEdge ? root.width - width : 0
            y: modelData & Qt.BottomEdge ? root.height - height : 0
            width: beside ? thick : root.width
            height: above ? thick : root.height
            cursorShape: !above ? Qt.SizeHorCursor : !beside ? Qt.SizeVerCursor
                : modelData === (Qt.LeftEdge | Qt.TopEdge) || modelData === (Qt.RightEdge | Qt.BottomEdge) ? Qt.SizeFDiagCursor : Qt.SizeBDiagCursor
            onPressed: root.sized(modelData)
        }
    }
}
