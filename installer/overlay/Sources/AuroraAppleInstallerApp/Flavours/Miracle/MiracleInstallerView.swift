// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: MIT
import AppKit
import AuroraAppleInstallerTrustCore
import AuroraInstallerUXCore
import SwiftUI

/// Everything at once: the disk as a ring on the left, four checks and one
/// button on the right. Only the picture is ours. What happens to the disk, and
/// everything that keeps it safe, is Aurora Installer's `InstallerSession`.
struct MiracleInstallerView: View {
  let session: InstallerSession
  /// For pictures of the window only: values that a real Mac would give.
  @MainActor
  struct Example {
    var readiness = MiracleReadiness(
      power: .init(percent: 84, pluggedIn: true),
      backup: .made(
        Calendar.current.date(bySettingHour: 14, minute: 10, second: 0, of: .now) ?? .now,
        on: "Backup drive"))
    var prefetch: PayloadPrefetchState?
    var minutes: Int?
    var plan: PlanDisplay?
    var experimental = false
    var now: Date?
  }

  private let example: Example?
  @State private var readiness: MiracleReadiness
  @State private var speed = MiracleSpeed()
  /// The size under the pointer, until the new plan is there.
  @State private var dragged: UInt64?
  /// The last plan: while it installs, the session only tells the steps.
  @State private var plan: PlanDisplay?
  @State private var sizeInput = DiskSizeInput()
  @State private var asksForSize = false
  @Environment(\.accessibilityReduceMotion) private var calm

  static let size = CGSize(width: 1030, height: 660)

  init(session: InstallerSession, example: Example? = nil) {
    self.session = session
    self.example = example
    _readiness = State(initialValue: example?.readiness ?? MiracleReadiness())
    _plan = State(initialValue: Self.plan(in: session.phase) ?? example?.plan)
  }

  /// Which moments this window draws. What is left (other systems on the disk,
  /// finishing in Recovery, anything that went wrong) keeps Aurora Installer's
  /// pages, in our colors.
  static func shows(_ phase: InstallerSessionPhase) -> Bool {
    switch phase {
    case .inspecting, .welcome, .preparingPlan, .planPrepared, .installing: true
    case .planReview(let plan, _), .awaitingInstall(let plan, _, _):
      OnePageInstallerView.usesSpaceScreen(plan)
    case .done(let completion): completion.nextAction == .verifyInstalledSystem
    default: false
    }
  }

  private static func plan(in phase: InstallerSessionPhase) -> PlanDisplay? {
    switch phase {
    case .planReview(let plan, _), .awaitingInstall(let plan, _, _), .planPrepared(let plan, _):
      plan
    default: nil
    }
  }

  var body: some View {
    GeometryReader { window in
      // A smaller window shows all of it, only smaller.
      let scale = min(
        1.4, window.size.width / Self.size.width, window.size.height / Self.size.height)
      HStack(spacing: 0) {
        disk.frame(width: 560, height: Self.size.height)
        Rectangle().fill(MiracleColor.line).frame(width: 1)
        words.padding(.leading, 39).frame(width: 469, height: Self.size.height, alignment: .topLeading)
      }
      .frame(width: Self.size.width, height: Self.size.height, alignment: .topLeading)
      .scaleEffect(scale)
      .position(x: window.size.width / 2, y: window.size.height / 2)
    }
    .foregroundStyle(MiracleColor.ink)
    .background(MiracleColor.ground)
    .task {
      guard example == nil else { return }
      await readiness.follow()
    }
    .onChange(of: session.phase, initial: true) { _, phase in
      if let new = Self.plan(in: phase) {
        if new != plan, !session.isBusy { dragged = nil }
        plan = new
      }
      // Nobody decided about this for MiracleOS yet, so it is not done quietly.
      if case .planReview = phase, session.encryptLinuxDisk { session.setEncryptLinuxDisk(false) }
    }
    .onChange(of: session.isBusy) { _, busy in
      if !busy { dragged = nil }
    }
    .onChange(of: session.prefetchState, initial: true) { _, state in
      if case .downloading(let completed, _, _) = state { speed.note(completed) }
    }
    .sheet(isPresented: $asksForSize) {
      if let plan {
        DiskSizePrompt(
          input: $sizeInput, targetName: "MiracleOS", minimumBytes: plan.minimumBytes,
          maximumBytes: plan.maximumBytes,
          onApply: {
            guard let chosen = sizeInput.apply() else { return }
            asksForSize = false
            session.setSizeEditing(false)
            choose(chosen)
          },
          onCancel: {
            sizeInput.cancel()
            asksForSize = false
            session.setSizeEditing(false)
          })
      }
    }
  }

