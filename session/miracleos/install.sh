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
# GNOME stays as it is, and stays in the list at the login screen. The one file of
# GNOME's that changes is who starts its helper for notifications.
# =============================================================================
set -euo pipefail
from="$(cd "${1:?where is the repository?}" && pwd)"
here="${from}/session/miracleos"
gnome="${from}/session/gnome"
shell=/usr/share/aquarius-shell

# --- the desktop itself -------------------------------------------------------
rm -rf "${shell}"
install -d "${shell}"
# The new desktop, and the older parts of the repository that it still builds on.
cp -R "${from}/miracle.qml" "${from}/miracle" "${from}/services" "${from}/theme" "${from}/LICENSE" "${shell}/"
install -d "${shell}/components"
cp -R "${from}/components/search" "${from}/components/notifications" "${shell}/components/"
rm -rf "${shell}/miracle/art/source"
install -m 755 "${here}/miracleos-desktop" "${gnome}/miracleos-settings" /usr/bin/
install -Dm644 "${gnome}/applications/miracleos-settings.desktop" /usr/share/applications/miracleos-settings.desktop
# GNOME has Settings of its own.
printf 'OnlyShowIn=MiracleOS;\n' >> /usr/share/applications/miracleos-settings.desktop
install -Dm644 -t /usr/share/fonts/figtree "${from}"/miracle/art/fonts/Figtree-*.ttf
fc-cache /usr/share/fonts/figtree

# --- the session ----------------------------------------------------------------
install -m 755 "${here}/miracleos-session" "${here}/miracleos-rescue" "${here}/miracleos-notifications" /usr/libexec/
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

# The operating system greets a new person with a window of its own. Our first
# start does that here.
greeting=/etc/xdg/autostart/aquarius-welcome-firstrun.desktop
if [ -e "${greeting}" ] && ! grep -q '^NotShowIn=' "${greeting}"; then
    sed -i '/^\[Desktop Entry\]/a NotShowIn=MiracleOS;' "${greeting}"
fi

find "${shell}" /usr/share/gnome-shell/extensions/aquarius-engine@* -type f -exec chmod a+r {} +
find "${shell}" /usr/share/gnome-shell/extensions/aquarius-engine@* -type d -exec chmod a+rx {} +
echo "The MiracleOS desktop is in the image."
