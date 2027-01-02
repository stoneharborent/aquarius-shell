// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// AppWindow: a window of one of our own apps
// =============================================================================
// Tools in the title bar, and everything the app can do in a menu under the name
// of the window. An app fills those in and puts its own things inside:
//
//   AppWindow {
//       name: "Footage"
//       tabs: ["Grid", "List"]
//       menu: () => [{ text: "New window", hint: "Cmd N", does: () => ... }]
//       FilesView { anchors.fill: parent }
//   }
//
// Every app is a program of its own (files.qml at the top of the repository), so
// one that falls over leaves the desktop alone.
//
// AN APP MAY NOT TOUCH Projects, ProjectApps, Panels, Notices, Shots, FileAsk or
// Settings from miracle/: those belong to the desktop, and would start doing its
// work a second time. Look, Desk, Sun, Ask and the plain parts are for everybody.
// =============================================================================
import QtQuick

import Quickshell

import "../miracle"

FloatingWindow {
    id: root

    property string name: ""
    property alias tabs: frame.tabs
    property alias tab: frame.tab
    // Gives the rows of the menu, see AppMenu.qml.
    property alias menu: frame.menu
    // What the plus at the right makes. Without words there is none.
    property alias plus: frame.plus
    readonly property alias frame: frame
    default property alias inside: frame.inside

    signal turned(int tab)
    signal added(Item plus)
    signal left()

    // The question in the middle of the screen, and everything else dimmed.
    function ask(about: var): void {
        Ask.sure(root.screen, about);
    }

    title: root.name
    implicitWidth: 930
    // As tall as the drawing, or what fits below the bar.
    implicitHeight: Math.min(832, (root.screen ? root.screen.height : 900) - Look.barHeight - 2 * Look.gap)
    minimumSize: Qt.size(560, 400)
    color: "transparent"
    onClosed: root.left()

    AppFrame {
        id: frame
        // Newer engines offer to draw a title bar on every window that doesn't say no.
        readonly property var window: Window.window
        onWindowChanged: if (window) window.flags |= Qt.FramelessWindowHint
        anchors.fill: parent
        name: root.name
        filling: root.maximized || root.fullscreen
        onMoved: root.startSystemMove()
        onSized: edges => root.startSystemResize(edges)
        onHidden: root.minimized = true
        // From the whole screen it goes back to how the window was before.
        onFilled: if (root.fullscreen) root.fullscreen = false; else root.maximized = !root.maximized
        onClosed: root.left()
        onTurned: tab => root.turned(tab)
        onAdded: plus => root.added(plus)
    }
}
