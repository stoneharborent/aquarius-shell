// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// SettingSwitch: a line on a page that is on or off
// =============================================================================
import QtQuick

SettingRow {
    id: root

    property bool on: false
    signal use()

    Switch { on: root.on; label: root.title; onUse: root.use() }
}
