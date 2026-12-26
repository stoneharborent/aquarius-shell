// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// AppPicture: an app's icon, or its first letter if it has none
// =============================================================================
import QtQuick

Item {
    id: root

    property string source: ""
    property string name: ""
    property color ink: Look.ink
    // All of it, or cut to fill the square.
    property bool whole: true

    Image {
        id: picture
        anchors.fill: parent
        source: root.source
        sourceSize: root.whole ? Qt.size(root.width * 2, root.height * 2) : undefined
        mipmap: true
        fillMode: root.whole ? Image.PreserveAspectFit : Image.PreserveAspectCrop
        asynchronous: true
    }
    Rectangle {
        anchors.fill: parent
        visible: root.source === "" || picture.status === Image.Error
        radius: width * 0.27
        color: Qt.alpha(root.ink, 0.12)
        Text {
            anchors.centerIn: parent
            text: root.name.trim().charAt(0).toUpperCase() || "?"
            color: root.ink
            font { family: Look.words; pixelSize: root.width * 0.5; weight: Font.DemiBold }
        }
    }
}
