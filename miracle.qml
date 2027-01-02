// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// miracle.qml: the new MiracleOS desktop
// =============================================================================
// Built step by step from docs/miracleos-design-2026-12-26.md. So far: the bar
// (with the notch of a MacBook), the wallpaper that follows the sun, all the
// panels, questions, pictures and videos of the screen, opening and saving
// files, the first start, and Settings. It stands beside the old desktop (shell.qml),
// which is untouched, and nothing starts it by itself yet.
//
//   qs -p miracle.qml
// =============================================================================
//@ pragma AppId miracleos-settings
import QtQuick

import Quickshell
import Quickshell.Bluetooth
import Quickshell.Io
import Quickshell.Networking

import "miracle"

ShellRoot {
    Variants {
        model: Projects.real

        Scope {
            id: perScreen
            required property var modelData

            Backdrop { screen: perScreen.modelData }
            Bar { screen: perScreen.modelData }
        }
    }

    // The only window of the desktop itself, so the AppId above is the name of this one.
    LazyLoader { active: Settings.open; SettingsWindow {} }

    // qs -p miracle.qml ipc call miracle settings screen
    // Opens Settings, on that page. "" is where it was last.
    // qs -p miracle.qml ipc call miracle toggle search
    // For the keys: opens a panel or closes it again.
    // qs -p miracle.qml ipc call miracle status
    // What the desktop believes right now, for the checks and for bug reports.
    IpcHandler {
        target: "miracle"

        function toggle(panel: string): void {
            Panels.toggle(panel, Projects.hereScreen);
        }
        function settings(page: string): void {
            Settings.show(page);
        }
        // A program that knows of projects can go to another one, like the browser does.
        function project(key: string, app: string): void {
            Projects.visit(key, app);
        }
        // As if somebody had clicked the app's icon.
        function open(app: string): string {
            return Start.open(app);
        }
        function status(): string {
            return JSON.stringify({
                time: Qt.formatDateTime(Sun.now, "yyyy-MM-dd HH:mm"),
                zone: Sun.zone,
                place: Sun.place,
                sun: Math.round(Sun.altitude * 10) / 10,
                look: Look.day ? "light" : "dark",
                accent: String(Look.accent),
                project: Projects.current.name,
                projects: Projects.all.map(p => ({ key: p.key, name: p.name, wall: p.wall, away: p.away, open: p.open, windows: Projects.windowsOf(p.key).length, picture: p.key in Projects.pictures })),
                screens: Projects.screens.map(name => ({ name: name, here: name === Projects.here, project: Projects.places[name], apps: ProjectApps.itemsOf(Projects.whose({ name: name })).filter(app => app.windows.length > 0).map(app => app.key) })),
                part: Panels.part,
                hidden: Projects.hidden.length,
                panel: Panels.open,
                video: !Shots.recording ? "" : Shots.began > 0 ? Shots.clock : "starting",
                camera: !Shots.withCamera ? "" : Shots.layout + (Shots.frame !== "" ? ", seen" : ""),
                files: !FileAsk.open ? {} : { kind: FileAsk.ask.kind, title: FileAsk.ask.title, folder: FileAsk.folder, more: FileAsk.more, away: FileAsk.away, name: FileAsk.name + (FileAsk.end ? "." + FileAsk.end : ""),
                    places: FileAsk.likely.map(one => one.name), names: FileAsk.files.map(file => file.name), chosen: FileAsk.pictures.map(file => file.name), pictures: Object.values(FileAsk.facts).filter(fact => fact.picture).length },
                first: !First.open ? {} : { at: First.at, language: First.set.language, keyboard: First.set.keyboard, zone: First.set.zone, name: First.name, wrong: First.wrong },
                settings: !Settings.open ? {} : { page: Settings.page, values: Settings.values, screen: Settings.screen, opens: Object.keys(Settings.opens), computer: Settings.computer.name || "", keyboard: Settings.chosen.keyboard, name: Settings.you.name, right: Settings.worked, wrong: Settings.wrong },
                // Without the code itself, which is for the camera of a phone only.
                drive: Drive.looks === 0 ? {} : { state: Drive.now.state, on: Drive.items.filter(one => one.on).map(one => one.name), full: Drive.items.filter(one => Drive.bar?.fits[one.id] === false).map(one => one.name),
                    from: Drive.now.door?.drive?.name ?? "", hasCode: !!Drive.now.door?.code, asks: Drive.now.door?.ask?.state ?? "", wrong: Drive.wrong },
                strong: Look.strong,
                hush: Desk.hush,
                asks: Ask.open ? Ask.about.title : "",
                networks: Networking.devices.values.filter(d => d.type === DeviceType.Wifi).reduce((all, d) => all.concat(Array.from(d.networks.values).filter(n => n.known || n.connected).map(n => ({ name: n.name, connected: n.connected }))), []),
                bluetooth: Bluetooth.devices.values.filter(d => d.paired).map(d => ({ name: d.name, connected: d.connected })),
                quiet: Notices.quiet,
                sound: Math.round(Levels.sound * 100),
                level: Levels.flash,
                inBar: Notices.shown ? Notices.shown.n.summary : "",
                notices: Notices.groups.map(g => ({ project: g.name, titles: g.items.map(item => item.n.summary) })),
                used: Desk.used,
                apps: ProjectApps.items.map(app => ({
                    id: app.key,
                    own: app.own,
                    windows: app.windows.length,
                    front: app.windows.some(w => w.activated)
                }))
            });
        }
    }
}
