#!/usr/bin/env bash
# look.sh: what the finished Mac image already holds that the voice agent can use.
# Runs inside the image. It only reads.
set -u
part() { echo; echo "== $*"; }
part "Versions"
rpm -q python3 python3-gobject python3-pip python3-libs libsecret gcr gcr-libs oo7-daemon oo7-cli at-spi2-core \
    gtk4 libadwaita mutter gnome-shell gnome-settings-daemon nautilus gnome-text-editor gnome-calculator firefox \
    glib2 glibc gjs zenity libnotify wl-clipboard pipewire xdg-desktop-portal xdg-desktop-portal-gnome \
    gnome-control-center gstreamer1 flatpak orca speech-dispatcher selinux-policy 2>&1
part "Programs"
for one in python3 pip3 gjs zenity secret-tool oo7-cli notify-send gdbus busctl systemd-run curl tar xz zstd unzip \
    wl-copy eitype qs quickshell miracleos-desktop aquarius-dictate gtk-launch gio jq grim ffmpeg espeak-ng spd-say; do
    printf '%-20s %s\n' "$one" "$(command -v "$one" || echo no)"
done
part "Python"
python3 - <<'PY'
import sys, sysconfig, platform
print(sys.version, platform.libc_ver(), sysconfig.get_platform())
import gi
print("gi", gi.__version__)
for name, version in (("Secret", "1"), ("Gcr", "4"), ("Atspi", "2.0"), ("Gio", "2.0"), ("Gtk", "4.0"), ("GdkPixbuf", "2.0"), ("Notify", "0.7")):
    try:
        gi.require_version(name, version)
        __import__("gi.repository", fromlist=[name]).__getattr__(name)
        print("  has", name, version)
    except Exception as wrong:
        print("  NO ", name, version, wrong)
for name in ("venv", "ensurepip", "ssl", "sqlite3", "websockets", "httpx", "PIL", "numpy", "pydantic", "anthropic"):
    try:
        module = __import__(name)
        print("  has", name, getattr(module, "__version__", ""))
    except Exception as wrong:
        print("  NO ", name, wrong)
PY
python3 -m venv /tmp/v && /tmp/v/bin/python -c 'print("a venv works")'; /tmp/v/bin/pip --version
part "Apps that come with it"
ls /usr/share/applications | tr '\n' ' '
echo; for f in /usr/share/flatpak/preinstall.d/* /etc/flatpak/preinstall.d/*; do [ -f "$f" ] && { echo "-- $f"; grep -v '^#' "$f"; }; done
part "Settings that matter"
for profile in user miracleos; do
    echo "-- $profile"
    DCONF_PROFILE=$profile gsettings get org.gnome.desktop.interface toolkit-accessibility
    DCONF_PROFILE=$profile gsettings get org.gnome.settings-daemon.plugins.media-keys custom-keybindings
    DCONF_PROFILE=$profile gsettings get org.gnome.desktop.a11y.applications screen-reader-enabled
done
cat /etc/dconf/profile/miracleos /usr/share/dconf/profile/miracleos 2> /dev/null
DCONF_PROFILE=miracleos gsettings list-recursively | grep -i "control>.*super\|super>.*control\|<Control><Super>\|<Super><Control>\|<Primary><Super>\|<Super><Primary>" | sort -u
part "Our desktop"
ls /usr/share/aquarius-shell /usr/share/aquarius-shell/miracle 2> /dev/null | tr '\n' ' '
cat /usr/share/aquarius-shell/COMMIT 2> /dev/null
echo; ls -la /usr/share/gnome-shell/extensions 2> /dev/null
part "Dictation"
ls -la /usr/libexec/aquarius /usr/share/aquarius 2> /dev/null | head -60
systemctl --user --global is-enabled aquarius-dictate.service 2> /dev/null
cat /usr/lib/systemd/user/aquarius-dictate.service 2> /dev/null
part "The keyring"
ls /usr/share/dbus-1/services | grep -i "secret\|oo7\|keyring\|gcr\|a11y" ; ls /usr/lib/systemd/user | grep -i "oo7\|secret\|keyring\|at-spi"
ls -la /usr/lib64/pkcs11 2> /dev/null | head
part "Accessibility"
ls /usr/libexec/at-spi* /usr/share/dbus-1/accessibility-services 2> /dev/null
exit 0