  // MARK: The disk

  private var shownBytes: UInt64 {
    dragged ?? session.draftAllocationBytes ?? plan?.auroraBytes ?? 0
  }

  private var canChoose: Bool {
    if case .planReview(let plan, _) = session.phase { plan.isResizable } else { false }
  }

  private var disk: some View {
    ZStack(alignment: .topLeading) {
      MiracleRing(
        mode: ringMode, onDrag: drag, onDragEnd: letGo, onStep: step, spokenValue: spoken
      )
      .offset(x: 280 - MiracleRing.size / 2, y: 330 - MiracleRing.size / 2)
      MiracleStar().frame(width: 52, height: 52).offset(x: 254, y: 224)
      middle.frame(width: 260).offset(x: 150, y: 286)
      Group {
        if let careful {
          HStack(alignment: .top, spacing: 8) {
            MiracleGlyph(symbol: .careful, color: MiracleColor.careful)
            Text(careful).font(MiracleFont.words(14)).lineSpacing(3)
              .fixedSize(horizontal: false, vertical: true)
          }
          .frame(width: 440)
          .offset(x: 60, y: 602)
        }
      }
      legend.frame(width: 480, height: 24).offset(x: 40, y: 566)
    }
    .frame(width: 560, height: Self.size.height, alignment: .topLeading)
  }

  private var ringMode: MiracleRing.Mode {
    guard let plan else { return .looking }
    let shares = MiracleShares(plan: plan, miracleBytes: shownBytes)
    switch session.phase {
    case .installing(let progress): return .installing(shares, done: Self.done(progress))
    case .done: return .installing(shares, done: 1)
    case .planReview: return .choosing(shares, movable: plan.isResizable)
    default: return .choosing(shares, movable: false)
    }
  }

  /// Only steps that are finished count, and a little for the one under way:
  /// nobody knows how long that one takes, and we don't pretend to.
  static func done(_ progress: InstallProgressDisplay) -> Double {
    let steps = Double(max(1, progress.stepLabels.count))
    return min(1, (progress.stepFractions.reduce(0, +) + 0.15) / steps)
  }

