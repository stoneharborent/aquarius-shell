// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: MIT

extension AuroraDistribution {
  public static let miracleos = Self(id: "miracleos")
}

extension AuroraDesktop {
  static let miracle = Self(id: "miracle")
}

extension DistributionDescriptor {
  /// Hidden, and without any package to install: this app can show all of
  /// the way to MiracleOS, but a real launch has nothing it could put on a Mac.
  /// That changes with the first release, not before (see README.md).
  public static let miracleos = DistributionDescriptor(
    distribution: .miracleos, title: "MiracleOS", shortTitle: "MiracleOS",
    desktops: [
      DesktopDescriptor(
        .miracle, title: "MiracleOS", blurb: "Your projects first", illustration: .topBar)
    ],
    noticeMarkdown:
      "MiracleOS is based on Fedora Linux and is not provided or supported by the Fedora Project.",
    capabilities: [], availability: .hidden,
    summary: "Your projects first",
    pitch: "The desktop for people who make things, beside macOS on the same Mac.")
}
