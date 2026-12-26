#!/usr/bin/env bash
# =============================================================================
# start.sh — try the Aquarius bar and dock on a Mac running AquariusOS
# =============================================================================
#     bash start.sh            start the trial. Ctrl-C in this window ends it.
#     bash start.sh search     open our search, while the trial is running
#     bash start.sh remove     delete everything the trial put on the Mac
#
# WHAT IT CHANGES
#   Nothing in the operating system, and it never asks for your password. The
#   trial lives in one folder in your home. While it runs, GNOME's own dock is
#   switched off so that ours has the space. It comes back when the trial ends,
#   and also the next time you log in, in case the Mac was switched off halfway.
#
# GNOME stays in charge the whole time. Its bar stays at the very top, with ours
# right under it.
# =============================================================================
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
home="${XDG_DATA_HOME:-${HOME}/.local/share}/aquarius-trial"
state="${XDG_STATE_HOME:-${HOME}/.local/state}/aquarius-trial"
login="${XDG_CONFIG_HOME:-${HOME}/.config}/autostart/aquarius-trial-tidy.desktop"
dock="dash-to-dock@micxgx.gmail.com"

# Give GNOME its dock back, exactly as the setting was before.
tidy() {
    if [ -f "${state}/dock-setting" ]; then
        gsettings set org.gnome.shell disabled-extensions "$(cat "${state}/dock-setting")"
        rm -f "${state}/dock-setting"
    fi
    rm -f "${login}"
}

case "${1:-start}" in
    tidy)   tidy; exit 0 ;;
    search)
        running="$(pgrep -n -u "$(id -u)" -x quickshell || true)"
        [ -n "${running}" ] || { echo "Start the trial first: bash start.sh"; exit 1; }
        exec "${home}/qs-from-folder" ipc --pid "${running}" call search toggle
        ;;
    remove)
        tidy
        # Folders our shell made for itself, and only those that weren't there
        # before the trial.
        if [ -f "${state}/made" ]; then
            while IFS= read -r made; do rm -rf "${made}"; done < "${state}/made"
        fi
        rm -rf "${home}" "${state}"
        echo "The Aquarius trial is gone."
        exit 0
        ;;
    start)  ;;
    *)      echo "Use: bash start.sh, then bash start.sh search, or bash start.sh remove"; exit 1 ;;
esac

stop() { echo ""; echo "The trial can't start: $*"; exit 1; }
[ "$(uname -m)" = "aarch64" ] || stop "this is not a Mac with an Apple chip."
[ -n "${WAYLAND_DISPLAY:-}" ] || stop "open it in a Terminal window on the desktop."
rpm -q mutter | grep -q aurora || stop "this system doesn't have Aurora's version of GNOME's engine."

if [ -f "${here}/aquarius-trial.tar.gz" ]; then
    echo "Unpacking..."
    rm -rf "${home}"
    mkdir -p "${home}"
    tar -xzf "${here}/aquarius-trial.tar.gz" -C "${home}"
    cp "${here}/start.sh" "${home}/start.sh"
fi
[ -x "${home}/qs-from-folder" ] || stop "aquarius-trial.tar.gz is not next to this file."
"${home}/qs-from-folder" --version || stop "the program that draws our desktop doesn't run on this system."

mkdir -p "${state}" "$(dirname "${login}")"
if [ ! -f "${state}/made" ]; then
    for folder in "${XDG_CONFIG_HOME:-${HOME}/.config}/aquarius-shell" \
                  "${XDG_CONFIG_HOME:-${HOME}/.config}/quickshell" \
                  "${XDG_STATE_HOME:-${HOME}/.local/state}/quickshell" \
                  "${XDG_DATA_HOME:-${HOME}/.local/share}/quickshell" \
                  "${XDG_CACHE_HOME:-${HOME}/.cache}/quickshell"; do
        if [ ! -e "${folder}" ]; then echo "${folder}"; fi
    done > "${state}/made"
fi
if [ ! -f "${state}/dock-setting" ]; then
    gsettings get org.gnome.shell disabled-extensions > "${state}/dock-setting"
fi
cat > "${login}" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Put GNOME's dock back after the Aquarius trial
Exec=bash "${home}/start.sh" tidy
NoDisplay=true
DESKTOP
trap tidy EXIT
trap 'exit 0' INT TERM HUP
gsettings set org.gnome.shell disabled-extensions "$(
    python3 - "${dock}" "$(cat "${state}/dock-setting")" <<'PY'
import ast, sys
off = ast.literal_eval(sys.argv[2].removeprefix("@as "))
print(sorted(set(off) | {sys.argv[1]}))
PY
)"

echo ""
echo "The Aquarius bar and dock should appear in a few seconds."
echo "To end the trial, click this window and press Ctrl and C together."
echo ""
QT_QPA_PLATFORM=wayland QS_ICON_THEME="$(gsettings get org.gnome.desktop.interface icon-theme | tr -d "'")" \
    AQ_LOCK=system \
    "${home}/qs-from-folder" --no-color -p "${home}/shell" 2>&1 | tee "${state}/log.txt" \
    | grep --line-buffered -E 'ERROR|FATAL' || true