  @ViewBuilder
  private var middle: some View {
    switch session.phase {
    case .installing(let progress):
      VStack(spacing: 0) {
        Text("\(min(progress.stepIndex + 1, progress.stepLabels.count)) of \(progress.stepLabels.count)")
          .font(MiracleFont.numbers(46)).frame(height: 58)
        Text("Installing MiracleOS").font(MiracleFont.words(16, strong: true)).frame(height: 24)
        TimelineView(.periodic(from: progress.startedAt, by: 15)) { context in
          Text(Self.elapsed(from: progress.startedAt, to: example?.now ?? context.date))
            .font(MiracleFont.words(14)).foregroundStyle(MiracleColor.quiet)
        }
        .padding(.top, 4)
      }
      .accessibilityElement(children: .combine)
    case .done:
      VStack(spacing: 0) {
        Text(MiracleChecks.gigabytes(shownBytes)).font(MiracleFont.numbers(46)).frame(height: 58)
        Text("for MiracleOS").font(MiracleFont.words(16, strong: true)).frame(height: 24)
      }
    default:
      if plan == nil {
        VStack(spacing: 4) {
          Text("Looking at the disk").font(MiracleFont.words(16, strong: true))
          Text("Nothing is changed").font(MiracleFont.words(14))
            .foregroundStyle(MiracleColor.quiet)
        }
        .padding(.top, 20)
      } else {
        VStack(spacing: 0) {
          Button(action: askForSize) {
            Text(MiracleChecks.gigabytes(shownBytes)).font(MiracleFont.numbers(46))
              .frame(height: 58).contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .disabled(!canChoose)
          .help(canChoose ? "Click to type a size" : "")
          Text("for MiracleOS").font(MiracleFont.words(16, strong: true)).frame(height: 24)
          Text(hint).font(MiracleFont.words(14)).foregroundStyle(MiracleColor.quiet)
            .padding(.top, 4)
        }
      }
    }
  }

  private var hint: String {
    guard let plan else { return "" }
    if canChoose { return "Drag the white dot" }
    return plan.allocationSource == .freeExtent ? "All of the free space" : "This is the size"
  }

  private static func elapsed(from start: Date, to now: Date) -> String {
    let minutes = Int(now.timeIntervalSince(start) / 60)
    return minutes < 1 ? "Just started" : minutes == 1 ? "For a minute" : "For \(minutes) minutes"
  }

  private var spoken: String {
    guard let plan else { return "Looking at the disk" }
    return "\(MiracleChecks.gigabytes(shownBytes)) for MiracleOS, "
      + "\(MiracleChecks.gigabytes(plan.macOSBytes(for: shownBytes))) for macOS"
  }

  private var legend: some View {
    HStack(spacing: 24) {
      if let plan {
        let shares = MiracleShares(plan: plan, miracleBytes: shownBytes)
        if plan.macOSFreeBeforeAllocationBytes == nil {
          // Without that number there is only one kind of macOS on the ring.
          name("macOS", MiracleColor.inUse)
        } else {
          name("macOS, in use", MiracleColor.inUse)
          name("macOS, free", MiracleColor.free)
        }
        if shares.other > 0.01 { name("Other", MiracleColor.other) }
        if shares.unused > 0.01 { name("Not used", MiracleColor.free.opacity(0.5)) }
        name("MiracleOS", MiracleColor.miracle)
      }
    }
    .accessibilityHidden(true)
  }

  private func name(_ text: String, _ color: Color) -> some View {
    HStack(spacing: 8) {
      Circle().fill(color).frame(width: 10, height: 10)
      Text(text).font(MiracleFont.words(14))
    }
    .fixedSize()
  }

  private var careful: String? {
    guard case .planReview(let plan, _) = session.phase else { return nil }
    if dragged == nil, let notice = session.allocationNotice { return notice }
    if plan.allocationSource == .macOSResize, let before = plan.macOSFreeBeforeAllocationBytes {
      let left = before - min(before, shownBytes)
      if left < PlanDisplay.recommendedMacOSFreeBytes {
        return "macOS keeps \(MiracleChecks.gigabytes(left)) free. "
          + "Its own updates like to have \(MiracleChecks.gigabytes(PlanDisplay.recommendedMacOSFreeBytes))."
      }
    }
    if let good = plan.recommendedAuroraBytes, shownBytes < good {
      return "This is enough to start with. For video work, \(MiracleChecks.gigabytes(good)) or more is better."
    }
    return nil
  }

  // MARK: Changing the size

  private func drag(to place: Double) {
    guard let plan, canChoose else { return }
    if !session.isEditingSize { session.setSizeEditing(true) }
    dragged = SpaceSplitCard.draggedAllocationBytes(fraction: place, in: plan)
  }

  private func letGo() {
    session.setSizeEditing(false)
    guard let dragged else { return }
    choose(dragged)
  }

  private func step(_ direction: Int) {
    guard let plan, canChoose else { return }
    choose(SpaceSplitCard.clamp(Double(shownBytes) + Double(direction) * 5_000_000_000, in: plan))
  }

  private func choose(_ bytes: UInt64) {
    guard let plan, bytes != plan.auroraBytes || session.draftAllocationBytes != nil else {
      dragged = nil
      return
    }
    dragged = bytes
    session.setAcknowledged(false)
    Task { await session.replan(auroraBytes: bytes) }
  }

  private func askForSize() {
    guard let plan, canChoose else { return }
    sizeInput.begin(bytes: shownBytes, minimum: plan.minimumBytes, maximum: plan.maximumBytes)
    session.setSizeEditing(true)
    asksForSize = true
  }

  // MARK: The words

  @ViewBuilder
  private var words: some View {
    switch session.phase {
    case .installing(let progress): installing(progress)
    case .done: ready
    default: choosing
    }
  }

  private func heading(_ title: String, _ text: String) -> some View {
    VStack(alignment: .leading, spacing: 5) {
      Text(title).font(MiracleFont.words(26, strong: true)).frame(height: 37)
        .accessibilityAddTraits(.isHeader)
      Text(text).font(MiracleFont.words(16)).lineSpacing(5)
        .foregroundStyle(MiracleColor.quiet)
        .fixedSize(horizontal: false, vertical: true)
    }
    .frame(width: 390, alignment: .topLeading)
    .offset(y: 56)
  }

  private var isLooking: Bool { plan == nil }

  private var choosing: some View {
    ZStack(alignment: .topLeading) {
      heading(
        "Two systems, one Mac",
        "macOS stays, with everything in it. You choose which one starts when you turn your Mac on."
      )
      VStack(spacing: 10) {
        ForEach(checks) { check in row(check) }
      }
      .offset(y: 176)
      Button(action: install) { Text(buttonText) }
        .buttonStyle(MiracleButton())
        .keyboardShortcut(.defaultAction)
        .disabled(!canInstall)
        .offset(y: 528)
      Text(underButton)
        .font(MiracleFont.words(14)).foregroundStyle(MiracleColor.quiet)
        .frame(width: 390, height: 22).offset(y: 596)
    }
    .frame(width: 390, alignment: .topLeading)
  }

  private var checks: [MiracleCheck] {
    [
      MiracleChecks.mac(
        checking: isLooking,
        experimental: example?.experimental ?? (!session.isSimulation && ExperimentalMac.thisMac)),
      MiracleChecks.backup(readiness.backup, now: example?.now ?? .now),
      MiracleChecks.power(readiness.power),
      MiracleChecks.download(prefetch, checking: isLooking, minutes: minutes),
    ]
  }

  private var prefetch: PayloadPrefetchState { example?.prefetch ?? session.prefetchState }

  private var minutes: Int? {
    if let example { return example.minutes }
    guard case .downloading(let completed, let total, _) = prefetch else { return nil }
    return speed.minutes(for: total - min(total, completed))
  }

  @ViewBuilder
  private func row(_ check: MiracleCheck) -> some View {
    let content = HStack(spacing: 16) {
      MiracleGlyph(symbol: check.symbol, color: Self.color(of: check.sign))
      VStack(alignment: .leading, spacing: 0) {
        Text(check.title).font(MiracleFont.words(15, strong: true)).frame(height: 21)
        Text(check.detail).font(MiracleFont.words(14)).foregroundStyle(MiracleColor.quiet)
          .frame(height: 20)
      }
      .lineLimit(1)
      Spacer(minLength: 0)
    }
    .padding(.horizontal, 18)
    .frame(width: 390, height: 66)
    .background(MiracleColor.row, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    .accessibilityElement(children: .combine)
    if check.action == .none {
      content
    } else {
      Button {
        act(check.action)
      } label: {
        content
      }
      .buttonStyle(.plain)
    }
  }

  private static func color(of sign: MiracleCheck.Sign) -> Color {
    switch sign {
    case .fine: MiracleColor.bright
    case .waiting: MiracleColor.quiet
    case .careful: MiracleColor.careful
    }
  }

  private func act(_ action: MiracleCheck.Action) {
    switch action {
    case .none: break
    case .openBackups:
      guard !session.isSimulation,
        let page = URL(string: "x-apple.systempreferences:com.apple.Time-Machine-Settings.extension")
      else { return }
      NSWorkspace.shared.open(page)
    case .tryDownloadAgain: session.retryPrefetch()
    case .useHotspot: session.approveMeteredPrefetch()
    }
  }

  private var canInstall: Bool {
    switch session.phase {
    case .planReview(let plan, _):
      if session.planNeedsCheck { return !session.isBusy && !session.isEditingSize }
      return !session.isBusy && !session.isEditingSize
        && session.canStartWithCurrentPrefetch(for: plan)
    case .awaitingInstall: return session.canStartInstallation
    default: return false
    }
  }

  private var buttonText: String {
    if isLooking { return "One moment" }
    if session.isBusy { return "Checking the size" }
    if session.planNeedsCheck { return "Check the size" }
    return "Install MiracleOS"
  }

  private var underButton: String {
    if case .awaitingInstall(_, let helper, _) = session.phase, !helper.isReady {
      return "A part of this app is missing. Download it again"
    }
    return "You can take it off again later"
  }

  private func install() {
    if session.planNeedsCheck {
      Task { await session.checkDraftAllocation() }
      return
    }
    if case .planReview = session.phase {
      session.setAcknowledged(true)
      session.approve()
    }
    if session.canStartInstallation { session.presentInstallCredentials() }
  }

  // MARK: While it installs

  private func installing(_ progress: InstallProgressDisplay) -> some View {
    ZStack(alignment: .topLeading) {
      heading(
        "It’s on its way",
        "Keep this Mac open and plugged in. At the end it tells you what comes next.")
      VStack(spacing: 10) {
        ForEach(Array(progress.stepLabels.enumerated()), id: \.offset) { index, label in
          step(label, index: index, progress: progress)
        }
      }
      .offset(y: 176)
      TimelineView(.periodic(from: progress.startedAt, by: 15)) { context in
        Text(
          progress.resizeNote(at: context.date)
            ?? (progress.degraded ? "It is still working, without news from the steps." : "")
        )
        .font(MiracleFont.words(14)).lineSpacing(3).foregroundStyle(MiracleColor.quiet)
        .fixedSize(horizontal: false, vertical: true)
        .frame(width: 390, alignment: .topLeading)
      }
      .offset(y: 176 + CGFloat(progress.stepLabels.count) * 64 + 8)
    }
    .frame(width: 390, alignment: .topLeading)
  }

  private func step(_ label: String, index: Int, progress: InstallProgressDisplay) -> some View {
    let done =
      index < progress.stepIndex
      || (progress.stepFractions.indices.contains(index) && progress.stepFractions[index] >= 1)
    let now = index == progress.stepIndex && !done
    return HStack(spacing: 16) {
      ZStack {
        if done {
          MiracleGlyph(symbol: .check, color: MiracleColor.bright)
        } else if now {
          MiracleTurning(still: calm || example != nil)
        } else {
          Circle().fill(MiracleColor.free).frame(width: 8, height: 8)
        }
      }
      .frame(width: 22, height: 22)
      VStack(alignment: .leading, spacing: 0) {
        Text(label).font(MiracleFont.words(15, strong: now))
          .foregroundStyle(done || now ? MiracleColor.ink : MiracleColor.quiet)
        if now, let detail = progress.statusDetail {
          Text(detail).font(MiracleFont.words(14)).foregroundStyle(MiracleColor.quiet)
        }
      }
      .lineLimit(1)
      Spacer(minLength: 0)
    }
    .padding(.horizontal, 18)
    .frame(width: 390, height: 54)
    .background(
      MiracleColor.row.opacity(now ? 1 : 0),
      in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    .accessibilityElement(children: .combine)
    .accessibilityValue(done ? "Done" : now ? "Now" : "Later")
  }

  // MARK: Done

  private var ready: some View {
    ZStack(alignment: .topLeading) {
      heading(
        "MiracleOS is ready",
        "Restart to begin with it. To go back to macOS, turn your Mac off, hold the power button "
          + "until you see the disks, and choose macOS.")
      if let wrong = session.restartMessage {
        Text(wrong).font(MiracleFont.words(14)).foregroundStyle(MiracleColor.careful)
          .frame(width: 390, alignment: .leading).offset(y: 470)
      }
      Button("Restart into MiracleOS") { _ = session.restartInstalledSystem() }
        .buttonStyle(MiracleButton())
        .keyboardShortcut(.defaultAction)
        .offset(y: 528)
      Button("Later") { NSApplication.shared.terminate(nil) }
        .buttonStyle(.plain)
        .font(MiracleFont.words(14)).foregroundStyle(MiracleColor.quiet)
        .frame(width: 390, height: 22).offset(y: 596)
    }
    .frame(width: 390, alignment: .topLeading)
  }
}

/// The one button that does it.
struct MiracleButton: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    Face(configuration: configuration)
  }

  private struct Face: View {
    let configuration: ButtonStyleConfiguration
    @Environment(\.isEnabled) private var isEnabled
    @State private var near = false

    var body: some View {
      configuration.label
        .font(MiracleFont.words(15, strong: true))
        .foregroundStyle(isEnabled ? MiracleColor.onBright : MiracleColor.quiet)
        .frame(width: 390, height: 56)
        .background(
          isEnabled ? MiracleColor.bright : MiracleColor.row,
          in: RoundedRectangle(cornerRadius: 12, style: .continuous)
        )
        .brightness(configuration.isPressed ? -0.06 : near && isEnabled ? 0.04 : 0)
        .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .onHover { near = $0 }
    }
  }
}

/// A part of a circle that goes round: this is the step under way.
private struct MiracleTurning: View {
  let still: Bool
  @State private var turned = false

  var body: some View {
    Circle()
      .trim(from: 0, to: 0.7)
      .stroke(MiracleColor.bright, style: StrokeStyle(lineWidth: 2, lineCap: .round))
      .frame(width: 16, height: 16)
      .rotationEffect(.degrees(turned ? 360 : 0))
      .onAppear {
        guard !still else { return }
        withAnimation(.linear(duration: 1.1).repeatForever(autoreverses: false)) { turned = true }
      }
      .accessibilityHidden(true)
  }
}
