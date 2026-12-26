// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: MIT
#if DEBUG
  import AppKit
  import AuroraAppleInstallerTrustCore
  import AuroraInstallerUXCore
  import SwiftUI

  /// `--render-miracle=DIRECTORY`: pictures of the window at every moment, from
  /// the app's own views and the simulation. It never looks at the disk of the
  /// Mac it runs on, and nothing is installed.
  @MainActor
  enum MiraclePictures {
    static func run(directory: URL) async {
      try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
      let selection = AuroraInstallationSelection(DistributionDescriptor.miracleos)
      func save(_ image: NSBitmapImageRep?, _ name: String) {
        guard let data = image?.representation(using: .png, properties: [:]) else {
          fputs("pictures: \(name) failed\n", stderr)
          return
        }
        let file = directory.appendingPathComponent("\(name).png")
        try? data.write(to: file)
        print(file.path)
      }
      func window(
        _ session: InstallerSession, _ example: MiracleInstallerView.Example = .init(),
        size: CGSize = MiracleInstallerView.size
      ) async -> NSBitmapImageRep? {
        await picture(MiracleInstallerView(session: session, example: example), size: size)
      }
      func start(_ scenario: InstallerSimulationScenario) -> InstallerSession {
        InstallerSession(
          environment: InstallerSimulationEnvironment(
            scenario: scenario, delay: .milliseconds(120)),
          allowsEncryption: false, simulatesSharing: false)
      }
      func planned(_ session: InstallerSession) async {
        await session.inspect()
        await session.continueToPlan()
        session.continueToPlanReview()
      }

      let session = start(.success)
      save(await window(session, .init(readiness: .init())), "20-looking")
      await planned(session)
      await session.replan(auroraBytes: 200_000_000_000)
      let download = MiracleInstallerView.Example(
        prefetch: .downloading(completed: 0, total: 6_000_000_000, metered: false), minutes: 8)
      save(await window(session, download), "20-choosing")
      save(await window(session, download, size: CGSize(width: 910, height: 583)), "20-smallest")
      guard case .planReview(let plan, _) = session.phase else {
        fputs("pictures: there is no plan\n", stderr)
        exit(1)
      }

      // The ring has to be whole, and show what macOS keeps free.
      let shares = MiracleShares(plan: plan, miracleBytes: 200_000_000_000)
      let whole =
        shares.inUse + shares.free + shares.other + shares.unused + shares.miracle
      guard abs(whole - 1) < 0.001, abs(shares.free - 0.541) < 0.001 else {
        fputs("pictures: the ring is wrong: \(shares)\n", stderr)
        exit(1)
      }

      // Everything that can ask for attention, on a Mac with a small disk.
      let tight = start(.tightDisk)
      await planned(tight)
      save(
        await window(
          tight,
          .init(
            readiness: .init(power: .init(percent: 31, pluggedIn: false), backup: .missing),
            prefetch: .waitingForNetwork, experimental: true)), "21-careful")

      session.setAcknowledged(true)
      session.approve()
      session.presentInstallCredentials()
      if case .awaitingInstall(let plan, _, _) = session.phase {
        let sheet = CredentialSheet(
          context: CredentialSheetContext(kind: .install, bindingDigest: plan.bindingDigest),
          isSimulation: false, onCancel: {}, onSubmit: { _ in })
        save(await picture(sheet, size: nil), "22-password")
      }
      guard
        let owner = try? MachineOwnerAuthorization(
          username: "owner", password: Data("simulation".utf8))
      else { return }
      let running = Task { await session.submit(owner) }
      for _ in 0..<400 {
        if case .installing(let progress) = session.phase, progress.stepIndex >= 2 { break }
        try? await Task.sleep(for: .milliseconds(25))
      }
      if case .installing(let progress) = session.phase {
        save(
          await window(
            session, .init(plan: plan, now: progress.startedAt.addingTimeInterval(250))),
          "23-installing")
      }
      await running.value
      save(await picture(page(session, selection), size: MiracleInstallerView.size), "24-recovery")

      let done = start(.completed)
      await planned(done)
      done.setAcknowledged(true)
      done.approve()
      done.presentInstallCredentials()
      if let owner = try? MachineOwnerAuthorization(
        username: "owner", password: Data("simulation".utf8))
      {
        await done.submit(owner)
      }
      save(await window(done, .init(plan: plan)), "25-ready")

      // The pages that are still Aurora Installer's, in our colors.
      let others = start(.partitions)
      await others.inspect()
      save(
        await picture(page(others, selection), size: MiracleInstallerView.size), "26-other-systems")
      let failing = start(.planFailure)
      await planned(failing)
      save(await picture(page(failing, selection), size: MiracleInstallerView.size), "27-failed")
    }

    private static func page(
      _ session: InstallerSession, _ selection: AuroraInstallationSelection
    ) -> some View {
      OnePageInstallerView(renderingSession: session, selection: selection)
        .environment(\.installerFlavour, .miracle)
    }

    /// Two dots for every point, like the screen of a MacBook.
    private static func picture<V: View>(_ view: V, size: CGSize?) async -> NSBitmapImageRep? {
      let root = view
        .frame(width: size?.width, height: size?.height)
        .environment(\.installerDrawsBorderedButtons, true)
        .auroraTypography()
        .foregroundStyle(InstallerTheme.text)
        .background(InstallerTheme.window)
        .environment(\.colorScheme, .dark)
      let host = NSHostingView(rootView: root)
      if size != nil { host.sizingOptions = [] }
      let dark = NSAppearance(named: .darkAqua)
      host.appearance = dark
      let frame = NSRect(origin: .zero, size: size ?? host.fittingSize)
      let window = NSWindow(
        contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
      window.isReleasedWhenClosed = false
      window.appearance = dark
      window.contentView = host
      host.frame = frame
      try? await Task.sleep(for: .milliseconds(450))
      host.layoutSubtreeIfNeeded()
      host.display()
      guard
        let image = NSBitmapImageRep(
          bitmapDataPlanes: nil, pixelsWide: Int(frame.width * 2), pixelsHigh: Int(frame.height * 2),
          bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
          colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)
      else { return nil }
      image.size = frame.size
      host.cacheDisplay(in: host.bounds, to: image)
      window.contentView = nil
      window.orderOut(nil)
      return image
    }
  }
#endif
