# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle.sh: what check.sh does with the new MiracleOS desktop
# =============================================================================
# Read in by check.sh, which has already started the engine and has the helpers
# used here (say, ok, bad, shot, opens, settle, hands).
#
# The steps are in ten files, so that ten machines can each do one:
# miracle-desk.sh, miracle-panels.sh, miracle-computer.sh, miracle-record.sh,
# miracle-files.sh, miracle-first.sh, miracle-settings.sh, miracle-screens.sh,
# miracle-apps.sh and miracle-browser.sh.
#
# The clock is stopped at a chosen moment for most of it, so that the pictures
# show an evening and a morning whatever the time is. Only at rest does it run.
# =============================================================================
say "The new desktop"
export QT_QPA_PLATFORM=wayland QT_QUICK_BACKEND=software
# Settings and Files are in the lists of apps too. Their commands are these.
export PATH="${SHELL_DIR}/session/gnome:${SHELL_DIR}/session/miracleos:${PATH}" MIRACLE_SHELL="${SHELL_DIR}" MIRACLE_QS="${QS}"

# A project to show. It names GNOME's Files, as everybody's did before there was one
# of our own. Our own apps are not in the Mac image yet, so for their
# icons there are stand-ins that open nothing.
apps_folder="${HOME}/.local/share/applications"
mkdir -p "${apps_folder}" "${HOME}/.config/miracleos"
for stand_in in aquarius-editor:Editor aquarius-writer:Writer; do
    printf '[Desktop Entry]\nType=Application\nName=%s\nExec=true\n' "${stand_in#*:}" \
        > "${apps_folder}/${stand_in%:*}.desktop"
done
if ! ls /usr/share/applications/{firefox,org.mozilla.firefox}.desktop > /dev/null 2>&1; then
    note "Firefox is not in this image, so its icon is a stand-in too"
    printf '[Desktop Entry]\nType=Application\nName=Web\nExec=true\n' > "${apps_folder}/firefox.desktop"
fi
cat > "${HOME}/.config/miracleos/desktop.json" <<'JSON'
{
  "project": "short-film",
  "projects": {
    "short-film": {
      "name": "Short film",
      "apps": ["aquarius-editor", "aquarius-writer", "firefox", "org.gnome.Nautilus"]
    }
  }
}
JSON

# A pretend loudspeaker, because there is none in here. The sound service of a
# real computer is there before the desktop too.
pipewire > "${OUT}/pipewire.log" 2>&1 & sleep 1; wireplumber >> "${OUT}/pipewire.log" 2>&1 & sleep 3
pw-cli create-node adapter '{ factory.name=support.null-audio-sink node.name=speaker media.class=Audio/Sink object.linger=true audio.position=[FL FR] }' >> "${OUT}/pipewire.log" 2>&1
sleep 3; wpctl set-volume @DEFAULT_AUDIO_SINK@ 0.4 >> "${OUT}/pipewire.log" 2>&1

began=no
start_at() {        # start_at 2026-12-26T18:40, or start_at "" for the real time
    if [ "${began}" = "yes" ]; then kill "${shell}"; sleep 2; fi
    began=yes
    MIRACLE_NOW="$1" "${QS}" --no-color --log-times -p "${SHELL_DIR}/miracle.qml" >> "${OUT}/quickshell.log" 2>&1 &
    sleep 10
    shell="$(pgrep -n -x -u "$(id -u)" 'qs|quickshell')"
    if [ -z "${shell}" ]; then
        bad "the new desktop is not running"
        tail -60 "${OUT}/quickshell.log"
        exit 1
    fi
}
status() { timeout 10 "${QS}" ipc --pid "${shell}" call miracle status 2>&1; }
# is "what it should be" 'a question about the status, in Python, as s'
is() {
    local now; now="$(status)"
    if python3 -c 'import json,sys; s=json.loads(sys.argv[1]); apps={a["id"]: a for a in s["apps"]}; sys.exit(not eval(sys.argv[2]))' "${now}" "$2" 2> /dev/null
    then ok "$1"; else bad "$1. It says: ${now}"; fi
}
scheme() { gsettings get org.gnome.desktop.interface color-scheme | tr -d "'"; }
told_accent() { local now; now="$(gsettings get org.gnome.desktop.interface accent-color | tr -d "'")"; if [ "${now}" = "$1" ]; then ok "the other apps get the accent $1"; else bad "the other apps have the accent ${now}, not $1"; fi; }
other_apps() { if [ "$(scheme)" = "$1" ]; then ok "the other apps are told: $1"; else bad "the other apps are told $(scheme), not $1"; fi; }

# Two empty desktops are the same if no spot differs by more than a shade or
# two. Fading back in can leave that much behind.
picture() { grim -g "${2:-0,60 1204x690}" -t ppm "$1" 2> /dev/null; }      # picture FILE [REGION]
same() {
    python3 - "$1" "$2" <<'PY'
import sys
a, b = (open(f, "rb").read() for f in sys.argv[1:])
sys.exit(len(a) != len(b) or max(abs(x - y) for x, y in zip(a[::7], b[::7])) > 4)
PY
}
# A person moves the mouse to a thing and doesn't unplug it right after.
press() { hands move 600 500; AQ_HOLD=3 hands click "$1" "$2"; }

# shellcheck source=/dev/null
. "${HERE}/${PASS}.sh"
survived=no; kill -0 "${shell}" 2> /dev/null && survived=yes
