// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: MIT
import AuroraInstallerUXCore
import SwiftUI

enum MiracleColor {
  private static func hex(_ value: UInt32) -> Color {
    Color(
      .sRGB, red: Double((value >> 16) & 0xFF) / 255, green: Double((value >> 8) & 0xFF) / 255,
      blue: Double(value & 0xFF) / 255)
  }
  static let ground = hex(0x18222A)
  static let ink = hex(0xEAF1F4)
  static let quiet = hex(0xA9BAC4)
  static let inUse = hex(0x8FA3AF)
  static let free = hex(0x46565F)
  static let other = hex(0x6B7C86)
  static let miracle = hex(0x19B5A5)
  static let bright = hex(0x5AD5C7)
  static let onBright = hex(0x14212A)
  static let careful = hex(0xFF8650)
  static let knob = hex(0xF4FAFC)
  static let row = hex(0xEAF4F8).opacity(0.07)
  static let line = hex(0xEAF4F8).opacity(0.12)
}

/// Figtree for words, Saira for numbers. The app brings both along.
enum MiracleFont {
  static func words(_ size: CGFloat, strong: Bool = false) -> Font {
    .custom(strong ? "Figtree-SemiBold" : "Figtree-Regular", fixedSize: size)
  }
  static func numbers(_ size: CGFloat) -> Font {
    .custom("SairaRoman-Regular", fixedSize: size).monospacedDigit()
  }
}

/// The wide star. The right half is the accent color.
struct MiracleStar: View {
  var body: some View {
    Canvas { context, size in
      let scale = min(size.width, size.height) / 100
      func half(_ edge: CGFloat, _ way: CGFloat) -> Path {
        var path = Path()
        func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
          CGPoint(x: (edge - way * x) * scale, y: y * scale)
        }
        path.move(to: at(0, 4))
        path.addCurve(to: at(35, 50), control1: at(7, 31.6), control2: at(14, 40.8))
        path.addCurve(to: at(0, 96), control1: at(14, 59.2), control2: at(7, 68.4))
        path.closeSubpath()
        return path
      }
      context.fill(half(47, 1), with: .color(MiracleColor.ink))
      context.fill(half(53, -1), with: .color(MiracleColor.miracle))
    }
    .accessibilityHidden(true)
  }
}

/// How the disk is shared, in parts of the whole ring.
struct MiracleShares: Equatable {
  var inUse: Double
  var free: Double
  var other: Double
  var unused: Double
  var miracle: Double

  init(plan: PlanDisplay, miracleBytes: UInt64) {
    let total = Double(max(1, plan.diskTotalBytes))
    let macOS = Double(plan.macOSBytes(for: miracleBytes))
    let before = plan.macOSFreeBeforeAllocationBytes.map(Double.init) ?? 0
    // What is in use stays in use, whatever the size of MiracleOS.
    let taken = plan.allocationSource == .macOSResize ? Double(miracleBytes) : 0
    let left = min(macOS, max(0, before - taken))
    inUse = (macOS - left) / total
    free = left / total
    other = Double(plan.otherAllocatedBytes(for: miracleBytes)) / total
    unused = Double(plan.unallocatedBytes(for: miracleBytes)) / total
    miracle = Double(miracleBytes) / total
  }
}

/// Part of the ring, between two places on it. 0 is at the top, clockwise.
struct MiracleArc: Shape {
  var from: Double
  var to: Double
  static let radius: CGFloat = 186
  static let width: CGFloat = 30
  /// The gap between two parts, half of it on each side.
  static let gap = 1.0 / 120

  var animatableData: AnimatablePair<Double, Double> {
    get { AnimatablePair(from, to) }
    set {
      from = newValue.first
      to = newValue.second
    }
  }

  func path(in rect: CGRect) -> Path {
    var path = Path()
    guard to > from else { return path }
    path.addArc(
      center: CGPoint(x: rect.midX, y: rect.midY), radius: Self.radius,
      startAngle: .degrees(from * 360 - 90), endAngle: .degrees(to * 360 - 90), clockwise: false)
    return path
  }
}

