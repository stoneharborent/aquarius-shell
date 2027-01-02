#!/usr/bin/env bash
# =============================================================================
# install.sh: puts the MiracleOS desktop into an operating system image
# =============================================================================
#     install.sh FOLDER_OF_THIS_REPOSITORY
#
# For whoever builds the image (aquarius-os, build_files/89-mac-desktop.sh) and for
# the check that starts it (harness/mac-engine/installed.sh). Not for a computer
# that is running. Quickshell and Qt have to be there already.
#
# GNOME stays as it is, and stays in the list at the login screen. Two files of
# GNOME's change: who starts its helper for notifications, and who is asked to show a
# file in its folder. Both still do in GNOME what they always did.
# =============================================================================
set -euo pipefail
from="$(cd "${1:?where is the repository?}" && pwd)"
here="${from}/session/miracleos"
gnome="${from}/session/gnome"
shell=/usr/share/aquarius-shell

# --- the desktop itself -------------------------------------------------------
rm -rf "${shell}"
install -d "${shell}"
# The new desktop with its apps, and the older parts of the repository that it still
# builds on.
cp -R "${from}/miracle.qml" "${from}/miracle" "${from}/files.qml" "${from}/apps" "${from}/services" "${from}/theme" "${from}/LICENSE" "${shell}/"
install -d "${shell}/components"
cp -R "${from}/components/search" "${from}/components/notifications" "${shell}/components/"
rm -rf "${shell}/miracle/art/source"
install -m 755 "${here}/miracleos-desktop" "${gnome}/miracleos-settings" "${gnome}/miracleos-files" /usr/bin/
# GNOME has Settings and Files of its own.
for app in miracleos-settings miracleos-files; do
    install -Dm644 -t /usr/share/applications "${gnome}/applications/${app}.desktop"
    printf 'OnlyShowIn=MiracleOS;\n' >> "/usr/share/applications/${app}.desktop"
done
install -Dm644 -t /usr/share/applications "${here}/miracleos-mimeapps.list"
# Our browser is made from the Firefox of this image, and again with every new one.
firefox=/usr/lib64/firefox
if [ -x "${firefox}/firefox" ]; then
    "${from}/apps/browser/app/make.sh" "${firefox}" /usr/lib/miracleos-browser "${shell}/apps/browser"
    install -m 755 "${gnome}/miracleos-browser" /usr/bin/
    install -Dm644 -t /usr/share/applications "${gnome}/applications/miracleos-browser.desktop"
    sed -i 's/^\[Desktop Entry\]$/&\nOnlyShowIn=MiracleOS;/' /usr/share/applications/miracleos-browser.desktop
fi
install -Dm644 -t /usr/share/fonts/figtree "${from}"/miracle/art/fonts/Figtree-*.ttf
fc-cache /usr/share/fonts/figtree

# --- the session ----------------------------------------------------------------
install -m 755 "${here}/miracleos-session" "${here}/miracleos-rescue" "${here}/miracleos-notifications" "${here}/miracleos-file-manager" /usr/libexec/
install -Dm644 -t /usr/share/wayland-sessions "${here}/miracleos.desktop"
install -Dm644 -t /usr/share/gnome-session/sessions "${here}/miracleos.session"
install -Dm644 -t /usr/lib/systemd/user "${here}/miracleos-desktop.service" "${here}/miracleos-rescue.service"
install -Dm644 -t /usr/lib/systemd/user/gnome-session@miracleos.target.d "${here}/miracleos.session.conf"
install -d /usr/share/gnome-shell/modes /usr/share/gnome-shell/extensions
cp "${gnome}"/gnome-shell/modes/aquarius.json /usr/share/gnome-shell/modes/
cp -R "${gnome}"/gnome-shell/extensions/aquarius-engine@* /usr/share/gnome-shell/extensions/

# --- its own settings -----------------------------------------------------------
install -Dm644 "${here}/dconf/profile" /etc/dconf/profile/miracleos
install -Dm644 "${here}/dconf/defaults" /etc/dconf/db/miracleos.d/00-miracleos
dconf update

# --- who answers the apps -------------------------------------------------------
install -Dm644 -t /usr/share/xdg-desktop-portal "${here}/miracleos-portals.conf"
install -Dm644 -t /usr/share/xdg-desktop-portal/portals "${gnome}/xdg-desktop-portal/portals/miracleos.portal"
helper=/usr/share/dbus-1/services/org.gnome.Shell.Notifications.service
grep -qx 'Exec=/usr/bin/gjs -m /usr/share/gnome-shell/org.gnome.Shell.Notifications' "${helper}" \
    || { echo "GNOME starts its helper for notifications in another way now: ${helper}" >&2; exit 1; }
sed -i 's|^Exec=.*|Exec=/usr/libexec/miracleos-notifications|' "${helper}"
# "Show in folder" in other apps. What GNOME does then stays behind our own.
manager=/usr/share/dbus-1/services/org.freedesktop.FileManager1.service
if ! grep -q '^Exec=/' "${manager}" || grep -q '^SystemdService=' "${manager}"; then
    echo "GNOME shows files in their folders in another way now: ${manager}" >&2; exit 1
fi
grep -q '^Exec=/usr/libexec/miracleos-file-manager ' "${manager}" || sed -i 's|^Exec=|&/usr/libexec/miracleos-file-manager |' "${manager}"

# The operating system greets a new person with a window of its own. Our first
# start does that here.
greeting=/etc/xdg/autostart/aquarius-welcome-firstrun.desktop
if [ -e "${greeting}" ] && ! grep -q '^NotShowIn=' "${greeting}"; then
    sed -i '/^\[Desktop Entry\]/a NotShowIn=MiracleOS;' "${greeting}"
fi

find "${shell}" /usr/share/gnome-shell/extensions/aquarius-engine@* -type f -exec chmod a+r {} +
find "${shell}" /usr/share/gnome-shell/extensions/aquarius-engine@* -type d -exec chmod a+rx {} +
echo "The MiracleOS desktop is in the image."
