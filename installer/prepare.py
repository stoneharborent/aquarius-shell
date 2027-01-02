#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: MIT
"""Turns a fresh copy of Aurora Installer into MiracleOS Installer.

    prepare.py AURORA_INSTALLER/macOS

Our own files (overlay/) go in next to Aurora's, and the few places where the
app has to know about them are changed here, one by one. Every change names the
exact line that it replaces. If Aurora changes that line, this stops, so that a
newer version can never be half changed.
"""
import pathlib
import re
import shutil
import sys

HERE = pathlib.Path(__file__).resolve().parent
APP = "Sources/AuroraAppleInstallerApp"
CORE = "Sources/AuroraInstallerUXCore"
TRUST = "Sources/AuroraAppleInstaller"


class Changed(Exception):
    pass


def swap(root, name, old, new, times=1):
    path = root / name
    text = path.read_text()
    found = text.count(old)
    if found != times:
        raise Changed(f"{name}: expected {times} of these, and there are {found}:\n{old}")
    path.write_text(text.replace(old, new))


def changes(root):
    # A build of its own, next to Aurora's and Omarchy's.
    swap(root, "Package.swift",
         '''  ? [.define("AURORA_FLAVOUR_OMARCHY")] : []''',
         '''  ? [.define("AURORA_FLAVOUR_OMARCHY")]
  : ProcessInfo.processInfo.environment["AURORA_FLAVOUR"] == "miracle"
    ? [.define("AURORA_FLAVOUR_MIRACLE")] : []''')
    flavour = f"{APP}/Flavour/InstallerFlavour.swift"
    swap(root, flavour, "    case aurora\n    case omarchy\n",
         "    case aurora\n    case omarchy\n    case miracle\n")
    swap(root, flavour, "      .omarchy\n    #else",
         "      .omarchy\n    #elseif AURORA_FLAVOUR_MIRACLE\n      .miracle\n    #else")
    swap(root, flavour, "    case .omarchy: .omarchy\n",
         "    case .omarchy: .omarchy\n    case .miracle: .miracle\n")

    # The system it installs.
    swap(root, f"{TRUST}/Distributions/DistributionRegistry.swift",
         "    .fedora, .arch, .nixos, .debian, .ubuntu, .omarchy,\n",
         "    .fedora, .arch, .nixos, .debian, .ubuntu, .omarchy, .miracleos,\n")
    swap(root, f"{TRUST}/Distributions/DistributionDescriptor.swift",
         '''  public var startupName: String { "Aurora " + shortTitle }''',
         '''  public var startupName: String {
    distribution == .miracleos ? shortTitle : "Aurora " + shortTitle
  }''')

    # Our window for the moments that it draws. The rest stays Aurora's.
    swap(root, f"{APP}/OnePage/OnePageInstallerView.swift",
         "    Group {\n      if let account = session.recoveryAccount, "
         "let target = account.target {\n",
         "    Group {\n      if flavour.id == .miracle, session.recoveryAccount == nil,\n"
         "        MiracleInstallerView.shows(session.phase)\n      {\n"
         "        MiracleInstallerView(session: session)\n"
         "      } else if let account = session.recoveryAccount, "
         "let target = account.target {\n")

    # One system means there is nothing to choose first.
    app = f"{APP}/AuroraAppleInstallerApp.swift"
    swap(root, app, "@State private var choosingSystem = true",
         "@State private var choosingSystem = InstallerFlavour.current.opensOnChooser")
    text = (root / app).read_text()
    text, count = re.subn(r"(?m)^( +)choosingSystem = true$",
                          r"\1choosingSystem = InstallerFlavour.current.opensOnChooser", text)
    if count != 4:
        raise Changed(f"{app}: expected 4 ways back to the first page, and there are {count}")
    (root / app).write_text(text)

    # The size and the darkness of the window.
    swap(root, app, "window.setContentSize(NSSize(width: 840, height: compact ? 580 : 680))",
         "window.setContentSize(\n            compact\n"
         "              ? InstallerFlavour.current.minimumWindowSize\n"
         "              : InstallerFlavour.current.windowSize)")
    swap(root, app, "    .defaultSize(width: 840, height: 680)\n",
         "    .defaultSize(InstallerFlavour.current.windowSize)\n")
    swap(root, app, "  private var previewColorScheme: ColorScheme? {\n",
         "  private var previewColorScheme: ColorScheme? {\n"
         "    if let fixed = InstallerFlavour.current.fixedColorScheme { return fixed }\n")
    swap(root, f"{APP}/InstallerWindowChrome.swift",
         "    frame(minWidth: 800, maxWidth: .infinity, minHeight: 580, maxHeight: .infinity)\n",
         "    frame(\n"
         "      minWidth: InstallerFlavour.current.minimumWindowSize.width, maxWidth: .infinity,\n"
         "      minHeight: InstallerFlavour.current.minimumWindowSize.height, "
         "maxHeight: .infinity)\n")
    swap(root, f"{APP}/SimulationDashboard.swift",
         "      .preferredColorScheme(controls.appearance.colorScheme)\n",
         "      .preferredColorScheme(\n"
         "        InstallerFlavour.current.fixedColorScheme ?? controls.appearance.colorScheme)\n")

    # Aurora's pages in our letters, a size up: Figtree draws smaller.
    theme = f"{APP}/InstallerTheme.swift"
    for name, was, font, size in (
            ("title", "Font.title.weight(.semibold)", "SemiBold", 24),
            ("sheetTitle", "Font.title3.weight(.semibold)", "SemiBold", 16),
            ("heading", "Font.headline", "SemiBold", 14),
            ("label", "Font.body.weight(.medium)", "Medium", 14),
            ("sectionLabel", "Font.subheadline.weight(.semibold)", "SemiBold", 12),
            ("body", "Font.body", "Regular", 14),
            ("detail", "Font.callout", "Regular", 13),
            ("caption", "Font.subheadline", "Regular", 12),
            ("control", "Font.body", "Medium", 14)):
        swap(root, theme, f"  static let {name} = {was}\n",
             f'  static let {name} = Font.custom("Figtree-{font}", size: {size})\n')

    # `--render-flow=` takes pictures. In our app, of our window.
    swap(root, app, "          await FlowRenderer.run(directory: directory)\n",
         "          if InstallerFlavour.current.id == .miracle {\n"
         "            await MiraclePictures.run(directory: directory)\n"
         "          } else {\n"
         "            await FlowRenderer.run(directory: directory)\n"
         "          }\n")

    # Aurora's people ask whether they may have a short report about each
    # installation. That question is theirs, so our app doesn't ask or send it.
    swap(root, f"{APP}/LiveInstallerEnvironment.swift",
         "  func installStatsFacts() -> InstallStatsFacts? {\n",
         "  func installStatsFacts() -> InstallStatsFacts? {\n"
         "    if InstallerFlavour.current.id == .miracle { return nil }\n")
    swap(root, f"{APP}/InstallStatsSender.swift",
         "    for attempt in 0..<3 {\n",
         "    if InstallerFlavour.current.id == .miracle { return false }\n"
         "    for attempt in 0..<3 {\n")
    path = root / f"{CORE}/InstallerSimulation.swift"
    text = path.read_text()
    text, count = re.subn(
        r"(    public func installStatsFacts\(\) -> InstallStatsFacts\? \{).*?\n    \}\n",
        r"\1 nil }\n", text, count=1, flags=re.S)
    if count != 1:
        raise Changed("InstallerSimulation.swift: installStatsFacts has moved")
    path.write_text(text)

    # The pretend disk says how full macOS is, as a real one does.
    swap(root, f"{CORE}/InstallerSimulation.swift",
         "          fixedMacOSBytes: scenario == .freeSpace ? 100_000_000_000 : nil))\n",
         "          fixedMacOSBytes: scenario == .freeSpace ? 100_000_000_000 : nil,\n"
         "          macOSFreeBeforeAllocationBytes: scenario == .freeSpace ? nil "
         ": 738_000_000_000))\n")