/// Where a finger or a pointer may take hold of the ring.
private struct MiracleRingHold: Shape {
  func path(in rect: CGRect) -> Path {
    Path { path in
      let center = CGPoint(x: rect.midX, y: rect.midY)
      path.addEllipse(
        in: CGRect(x: center.x - 215, y: center.y - 215, width: 430, height: 430))
      path.addEllipse(
        in: CGRect(x: center.x - 158, y: center.y - 158, width: 316, height: 316))
    }
  }
}

struct MiracleRing: View {
  enum Mode: Equatable {
    /// Nothing is known about the disk yet.
    case looking
    case choosing(MiracleShares, movable: Bool)
    /// `done` is the part of MiracleOS's share that is finished.
    case installing(MiracleShares, done: Double)
  }

  let mode: Mode
  /// The place on the ring where MiracleOS begins, while it is dragged.
  var onDrag: (Double) -> Void = { _ in }
  var onDragEnd: () -> Void = {}
  /// More or less, for the arrow keys.
  var onStep: (Int) -> Void = { _ in }
  var spokenValue = ""

  @State private var last: Double?
  @FocusState private var focused: Bool

  static let size: CGFloat = 440

  var body: some View {
    ZStack {
      ticks
      switch mode {
      case .looking:
        part(0, 1, MiracleColor.free.opacity(0.45), whole: true)
      case .choosing(let shares, let movable):
        parts(shares)
        if movable { knob(at: 1 - shares.miracle) }
      case .installing(let shares, let done):
        parts(shares, miracle: 0.28)
        let begin = 1 - shares.miracle + MiracleArc.gap / 2
        let end = 1 - MiracleArc.gap / 2
        MiracleArc(from: begin, to: begin + (end - begin) * min(1, max(0, done)))
          .stroke(MiracleColor.miracle, style: StrokeStyle(lineWidth: MiracleArc.width))
          .animation(.timingCurve(0.25, 0.1, 0.1, 1, duration: 0.52), value: done)
      }
    }
    .frame(width: Self.size, height: Self.size)
    .contentShape(MiracleRingHold(), eoFill: true)
    .gesture(drag, isEnabled: isMovable)
    .focusable(isMovable, interactions: .activate)
    .focused($focused)
    .focusEffectDisabled()
    .onMoveCommand { direction in
      guard isMovable else { return }
      switch direction {
      case .up, .right: onStep(1)
      case .down, .left: onStep(-1)
      default: break
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Space for MiracleOS")
    .accessibilityValue(spokenValue)
    .accessibilityAdjustableAction { direction in
      guard isMovable else { return }
      switch direction {
      case .increment: onStep(1)
      case .decrement: onStep(-1)
      default: break
      }
    }
  }

  private var isMovable: Bool {
    if case .choosing(_, let movable) = mode { movable } else { false }
  }

  @ViewBuilder
  private func parts(_ shares: MiracleShares, miracle: Double = 1) -> some View {
    let free = shares.inUse + shares.free
    let other = free + shares.other
    part(0, shares.inUse, MiracleColor.inUse)
    part(shares.inUse, free, MiracleColor.free)
    part(free, other, MiracleColor.other)
    part(other, other + shares.unused, MiracleColor.free.opacity(0.5))
    part(1 - shares.miracle, 1, MiracleColor.miracle.opacity(miracle))
  }

  private func part(_ from: Double, _ to: Double, _ color: Color, whole: Bool = false) -> some View {
    let gap = whole ? 0 : MiracleArc.gap / 2
    return MiracleArc(from: from + gap, to: to - gap)
      .stroke(color, style: StrokeStyle(lineWidth: MiracleArc.width))
  }

  private var ticks: some View {
    Canvas { context, size in
      let center = CGPoint(x: size.width / 2, y: size.height / 2)
      var path = Path()
      for tick in 0..<72 {
        let angle = Double(tick) / 72 * 2 * .pi
        let far: CGFloat = 154
        let near: CGFloat = far - (tick % 6 == 0 ? 12 : 6)
        path.move(
          to: CGPoint(x: center.x + sin(angle) * near, y: center.y - cos(angle) * near))
        path.addLine(
          to: CGPoint(x: center.x + sin(angle) * far, y: center.y - cos(angle) * far))
      }
      context.stroke(path, with: .color(MiracleColor.bright.opacity(0.45)), lineWidth: 1)
    }
  }

  private func knob(at place: Double) -> some View {
    let angle = place * 2 * .pi
    return ZStack {
      Circle().fill(MiracleColor.knob)
      Path { path in
        path.move(to: CGPoint(x: 16, y: 16))
        path.addLine(to: CGPoint(x: 11, y: 21))
        path.addLine(to: CGPoint(x: 16, y: 26))
        path.move(to: CGPoint(x: 26, y: 16))
        path.addLine(to: CGPoint(x: 31, y: 21))
        path.addLine(to: CGPoint(x: 26, y: 26))
      }
      .stroke(
        MiracleColor.ground, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
    }
    .frame(width: 42, height: 42)
    .overlay(
      Circle().stroke(MiracleColor.bright, lineWidth: 3).padding(-5).opacity(focused ? 1 : 0))
    .offset(x: sin(angle) * MiracleArc.radius, y: -cos(angle) * MiracleArc.radius)
  }

  private var drag: some Gesture {
    DragGesture(minimumDistance: 0, coordinateSpace: .local)
      .onChanged { value in
        let place = Self.place(of: value.location)
        // Over the top the ring starts again. Without this, one step too far
        // would jump from nearly nothing to everything.
        if let last, abs(place - last) > 0.4 { return }
        last = place
        focused = true
        onDrag(place)
      }
      .onEnded { _ in
        last = nil
        onDragEnd()
      }
  }

  static func place(of point: CGPoint) -> Double {
    let angle = atan2(point.x - size / 2, size / 2 - point.y) / (2 * .pi)
    return angle < 0 ? angle + 1 : angle
  }
}

/// The small drawings in front of the checks.
enum MiracleSymbol: Equatable {
  case check, disk, battery, download, careful

  var path: Path {
    Path { path in
      func line(_ points: (CGFloat, CGFloat)...) {
        guard let first = points.first else { return }
        path.move(to: CGPoint(x: first.0, y: first.1))
        for point in points.dropFirst() { path.addLine(to: CGPoint(x: point.0, y: point.1)) }
      }
      func box(_ x: CGFloat, _ y: CGFloat, _ width: CGFloat, _ height: CGFloat, _ round: CGFloat) {
        path.addRoundedRect(
          in: CGRect(x: x, y: y, width: width, height: height),
          cornerSize: CGSize(width: round, height: round))
      }
      switch self {
      case .check: line((5, 12.5), (9.5, 17), (19, 7.5))
      case .disk:
        box(4, 6, 16, 12, 3)
        line((7.5, 14.5), (12.5, 14.5))
        line((16.5, 14.5), (16.51, 14.5))
      case .battery:
        box(2.5, 8, 16, 8, 2)
        line((21, 11), (21, 13))
        line((5.5, 11), (5.5, 13))
        line((8.5, 11), (8.5, 13))
        line((11.5, 11), (11.5, 13))
      case .download:
        line((12, 4), (12, 15))
        line((7.5, 11), (12, 15.5), (16.5, 11))
        line((5, 20), (19, 20))
      case .careful:
        path.addEllipse(in: CGRect(x: 3.5, y: 3.5, width: 17, height: 17))
        line((12, 8), (12, 12.5))
        line((12, 16), (12.01, 16))
      }
    }
  }
}

struct MiracleGlyph: View {
  let symbol: MiracleSymbol
  let color: Color
  var body: some View {
    symbol.path
      .stroke(color, style: StrokeStyle(lineWidth: 1.8, lineCap: .round, lineJoin: .round))
      .frame(width: 24, height: 24)
      .scaleEffect(22.0 / 24)
      .frame(width: 22, height: 22)
      .accessibilityHidden(true)
  }
}
