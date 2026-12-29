// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// DriveRoom: what of Miracle Drive stays on this computer, and what fits
// =============================================================================
// The bar is the whole disk, as it will be once everything has come and gone. So it
// fills up while somebody tries what fits, and only later does anything really move.
// What hasn't come yet is pale, but not before the first choice is made: until then
// nothing is on its way. Everything else is said in drive-plan.js.
//
// `slim`: for the first start, which has less room (`tallest`), and says `about` and "Done"
// itself. The folders are side by side there, and scroll under the bar if they have to.
// =============================================================================
import QtQuick

import Quickshell

import "../apps/files/plan.js" as Names
import "drive-plan.js" as Plan
import "settings-plan.js" as Sizes

Column {
    id: root

    property bool slim: false
    property real tallest: 0
    readonly property string about: root.isOffline ? qsTr("Your Drive can't be reached now. What you change here happens once it is back.")
        : root.now.state === "listing" ? qsTr("Still looking at what is in your Drive.")
        : Drive.items.length === 0 ? qsTr("Nothing yet. What you put into Miracle Drive in Files comes to all of your devices.")
        : root.now.noRoom > 0 ? qsTr("The disk is full. Let something go, and the rest comes.")
        : qsTr("The rest waits in your Drive, and comes when you open it.")

    readonly property var now: Drive.now
    readonly property var bar: Drive.bar
    readonly property var parts: {
        const out = {};
        for (const one of root.bar ? root.bar.parts : [])
            out[one.id] = one;
        return out;
    }
    readonly property var shares: root.bar ? Plan.shares(root.bar.parts, root.bar.total, strip.width, 2, 3) : ({})
    function shareOf(id: string): var { return root.shares[id] || { x: 0, width: 0 }; }
    readonly property bool isOffline: root.now.state === "offline"
    readonly property bool isFirst: root.now.mustChoose === true
    function big(bytes: real): string { return Sizes.big(bytes, "disk"); }

    // --- the bar ---------------------------------------------------------------------------
    Item {
        visible: root.bar !== null
        width: parent.width
        height: root.slim ? 34 : 38
        Text {
            id: title
            y: 2
            width: parent.width - free.width - 20
            elide: Text.ElideRight
            textFormat: Text.PlainText
            text: Drive.place.disk !== "" ? qsTr("Room on “%1”").arg(Drive.place.disk) : qsTr("Room on this computer")
            color: Look.ink
            font { family: Look.words; pixelSize: 18; weight: Font.DemiBold }
        }
        Text {
            id: free
            readonly property string size: !root.bar ? "" : root.bar.free > 0 ? root.big(root.bar.free) : qsTr("0 GB")
            anchors { right: parent.right; baseline: title.baseline }
            text: root.bar ? qsTr("%1 free of %2").arg(free.size).arg(Plan.ofSame(free.size, root.big(root.bar.total))) : ""
            color: Look.ink
            font { family: Look.numbers; pixelSize: 15 }
        }
    }
    Rounded {
        id: strip
        visible: root.bar !== null
        width: parent.width
        height: root.slim ? 40 : 72
        radius: root.slim ? 12 : 16
        // It is there at once when the page opens. Only what is switched glides.
        property bool glides: false
        Timer { running: root.bar !== null; interval: 100; onTriggered: strip.glides = true }

        Rectangle { anchors.fill: parent; color: Look.pill }
        Repeater {
            model: ScriptModel { values: Object.keys(root.parts) }
            Item {
                id: piece
                required property string modelData
                readonly property var part: root.parts[piece.modelData] || { tone: 0, here: 1 }
                readonly property var share: root.shareOf(piece.modelData)
                readonly property color tone: piece.modelData === "rest" ? Look.filled : piece.modelData === "own" ? Look.filledToo : Look.tone(piece.part.tone)
                // As parts of the whole, so that they don't lag behind while the window is pulled.
                property real from: piece.share.x / strip.width
                property real to: (piece.share.x + piece.share.width) / strip.width
                property real here: root.isFirst ? 1 : piece.part.here
                Behavior on from { enabled: strip.glides; NumberAnimation { duration: 2 * Look.fade; easing.type: Easing.OutCubic } }
                Behavior on to { enabled: strip.glides; NumberAnimation { duration: 2 * Look.fade; easing.type: Easing.OutCubic } }
                Behavior on here { enabled: strip.glides; NumberAnimation { duration: 2 * Look.fade } }

                x: Math.round(piece.from * strip.width)
                width: Math.round(piece.to * strip.width) - x
                height: parent.height
                Rectangle { anchors.fill: parent; color: Qt.alpha(piece.tone, 0.35) }
                Rectangle {
                    width: parent.width * piece.here
                    height: parent.height
                    color: piece.tone
                    Behavior on color { enabled: strip.glides; ColorAnimation { duration: 2 * Look.fade } }
                }
            }
        }
    }
    Item {
        id: under
        readonly property var shown: [rest, own, mine, coming].filter(one => one.text !== "")
        readonly property var places: Plan.places(under.shown.map(one => ({ at: one.from, width: one.implicitWidth, spare: one === own ? 2 : one === rest ? 1 : 0 })), under.width, 16)
        function placeOf(one: Item): real {
            const at = under.shown.indexOf(one);
            return at < 0 ? -1 : under.places[at];
        }

        visible: root.bar !== null
        width: parent.width
        height: root.slim ? 38 : 56

        component Word: Text {
            property real from: 0
            property real place: -1
            visible: place >= 0
            x: place
            y: 12
            color: Look.quiet
            font { family: Look.words; pixelSize: Look.small }
        }
        Word {
            id: rest
            place: under.placeOf(this)
            text: Drive.place.disk !== "" ? qsTr("Other files") : root.now.own < 0 ? qsTr("Everything else") : qsTr("The system, games and apps")
        }
        Word {
            id: own
            place: under.placeOf(this)
            from: root.shareOf("own").x
            text: root.now.own > 0 ? qsTr("Your other files") : ""
        }
        Word {
            id: mine
            readonly property var first: root.bar ? root.bar.parts.find(one => one.tone >= 0 && one.bytes > 0) : null
            place: under.placeOf(this)
            from: root.shareOf(mine.first ? mine.first.id : "").x
            text: mine.first ? qsTr("Your Drive, %1").arg(root.big(root.bar.drive)) : ""
            color: Look.ink
            font.weight: Font.DemiBold
        }
        Word {
            id: coming
            readonly property string size: root.bar ? root.big(root.bar.coming) : ""
            place: under.placeOf(this)
            from: under.width - implicitWidth
            text: !root.bar || root.isFirst ? "" : root.now.noRoom > 0 ? qsTr("%1 doesn't fit any more").arg(root.big(root.now.noRoom)) : root.bar.coming === 0 ? "" : root.isOffline ? qsTr("%1 waits for the connection").arg(coming.size) : qsTr("%1 on the way").arg(coming.size)
            color: root.now.noRoom > 0 ? Look.warning : Look.quiet
        }
    }

    // --- the folders ---------------------------------------------------------------------------
    Item {
        visible: !root.slim
        width: parent.width
        height: 58
        Text {
            y: 2
            text: qsTr("What stays here")
            color: Look.ink
            font { family: Look.words; pixelSize: 16; weight: Font.DemiBold }
        }
        Text {
            y: 25
            width: parent.width - (done.visible ? done.width + 20 : 0)
            elide: Text.ElideRight
            text: root.about
            color: Look.quiet
            font { family: Look.words; pixelSize: Look.text }
        }
        PushButton { id: done; visible: root.isFirst; anchors.right: parent.right; width: 110; main: true; label: qsTr("Done"); onUse: Drive.tell({ choose: true }) }
    }
    Flickable {
        id: folders
        readonly property int edge: root.slim ? 16 : 0
        width: parent.width + edge
        height: root.slim ? Math.min(list.height, Math.max(54, root.tallest - y)) : list.height
        contentHeight: list.height
        interactive: contentHeight > height
        boundsBehavior: Flickable.StopAtBounds
        clip: interactive
        // How far down it goes, when there is more.
        Rectangle {
            parent: folders
            visible: folders.interactive
            anchors.right: parent.right
            y: 8 + (folders.height - 16 - height) * folders.contentY / Math.max(1, folders.contentHeight - folders.height)
            width: 4
            height: Math.max(40, (folders.height - 16) * folders.height / Math.max(1, folders.contentHeight))
            radius: 2
            color: Qt.alpha(Look.ink, folders.moving ? 0.35 : 0.16)
        }
        Grid {
            id: list
            width: folders.width - folders.edge
            columns: root.slim ? 2 : 1
            columnSpacing: 44
            Repeater {
                model: ScriptModel { values: Drive.items.map(one => one.id) }
                Item {
                    id: row

                    required property string modelData
                    required property int index
                    readonly property var one: Drive.items.find(one => one.id === row.modelData) || { name: "", bytes: 0, here: 0, stays: 0, on: false, disk: null }
                    readonly property bool isComing: row.one.here < row.one.stays && !root.isFirst
                    // One on another disk takes no room on this one.
                    readonly property bool isElsewhere: row.one.disk !== null
                    readonly property bool fits: !root.bar || root.bar.fits[row.modelData] !== false
                    // Whether the rest fits too, if only a part of it stays.
                    readonly property var more: root.bar ? root.bar.more[row.modelData] : undefined
                    // In a narrow window a name and what is said about it don't fit side by side.
                    readonly property int apart: row.width < 480 && words.text !== "" ? 10 : 0

                    width: (list.width - (list.columns - 1) * list.columnSpacing) / list.columns
                    height: 54

                    Rectangle { visible: row.index >= list.columns; width: parent.width; height: 1; color: Look.line }
                    Rounded {
                        y: 10
                        width: 58
                        height: 36
                        radius: 8
                        opacity: row.one.on ? 1 : 0.45
                        Behavior on opacity { NumberAnimation { duration: Look.fade } }
                        Rectangle { anchors.fill: parent; color: Look.field }
                        Glyph { anchors.centerIn: parent; size: 20; name: Names.signOf(row.one.name); color: Look.quiet }
                        Image { anchors.fill: parent; source: row.modelData in Drive.pictures ? "file://" + encodeURI(Drive.pictures[row.modelData]) : ""; sourceSize: Qt.size(232, 144); fillMode: Image.PreserveAspectCrop; asynchronous: true }
                    }
                    Text {
                        x: 76
                        width: Math.min(implicitWidth, (words.text !== "" && row.apart === 0 ? words.x : sign.x) - x - 14)
                        anchors { verticalCenter: parent.verticalCenter; verticalCenterOffset: -row.apart }
                        elide: Text.ElideMiddle
                        textFormat: Text.PlainText
                        text: row.one.name
                        color: Look.ink
                        font { family: Look.words; pixelSize: 15; weight: Font.DemiBold }
                    }
                    Text {
                        id: words
                        x: row.apart > 0 ? 76 : (row.one.stays > 0 && !row.isElsewhere ? sign.x - 14 : Math.min(row.width - 130, size.x - 14)) - width
                        width: Math.min(implicitWidth, row.apart > 0 ? sign.x - 90 : row.width * 0.35)
                        anchors { verticalCenter: parent.verticalCenter; verticalCenterOffset: row.apart }
                        elide: Text.ElideRight
                        textFormat: Text.PlainText
                        text: !row.fits ? qsTr("More than fits here") : row.more === true ? qsTr("Bring the rest") : row.more === false ? qsTr("The rest doesn't fit")
                            : !row.isElsewhere ? "" : row.one.disk !== "" ? qsTr("On “%1”").arg(row.one.disk) : qsTr("On another disk")
                        color: refused.running ? Look.warning : row.more ? Look.accent : Look.quiet
                        font { family: Look.words; pixelSize: Look.text; weight: row.more ? Font.DemiBold : Font.Normal }
                        Accessible.role: row.more ? Accessible.Button : Accessible.StaticText
                        Accessible.name: text
                        Accessible.onPressAction: if (row.more) Drive.tell({ rest: row.modelData })
                        MouseArea { visible: row.more === true; anchors.fill: parent; anchors.margins: -8; cursorShape: Qt.PointingHandCursor; onClicked: Drive.tell({ rest: row.modelData }) }
                    }
                    // How much of it there is, or its color in the bar once all of it is here.
                    Item {
                        id: sign
                        x: Math.min(row.width - 142, size.x - 21)
                        width: 11
                        height: 11
                        anchors.verticalCenter: parent.verticalCenter
                        Rectangle {
                            visible: row.one.stays > 0 && !row.isElsewhere && !row.isComing
                            anchors.fill: parent
                            radius: 6
                            color: Look.tone(row.modelData in root.parts ? root.parts[row.modelData].tone : 0)
                        }
                        Ring {
                            visible: row.isComing && !row.isElsewhere
                            anchors.centerIn: parent
                            size: 17
                            line: 2.4
                            radius: 6.4
                            part: row.one.here / Math.max(1, row.one.stays)
                            ink: Look.accent
                            track: Qt.alpha(Look.ink, 0.22)
                        }
                    }
                    Text {
                        id: size
                        readonly property string all: root.big(row.one.bytes)
                        readonly property string part: root.big(row.one.stays)
                        x: row.width - 62 - width
                        anchors.verticalCenter: parent.verticalCenter
                        text: row.one.on && row.one.stays < row.one.bytes ? qsTr("%1 of %2").arg(Plan.ofSame(size.all, size.part)).arg(size.all) : size.all
                        color: row.one.on ? Look.ink : Look.quiet
                        font { family: Look.numbers; pixelSize: Look.text }
                    }
                    Switch {
                        anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                        on: row.one.on
                        label: row.one.name
                        onUse: if (row.fits) Drive.tell({ keep: row.modelData, on: !row.one.on }); else refused.restart()
                    }
                    Timer { id: refused; interval: 2500 }
                }
            }
        }
    }
    Text {
        visible: Drive.stays.length > 0
        width: parent.width
        topPadding: 6
        bottomPadding: 14
        wrapMode: Text.Wrap
        textFormat: Text.PlainText
        text: Drive.stays.length === 1 ? qsTr("“%1” stays here, because it isn't in your Drive.").arg(Drive.stays[0]) : qsTr("“%1” and %2 more stay here, because they aren't in your Drive.").arg(Drive.stays[0]).arg(Drive.stays.length - 1)
        color: Look.quiet
        font { family: Look.words; pixelSize: Look.text }
    }
}
