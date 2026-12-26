// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// FirstSteps: the star, the question, its answers and the scale below
// =============================================================================
// The star, the question and the scale stay where they are. Only what is
// between them changes, so your eyes have nothing to look for.
// =============================================================================
import QtQuick

FocusScope {
    id: root

    readonly property real unit: root.width / 1440
    // The scale, as high as the answers allow. The numbers fit the smallest
    // screen a Mac has, 753 points high, and grow calmer on a larger one.
    readonly property real line: root.height - 96 - Math.max(0, root.height - 753) * 0.5
    readonly property real starY: root.height * 0.045
    readonly property int star: Math.min(104, Math.round(root.height * 0.095))
    readonly property real room: root.line - 142 - panel.y

    focus: true

    Row {
        anchors { right: parent.right; rightMargin: Look.barPadding; top: parent.top; topMargin: 15 }
        spacing: Look.glyphGap
        StatusWifi { anchors.verticalCenter: parent.verticalCenter }
        StatusBattery { id: battery; anchors.verticalCenter: parent.verticalCenter }
        Text {
            anchors.verticalCenter: parent.verticalCenter
            visible: battery.present
            text: Math.round(battery.level * 100)
            color: Look.ink
            font { family: Look.numbers; pixelSize: Look.text; weight: Font.Medium }
        }
    }

    Mark {
        id: mark
        size: root.star
        y: root.starY
        anchors.horizontalCenter: parent.horizontalCenter
    }
    Text {
        id: question
        y: mark.y + root.star + 14
        width: parent.width
        horizontalAlignment: Text.AlignHCenter
        textFormat: Text.PlainText
        text: page.item ? page.item.title : ""
        color: Look.wallInk
        font { family: Look.words; pixelSize: 34; weight: Font.DemiBold }
        Accessible.role: Accessible.Heading
        Accessible.name: text
    }
    Text {
        id: about
        y: question.y + 47
        width: parent.width
        horizontalAlignment: Text.AlignHCenter
        textFormat: Text.PlainText
        text: page.item ? page.item.about : ""
        color: Look.wallInk
        font { family: Look.words; pixelSize: 17 }
    }

    Item {
        id: panel
        y: about.y + 44
        width: parent.width
        height: page.item ? page.item.height : 0

        BorderImage {
            visible: glass.visible
            anchors.fill: glass
            anchors.margins: -110
            opacity: 0.8
            source: "art/shadow.png"
            border { left: 200; right: 200; top: 200; bottom: 200 }
        }
        Rectangle {
            id: glass
            anchors.horizontalCenter: parent.horizontalCenter
            visible: page.item !== null && page.item.height > 0
            width: page.item ? page.item.width : 0
            height: parent.height
            radius: 26
            color: Look.sheet
            border { width: 1; color: Look.sheetEdge }
            Behavior on width { NumberAnimation { duration: Look.glide; easing { type: Easing.BezierSpline; bezierCurve: Look.glideCurve } } }
        }
        Loader {
            id: page
            anchors.horizontalCenter: parent.horizontalCenter
            focus: true
            sourceComponent: [language, wifi, you, color, project, ready][First.step]
            onLoaded: {
                item.forceActiveFocus();
                come.restart();
            }
            NumberAnimation { id: come; target: page; property: "opacity"; from: 0; to: 1; duration: Look.glide; easing.type: Easing.OutCubic }
        }
    }

    Row {
        anchors.horizontalCenter: parent.horizontalCenter
        y: panel.y + panel.height + (glass.visible ? 24 : 0)
        spacing: 12
        PushButton {
            visible: First.step > 0
            width: 120
            height: 50
            label: qsTr("Back")
            ready: First.busy === "" && !(First.made && First.at === "color")
            onUse: First.back()
        }
        PushButton {
            width: 168
            height: 50
            main: true
            label: First.busy !== "" ? qsTr("One moment") : page.item ? page.item.go : ""
            ready: page.item !== null && page.item.ready && First.busy === ""
            onUse: page.item.use()
        }
    }

    HorizonScale {
        x: root.width / 2
        y: root.line + radius
        unit: root.unit
        names: First.names
        at: First.step
    }

    // --- the questions, in the order of first-plan.js ---------------------------------
    Component { id: language; FirstLanguage { tallest: root.room; onNext: First.next() } }
    Component { id: wifi; FirstWifi { tallest: root.room; onNext: First.next() } }
    Component { id: you; FirstYou { onNext: First.next() } }
    Component { id: color; FirstColor { onNext: First.next() } }
    Component { id: project; FirstProject { onNext: First.next() } }
    Component { id: ready; FirstReady { onNext: First.finish() } }
}
