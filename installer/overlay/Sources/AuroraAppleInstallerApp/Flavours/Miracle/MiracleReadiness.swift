// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: MIT
import AuroraAppleInstallerTrustCore
import AuroraInstallerUXCore
import Foundation
import IOKit.ps
import SwiftUI

/// One of the four checks on the right of the window.
struct MiracleCheck: Identifiable, Equatable {
  enum Sign: Equatable {
    case fine, waiting, careful
  }
  enum Action: Equatable {
    case none, openBackups, tryDownloadAgain, useHotspot
  }
  let id: String
  let symbol: MiracleSymbol
  var sign: Sign = .fine
  let title: String
  let detail: String
  var action: Action = .none
}

/// The battery and the last backup, read from this Mac. Nothing is changed and
/// nothing is sent anywhere.
@MainActor @Observable
final class MiracleReadiness {
  struct Power: Equatable, Sendable {
    let percent: Int
    let pluggedIn: Bool
  }
  enum Backup: Equatable, Sendable {
    case looking
    /// macOS only tells apps with full access to the disk when the last one
    /// was. Without it we know where backups go, and say no more than that.
    case made(Date, on: String?)
    case goesTo(String)
    case missing
  }

  /// Nil on a Mac without a battery.
  private(set) var power: Power?
  private(set) var backup = Backup.looking

  init(power: Power? = nil, backup: Backup = .looking) {
    self.power = power
    self.backup = backup
  }

  /// Looks again and again while the window is open: a cable goes in and out.
  func follow() async {
    backup = await Self.lastBackup()
    var round = 0
    while !Task.isCancelled {
      power = Self.battery()
      try? await Task.sleep(for: .seconds(3))
      round += 1
      if round % 20 == 0 { backup = await Self.lastBackup() }
    }
  }

  nonisolated static func battery() -> Power? {
    guard let info = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
      let list = IOPSCopyPowerSourcesList(info)?.takeRetainedValue() as? [CFTypeRef]
    else { return nil }
    for source in list {
      guard
        let about = IOPSGetPowerSourceDescription(info, source)?.takeUnretainedValue()
          as? [String: Any],
        about[kIOPSTypeKey] as? String == kIOPSInternalBatteryType,
        let now = about[kIOPSCurrentCapacityKey] as? Int,
        let most = about[kIOPSMaxCapacityKey] as? Int, most > 0
      else { continue }
      return Power(
        percent: min(100, now * 100 / most),
        pluggedIn: about[kIOPSPowerSourceStateKey] as? String == kIOPSACPowerValue)
    }
    return nil
  }

  nonisolated static func lastBackup() async -> Backup {
    await Task.detached(priority: .utility) { () -> Backup in
      let settings = URL(filePath: "/Library/Preferences/com.apple.TimeMachine.plist")
      if let data = try? Data(contentsOf: settings), let made = newest(in: data) { return made }
      guard let data = destinations() else { return .missing }
      return destination(in: data)
    }.value
  }

  /// The newest date in Time Machine's own settings.
  nonisolated static func newest(in data: Data) -> Backup? {
    guard let all = plist(data)?["Destinations"] as? [[String: Any]] else { return nil }
    let made = all.compactMap { one -> (Date, String?)? in
      guard let last = (one["SnapshotDates"] as? [Date])?.max() else { return nil }
      return (last, one["LastKnownVolumeName"] as? String)
    }
    guard let last = made.max(by: { $0.0 < $1.0 }) else { return nil }
    return .made(last.0, on: last.1)
  }

  nonisolated static func destination(in data: Data) -> Backup {
    guard let all = plist(data)?["Destinations"] as? [[String: Any]],
      let name = all.compactMap({ $0["Name"] as? String }).first
    else { return .missing }
    return .goesTo(name)
  }

  private nonisolated static func plist(_ data: Data) -> [String: Any]? {
    (try? PropertyListSerialization.propertyList(from: data, format: nil)) as? [String: Any]
  }

  /// `tmutil destinationinfo -X`: where backups go. It needs no permission.
  private nonisolated static func destinations() -> Data? {
    let tool = Process()
    tool.executableURL = URL(filePath: "/usr/bin/tmutil")
    tool.arguments = ["destinationinfo", "-X"]
    let said = Pipe()
    tool.standardOutput = said
    tool.standardError = FileHandle.nullDevice
    guard (try? tool.run()) != nil else { return nil }
    let data = said.fileHandleForReading.readDataToEndOfFile()
    tool.waitUntilExit()
    return tool.terminationStatus == 0 ? data : nil
  }
}

/// How fast the download goes, from the last twenty seconds of it.
struct MiracleSpeed: Equatable {
  private var seen: [(at: Date, bytes: UInt64)] = []

  static func == (a: MiracleSpeed, b: MiracleSpeed) -> Bool {
    a.seen.elementsEqual(b.seen) { $0.at == $1.at && $0.bytes == $1.bytes }
  }

  mutating func note(_ bytes: UInt64, at now: Date = .now) {
    if let last = seen.last, bytes < last.bytes { seen = [] }
    seen.append((now, bytes))
    seen.removeAll { now.timeIntervalSince($0.at) > 20 }
  }

