// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// Tap: a click on a button
// =============================================================================
// Qt's own TapHandler ignores a button that was held down for longer than 0.8
// seconds. Nothing here does something else when it is held, so to a person that
// is simply a button that didn't work. Use this one instead.
// Not inside a Text: that lets the click through to whatever is behind it.
// =============================================================================
import QtQuick

TapHandler {
    gesturePolicy: TapHandler.ReleaseWithinBounds
    longPressThreshold: 0
}
