#!/usr/bin/env bash
# =============================================================================
# check.sh — run the Aquarius Shell on the Mac's own window engine
# =============================================================================
# Runs INSIDE the container built from the Containerfile next to this. It starts
# a full GNOME session with no screen attached, starts our shell on top of it,
# opens a couple of apps, and takes a picture at each step.
#
#   check.sh OUTPUT_FOLDER
#
# WHAT IT SHOWS
#   Whether GNOME's engine, with Aurora's additions, really lets our bar, dock,
#   panels and lock screen attach; whether the dock sees open apps; how much
#   memory the shell uses.
#
# WHAT IT CANNOT SHOW
#   Anything about Apple's graphics, smoothness, battery, or how it feels.
#   There is no graphics card here: everything is painted by the processor.
# =============================================================================
set -uo pipefail

OUT="${1:?which folder should the results go in?}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SHELL_DIR="$(cd "${HERE}/../.." && pwd)"
SIZE="${AQ_TRIAL_SCREEN:-2408x1506}"   # the MacBook Neo's screen
mkdir -p "${OUT}"
cd /tmp || exit 1

# Started as the administrator: open the system-wide message bus, which GNOME
# expects to find, and then carry on as an ordinary person.
if [ "$(id -u)" = "0" ]; then
    mkdir -p /run/dbus
    dbus-daemon --system --fork --nopidfile
    exec runuser -u tester -- env HOME=/home/tester USER=tester bash "$0" "${OUT}"
fi

if [ "${AQ_INNER:-0}" != "1" ]; then
    XDG_RUNTIME_DIR="$(mktemp -d /tmp/aq-run.XXXXXX)"
    chmod 700 "${XDG_RUNTIME_DIR}"
    export XDG_RUNTIME_DIR AQ_INNER=1
    exec dbus-run-session -- bash "$0" "${OUT}"
fi

failures=0
say()  { echo ""; echo "== $*"; }
ok()   { echo "  OK    $*"; }
bad()  { echo "  FAIL  $*"; failures=$((failures + 1)); }
note() { echo "  note  $*"; }

export LANG=C.UTF-8 XDG_CURRENT_DESKTOP=GNOME XDG_SESSION_TYPE=wayland NO_COLOR=1
export LIBGL_ALWAYS_SOFTWARE=1 GSK_RENDERER=cairo NO_AT_BRIDGE=1
engine=""; shell=""
trap 'kill ${shell} ${engine} 2> /dev/null' EXIT

# -----------------------------------------------------------------------------
say "GNOME, with no screen attached"
rpm -q gnome-shell mutter qt6-qtbase
gnome-shell --headless --wayland --no-x11 --wayland-display aq-0 \
    --virtual-monitor "${SIZE}" > "${OUT}/gnome-shell.log" 2>&1 &
engine=$!
for _ in $(seq 60); do
    [ -S "${XDG_RUNTIME_DIR}/aq-0" ] && break
    kill -0 "${engine}" 2> /dev/null || break
    sleep 1
done
if [ ! -S "${XDG_RUNTIME_DIR}/aq-0" ]; then
    bad "GNOME did not start"
    tail -60 "${OUT}/gnome-shell.log"
    exit 1
fi
export WAYLAND_DISPLAY=aq-0
sleep 12
if ! kill -0 "${engine}" 2> /dev/null; then
    bad "GNOME started and then stopped (exit code $(wait "${engine}"; echo $?))"
    tail -80 "${OUT}/gnome-shell.log"
    exit 1
fi
ok "GNOME is running"

shot() {
    if grim "${OUT}/$1.png" 2>> "${OUT}/grim.log"; then
        ok "picture: $1.png"
    else
        bad "no picture for $1: $(tail -1 "${OUT}/grim.log")"
    fi
}

# -----------------------------------------------------------------------------
say "What the engine offers"
wayland-info > "${OUT}/protocols.txt" 2>&1
for protocol in zwlr_layer_shell_v1 zwlr_foreign_toplevel_manager_v1 \
                ext_session_lock_manager_v1 zwlr_screencopy_manager_v1; do
    if grep -q "'${protocol}'" "${OUT}/protocols.txt"; then
        ok "${protocol}"
    else
        bad "${protocol} is missing"
    fi
done
for protocol in ext_idle_notifier_v1 ext_workspace_manager_v1; do
    grep -q "'${protocol}'" "${OUT}/protocols.txt" \
        && note "${protocol} is there" || note "${protocol} is missing, as expected"
done
shot 1-gnome-alone

# -----------------------------------------------------------------------------
say "Our shell on top"
export QT_QPA_PLATFORM=wayland QT_QUICK_BACKEND=software QS_ICON_THEME=Adwaita
qs --no-color --log-times -p "${SHELL_DIR}" > "${OUT}/quickshell.log" 2>&1 &
shell=$!
sleep 15
if kill -0 "${shell}" 2> /dev/null; then
    ok "still running after 15 seconds"
else
    bad "our shell stopped"
    tail -60 "${OUT}/quickshell.log"
    exit 1
fi
shot 2-bar-and-dock

call() { qs ipc --pid "${shell}" call "$@" 2>&1; }

say "Open apps"
gnome-calculator > /dev/null 2>&1 &
gnome-text-editor > /dev/null 2>&1 &
sleep 10
shot 3-with-apps

say "Panels"
call search open;     sleep 3; shot 4-search;       call search toggle > /dev/null; sleep 1
call logomenu open;   sleep 3; shot 5-aquarius-menu; call logomenu close; sleep 1
call switcher next;   sleep 2; shot 6-app-switcher;  wtype -k Escape 2> /dev/null; sleep 1

say "Memory"
python3 - "${shell}" "${engine}" <<'PY' | tee "${OUT}/memory.txt"
import sys
for name, pid in (("our shell", sys.argv[1]), ("GNOME Shell", sys.argv[2])):
    for line in open(f"/proc/{pid}/smaps_rollup"):
        if line.startswith("Pss:"):
            print(f"  {name}: {int(line.split()[1]) / 1024:.0f} MB")
PY

say "Lock screen"
call lock lock; sleep 4
if [ "$(call lock isLocked)" = "true" ]; then ok "our lock screen says it is locked"; else bad "it did not lock"; fi
shot 7-locked

# -----------------------------------------------------------------------------
say "What our shell complained about"
grep -E 'WARN|ERROR|is not a type|TypeError|ReferenceError' "${OUT}/quickshell.log" \
    | sed 's/^[^A-Z]*//' | sort | uniq -c | sort -rn | head -40
if grep -qE 'Failed to load|is not a type|TypeError|ReferenceError' "${OUT}/quickshell.log"; then
    bad "part of the shell did not load"
fi
kill -0 "${shell}" 2> /dev/null && ok "our shell survived to the end" || bad "our shell died along the way"
kill -0 "${engine}" 2> /dev/null && ok "GNOME survived to the end" || bad "GNOME died along the way"

echo ""
echo "${failures} problem(s)"
[ "${failures}" -eq 0 ]
