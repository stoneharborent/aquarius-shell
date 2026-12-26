// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: MIT
import AuroraAppleInstallerTrustCore
import SwiftUI

extension InstallerPalette {
  /// The dark side of the desktop's look (miracle/Look.qml), in every
  /// appearance: the window is drawn dark, day and night.
  static let miracle = InstallerPalette(
    background: Pair(0x18222A),
    surface: Pair(0x272F37),
    raised: Pair(0x2C363E),
    border: Pair(0x323D45),
    strongBorder: Pair(0x46565F),
    text: Pair(0xEAF1F4),
    secondaryText: Pair(0xA9BAC4),
    tertiaryText: Pair(0x8FA3AF),
    primary: Pair(0x5AD5C7),
    onPrimary: Pair(0x14212A),
    accent: Pair(0x5AD5C7),
    onAccent: Pair(0x14212A),
    link: Pair(0x5AD5C7),
    gradient: [Pair(0x19B5A5), Pair(0x5AD5C7)],
    macOSSegment: Pair(0x46565F),
    macOSUsed: Pair(0x8FA3AF),
    noticeSurface: Pair(0x33291F),
    noticeBorder: Pair(0x5C4028),
    noticeText: Pair(0xFFC29E),
    danger: Pair(0xFF8650),
    dangerSurface: Pair(0x3A2A22),
    glow: [Pair(0x19B5A5)],
    glowOpacity: 0.22,
    developer: .system(.systemOrange),
    onDeveloper: Pair(0x14212A))
}

extension InstallerFlavour {
  /// MiracleOS Installer: one system, one window with everything in it.
  static let miracle = InstallerFlavour(
    id: .miracle,
    productName: "MiracleOS Installer",
    logo: "MiracleLogo", logoSubdirectory: nil,
    palette: .miracle,
    tagline: "MiracleOS beside macOS, on the same Mac.",
    website: URL(string: "https://github.com/stoneharborent/aquarius-shell")!,
    sourceCode: URL(string: "https://github.com/stoneharborent/aquarius-shell")!,
    credit: "Made from Aurora Installer, by the Aurora Silicon and Asahi Linux contributors",
    aboutLinks: [
      FlavourLink(
        title: "Aurora Installer",
        url: URL(string: "https://github.com/aurora-silicon/aurora-installer")!),
      FlavourLink(
        title: "License",
        url: URL(string: "https://github.com/aurora-silicon/aurora-installer/blob/main/LICENSE")!),
    ],
    targetOrder: ["miracleos"],
    alternates: [],
    featuredTarget: "miracleos",
    featuredNote: nil,
    steps: [.space, .install, .restart, .done],
    stepBar: [
      StepBarItem(title: "Space", steps: [.space]),
      StepBarItem(title: "Install", steps: [.install]),
      StepBarItem(title: "Finish", steps: [.restart, .done]),
    ],
    stepBarStyle: .plain,
    showsChannels: false,
    allowsDeveloperMode: false,
    hiddenOptions: [],
    updateFeed: nil,
    artwork: StandardArtwork())

  /// The first thing on the screen is a list of systems. With one system
  /// there is nothing to choose, so the window opens on that one.
  var opensOnChooser: Bool { id != .miracle }

  /// Light or dark whatever macOS is set to, or nil to follow macOS.
  var fixedColorScheme: ColorScheme? { id == .miracle ? .dark : nil }

  var windowSize: CGSize {
    id == .miracle ? CGSize(width: 1030, height: 660) : CGSize(width: 840, height: 680)
  }

  var minimumWindowSize: CGSize {
    id == .miracle ? CGSize(width: 910, height: 583) : CGSize(width: 800, height: 580)
  }
}
