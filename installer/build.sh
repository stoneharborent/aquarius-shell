#!/bin/bash
# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: MIT
# =============================================================================
# Builds MiracleOS Installer to look at: build.sh [OUTPUT_FOLDER]
# =============================================================================
# The app this makes only pretends. It has test data instead of a disk, it asks
# for no password that it could use, and there is no package in it to install.
# Needs a Mac with Xcode 26. Nothing outside OUTPUT_FOLDER is changed.
# =============================================================================
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd -P)"
output="${1:-${here}/build}"
# shellcheck source=installer/upstream.env
. "${here}/upstream.env"
mkdir -p "${output}"
output="$(cd "${output}" && pwd -P)"
work="${output}/aurora-installer"
app="${output}/MiracleOS Installer.app"

echo "== Aurora Installer, ${UPSTREAM_COMMIT}"
rm -rf "${work}" "${app}"
git init -q "${work}"
git -C "${work}" fetch -q --depth 1 "${UPSTREAM_URL}" "${UPSTREAM_COMMIT}"
git -C "${work}" checkout -q FETCH_HEAD
test "$(git -C "${work}" rev-parse HEAD)" = "${UPSTREAM_COMMIT}"
python3 "${here}/prepare.py" "${work}/macOS"

echo "== Building"
export AURORA_FLAVOUR=miracle
root="${work}/macOS"
( cd "${root}" && xcrun swift build --configuration debug --product AuroraAppleInstallerApp )
binary="$(cd "${root}" && xcrun swift build --configuration debug --show-bin-path)/AuroraAppleInstallerApp"

echo "== Putting the app together"
resources="${app}/Contents/Resources"
mkdir -p "${app}/Contents/MacOS" "${resources}/Fonts"
cp "${binary}" "${app}/Contents/MacOS/MiracleOSInstallerPreview"
cp "${root}/Resources/"*.png "${here}/art/MiracleLogo.png" "${resources}/"
cp "${root}/Design/Assets/MacBookPowerButton.png" "${root}/Design/Assets/MacDesktopPowerButton.png" "${resources}/"
cp -R "${root}/Resources/BrandSources" "${root}/Resources/DistributionLogos" "${resources}/"
cp "${here}/../miracle/art/fonts/"* "${resources}/Fonts/"
cp "${work}/LICENSE" "${resources}/Aurora-Installer-LICENSE.txt"
icons="${output}/MiracleOS.iconset"
rm -rf "${icons}"; mkdir -p "${icons}"
for size in 16 32 128 256 512; do
    sips -z "${size}" "${size}" "${here}/art/icon.png" --out "${icons}/icon_${size}x${size}.png" > /dev/null
    sips -z $((size * 2)) $((size * 2)) "${here}/art/icon.png" --out "${icons}/icon_${size}x${size}@2x.png" > /dev/null
done
iconutil --convert icns --output "${resources}/MiracleOSInstaller.icns" "${icons}"
cat > "${app}/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.stoneharbor.miracleos.installer.preview</string>
<key>CFBundleExecutable</key><string>MiracleOSInstallerPreview</string>
<key>CFBundleName</key><string>MiracleOS Installer</string>
<key>CFBundleDisplayName</key><string>MiracleOS Installer</string>
<key>CFBundleIconFile</key><string>MiracleOSInstaller</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>0.1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>15.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>ATSApplicationFontsPath</key><string>Fonts</string>
<key>AuroraPreviewOnly</key><true/>
</dict></plist>
PLIST
codesign --force --sign - --timestamp=none "${app}"
codesign --verify --deep --strict "${app}"
echo "== Ready: ${app}"
