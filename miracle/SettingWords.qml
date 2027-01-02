// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SettingWords: the name of a part of a page
// =============================================================================
import QtQuick

Text {
    property bool first: false
    width: parent ? parent.width : 0
    topPadding: first ? 0 : 26
    bottomPadding: 14
    color: Look.ink
    font { family: Look.words; pixelSize: 16; weight: Font.DemiBold }
}