# Names that are not about the system that gets installed.
OURS = re.compile(r"\bAurora\b(?! (?:Silicon|Fedora|Alarm|Developer|Linux))")
LITERAL = re.compile(r'"(?:[^"\\]|\\.)*"')
KEEP = ("TrademarkNotice.swift", "InstallerFlavour.swift", "MiracleFlavour.swift",
        "PlainLanguageInstallStats.swift")


def names(root):
    """The texts in the windows say MiracleOS. Everything below them (file
    names, identifiers, what the engine calls things) stays as it is."""
    count = 0
    for folder in (CORE, APP):
        for path in sorted((root / folder).rglob("*.swift")):
            if path.name in KEEP or "Omarchy" in str(path.relative_to(root)):
                continue
            lines = path.read_text().split("\n")
            for at, line in enumerate(lines):
                if line.lstrip().startswith("//"):
                    continue
                lines[at] = LITERAL.sub(lambda m: OURS.sub("MiracleOS", m.group()), line)
                count += lines[at] != line
            path.write_text("\n".join(lines))
    if count < 60:
        raise Changed(f"only {count} texts were about Aurora; there should be about a hundred")
    return count


def main():
    root = pathlib.Path(sys.argv[1]).resolve()
    if not (root / "Package.swift").is_file():
        sys.exit(f"{root} is not the macOS folder of Aurora Installer")
    if (root / f"{APP}/Flavours/Miracle").exists():
        sys.exit(f"{root} was prepared before. Start from a fresh copy.")
    try:
        changes(root)
        count = names(root)
    except Changed as error:
        sys.exit(f"Aurora Installer has changed here:\n{error}")
    shutil.copytree(HERE / "overlay", root, dirs_exist_ok=True)
    print(f"MiracleOS Installer: ready to build. {count} lines say MiracleOS now.")


if __name__ == "__main__":
    main()
