#!/usr/bin/env bash
# =============================================================================
# make-bundle.sh — put everything a Mac is missing into one ordinary folder
# =============================================================================
# Runs INSIDE the Mac image, on GitHub's machines (see Containerfile).
#
# AquariusOS cannot be added to while it is running, and nothing about a trial
# should change it anyway. So instead of installing Quickshell, we work out which
# files it needs that the image does not already have, and put them in a folder
# that can sit in somebody's home. Deleting the folder removes the trial.
#
# It stops if adding Qt would CHANGE a package the image already has: the folder
# would then mix two versions of the same library, which crashes in ways that
# are very hard to read.
# =============================================================================
set -euo pipefail

OUT=/var/tmp/bundle/usr
mkdir -p "${OUT}"

rpm -qa | LC_ALL=C sort > /var/tmp/before.txt
dnf install -y --setopt=install_weak_deps=False \
    qt6-qtbase qt6-qtbase-gui qt6-qtdeclarative qt6-qtwayland qt6-qtsvg jemalloc
rpm -qa | LC_ALL=C sort > /var/tmp/after.txt

if [ -n "$(LC_ALL=C comm -23 /var/tmp/before.txt /var/tmp/after.txt)" ]; then
    echo "AQUARIUS ERROR: installing Qt changed packages the image already has:" >&2
    LC_ALL=C comm -23 /var/tmp/before.txt /var/tmp/after.txt >&2
    echo "The image is older than Fedora's packages. Rebuild the Mac image first." >&2
    exit 1
fi

LC_ALL=C comm -13 /var/tmp/before.txt /var/tmp/after.txt > /var/tmp/added.txt
echo "Packages the image does not have:"
sed 's/^/  /' /var/tmp/added.txt

if [ -s /var/tmp/added.txt ]; then
    # Only files under /usr/lib64 matter: libraries, plugins and QML modules.
    xargs -r rpm -ql < /var/tmp/added.txt | grep '^/usr/lib64/' | LC_ALL=C sort -u \
        | while IFS= read -r file; do
            if [ -d "${file}" ] && [ ! -L "${file}" ]; then continue; fi
            if [ -e "${file}" ] || [ -L "${file}" ]; then
                install -d "/var/tmp/bundle$(dirname "${file}")"
                cp -a "${file}" "/var/tmp/bundle${file}"
            fi
        done
fi
cp -a /var/tmp/stage/. /var/tmp/bundle/
cp /var/tmp/added.txt /var/tmp/bundle/PACKAGES.txt
install -m 755 /var/tmp/qs-from-folder /var/tmp/bundle/qs-from-folder
du -sh /var/tmp/bundle