  /// Whole minutes for what is left, or nil while nobody can know.
  func minutes(for left: UInt64) -> Int? {
    guard let first = seen.first, let last = seen.last,
      last.at.timeIntervalSince(first.at) >= 3, last.bytes > first.bytes
    else { return nil }
    let speed = Double(last.bytes - first.bytes) / last.at.timeIntervalSince(first.at)
    return max(1, Int((Double(left) / speed / 60).rounded(.up)))
  }
}

/// What the four checks say.
enum MiracleChecks {
  static func gigabytes(_ bytes: UInt64) -> String {
    let count = Double(bytes) / 1_000_000_000
    if count >= 1 { return "\(Int(count.rounded())) GB" }
    return "\(max(1, Int((count * 1000).rounded()))) MB"
  }

  static func mac(checking: Bool, experimental: Bool) -> MiracleCheck {
    if checking {
      return MiracleCheck(
        id: "mac", symbol: .check, sign: .waiting, title: "Looking at this Mac",
        detail: "This takes a moment")
    }
    if experimental {
      return MiracleCheck(
        id: "mac", symbol: .careful, sign: .careful, title: "MiracleOS is new on this Mac",
        detail: "It should work, but few people have tried it")
    }
    return MiracleCheck(
      id: "mac", symbol: .check, title: "This Mac works with MiracleOS",
      detail: "Checked just now")
  }

  static func backup(_ backup: MiracleReadiness.Backup, now: Date = .now) -> MiracleCheck {
    func check(
      _ sign: MiracleCheck.Sign, _ title: String, _ detail: String,
      _ action: MiracleCheck.Action = .none
    ) -> MiracleCheck {
      MiracleCheck(
        id: "backup", symbol: .disk, sign: sign, title: title, detail: detail, action: action)
    }
    switch backup {
    case .looking:
      return check(.waiting, "Looking for your backup", "Made with Time Machine")
    case .missing:
      return check(
        .careful, "There is no backup of this Mac", "Make one first. Click for Time Machine",
        .openBackups)
    case .goesTo(let disk):
      return check(
        .fine, "Your backups go to \(disk)", "Click to see when the last one was", .openBackups)
    case .made(let date, let disk):
      let time = date.formatted(date: .omitted, time: .shortened)
      let place = disk.map { ", on \($0)" } ?? ""
      let days =
        Calendar.current.dateComponents(
          [.day], from: Calendar.current.startOfDay(for: date),
          to: Calendar.current.startOfDay(for: now)
        ).day ?? 0
      switch days {
      case ...0: return check(.fine, "Your backup is from today", time + place)
      case 1: return check(.fine, "Your backup is from yesterday", time + place)
      case 2...7: return check(.fine, "Your backup is \(days) days old", time + place)
      default:
        return check(
          .careful, "Your backup is \(days) days old", "Make a new one first. Click for Time Machine",
          .openBackups)
      }
    }
  }

  static func power(_ power: MiracleReadiness.Power?) -> MiracleCheck {
    guard let power else {
      return MiracleCheck(
        id: "power", symbol: .battery, title: "Plugged in", detail: "Keep it on until it’s done")
    }
    if power.pluggedIn {
      return MiracleCheck(
        id: "power", symbol: .battery, title: "\(power.percent)% and plugged in",
        detail: "Keep the cable in until it’s done")
    }
    return MiracleCheck(
      id: "power", symbol: .battery, sign: .careful, title: "\(power.percent)% and not plugged in",
      detail: "Plug it in before you start")
  }

  static func download(
    _ state: PayloadPrefetchState, checking: Bool, minutes: Int?
  ) -> MiracleCheck {
    func check(
      _ sign: MiracleCheck.Sign, _ title: String, _ detail: String,
      _ action: MiracleCheck.Action = .none
    ) -> MiracleCheck {
      MiracleCheck(
        id: "download", symbol: .download, sign: sign, title: title, detail: detail,
        action: action)
    }
    if checking { return check(.waiting, "The download", "Starts by itself") }
    switch state {
    case .idle:
      return check(.waiting, "The download starts by itself", "You can already choose the size")
    case .waitingForNetwork:
      return check(.careful, "No internet right now", "It goes on by itself once you’re online")
    case .awaitingMeteredConfirmation(let total):
      return check(
        .careful, "\(gigabytes(total)) to download", "You’re on a hotspot. Click to use it anyway",
        .useHotspot)
    case .downloading(let completed, let total, let metered):
      let left = total - min(total, completed)
      let place = metered ? "on this hotspot" : "on this connection"
      let detail =
        minutes.map { $0 == 1 ? "About a minute \(place)" : "About \($0) minutes \(place)" }
        ?? "It comes in while you choose"
      return check(.fine, "\(gigabytes(left)) to download", detail)
    case .paused(let completed, let total):
      return check(
        .careful, "The download waits",
        "\(gigabytes(total - min(total, completed))) to go. It goes on by itself")
    case .verifying:
      return check(.fine, "Downloaded", "Making sure that nothing is missing")
    case .verified:
      return check(.fine, "Everything is downloaded", "Checked, and ready to go")
    case .failed, .cancelled:
      return check(.careful, "The download stopped", "Click to try again", .tryDownloadAgain)
    }
  }
}
