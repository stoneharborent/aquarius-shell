// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SetScreen: the page "Screen"
// =============================================================================
import QtQuick

SettingPage {
    id: root

    readonly property var screen: Settings.screen

    title: qsTr("This is your screen")
    about: qsTr("It changes while you choose.")
    note: Levels.night ? qsTr("On the right you see the evening color, which is easier on your eyes.") : ""
    picture: Item {
        MiniDesk { anchors.fill: parent; size: ({ smaller: 0.8, bigger: 1.3 })[root.screen.size] || 1 }
        Rectangle {
            visible: Levels.night
            x: parent.width / 2
            width: parent.width / 2
            height: parent.height
            color: Qt.alpha(Look.warning, 0.26)
            Rectangle { width: 1; height: parent.height; color: Look.knob; opacity: 0.7 }
        }
    }
    Component.onCompleted: Levels.read()

    SettingWords { text: qsTr("Size of everything"); first: true }
    Row {
        id: sizes
        spacing: 14
        Repeater {
            model: [["smaller", qsTr("Smaller"), 15], ["normal", qsTr("Normal"), 19], ["bigger", qsTr("Bigger"), 25]]
            Item {
                id: one
                required property var modelData
                readonly property bool there: root.screen.sizes.includes(one.modelData[0])
                readonly property bool on: root.screen.size === one.modelData[0]
                function use(): void { if (one.there && !one.on) Settings.tell({ size: one.modelData[0] }); }
                width: (root.room - 28) / 3
                height: 138
                opacity: one.there ? 1 : 0.4
                Accessible.role: Accessible.RadioButton
                Accessible.name: one.modelData[1]
                Accessible.checked: one.on
                Accessible.onPressAction: one.use()
                Rectangle {
                    width: parent.width
                    height: 104
                    radius: 14
                    color: hover.hovered && one.there && !one.on ? Look.lit : Look.field
                    Text {
                        x: 16
                        width: parent.width - 32
                        height: parent.height
                        verticalAlignment: Text.AlignVCenter
                        wrapMode: Text.Wrap
                        text: qsTr("A small light comes on.")
                        color: Look.ink
                        lineHeight: 1.1
                        font { family: Look.words; pixelSize: one.modelData[2]; weight: Font.Medium }
                    }
                    Rectangle { visible: one.on; anchors { fill: parent; margins: -3 } radius: 17; color: "transparent"; border { width: 3; color: Look.accent } }
                }
                Text {
                    y: 112
                    width: parent.width
                    horizontalAlignment: Text.AlignHCenter
                    text: one.modelData[1]
                    color: one.on ? Look.ink : Look.quiet
                    font { family: Look.words; pixelSize: Look.text; weight: Font.DemiBold }
                }
                HoverHandler { id: hover }
                Tap { enabled: one.there; onTapped: one.use() }
            }
        }
    }
    Text {
        visible: root.screen.sizes.length > 0 && root.screen.sizes.length < 3 || Settings.wrong === "size"
        width: parent.width
        bottomPadding: 6
        wrapMode: Text.Wrap
        text: Settings.wrong === "size" ? qsTr("The screen didn't take that size.") : qsTr("This screen can only be sharp in some sizes. Bigger letters are in Easier to use.")
        color: Settings.wrong === "size" ? Look.warning : Look.quiet
        font { family: Look.words; pixelSize: Look.small }
    }
    SettingRow {
        visible: Levels.hasLight
        first: true
        title: qsTr("Brightness")
        SettingSlider { width: root.room * 0.67; label: qsTr("Brightness"); level: Levels.light; onMoved: level => Levels.setLight(level) }
    }
    SettingSwitch {
        first: !Levels.hasLight
        title: qsTr("Warmer in the evening")
        about: qsTr("From sunset to sunrise")
        on: Levels.night
        onUse: Levels.setNight(!Levels.night)
    }
    SettingRow {
        title: qsTr("Turn off after")
        SettingParts {
            width: root.room * 0.67
            options: [["300", qsTr("5 min")], ["900", qsTr("15 min")], ["0", qsTr("Never")]]
            chosen: "off" in Settings.values ? String(Settings.values.off) : ""
            onUse: key => Settings.set("off", Number(key))
        }
    }
    SettingMore {
        title: qsTr("Finer choices")
        value: root.screen.rate > 0 ? qsTr("%1 pictures a second").arg(root.screen.rate) : ""
        SettingSwitch {
            first: true
            title: qsTr("Ask for the password after that")
            about: qsTr("When the screen has turned itself off")
            on: Settings.values.lock === true
            onUse: Settings.set("lock", !on)
        }
        SettingRow {
            visible: root.screen.rates.length > 1
            below: root.screen.rates.length > 4
            title: qsTr("Pictures a second")
            SettingParts {
                width: root.screen.rates.length > 4 ? root.room : Math.min(root.room * 0.67, root.screen.rates.length * 100)
                options: root.screen.rates.map(rate => [String(rate), String(rate)])
                chosen: String(root.screen.rate)
                onUse: key => Settings.tell({ rate: Number(key) })
            }
        }
        SettingRow {
            title: root.screen.name || qsTr("This screen")
            Text { text: root.screen.dots.join(" × "); color: Look.quiet; font { family: Look.numbers; pixelSize: 15 } }
        }
    }
}
