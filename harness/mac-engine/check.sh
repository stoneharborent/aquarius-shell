#!/usr/bin/env bash
# =============================================================================
# check.sh — run the Aquarius Shell on the Mac's own window engine
# =============================================================================
# Runs INSIDE the container built from the Containerfile next to this. It starts
# a full GNOME session with no screen attached, starts our shell on top of it,
# uses it with a pretend mouse and keyboard, and takes a picture at each step.
#
#   check.sh OUTPUT_FOLDER ["PASS PASS ..."]
#
# /trial, if it is there, is the folder a person downloads. The first pass ends
# by starting it, using it and removing it with its own start.sh.
#
# It does that three times:
#
#   gnome      GNOME as it is, our bar and dock added on top. What a person sees
#              when they try our shell without changing anything.
#   aquarius   GNOME told to draw nothing (session/gnome/). Only our desktop is
#              on screen, and GNOME is the hidden engine. Stage 1 of the plan.
#
#   miracle-desk, miracle-panels, miracle-computer, miracle-record, miracle-files,
#   miracle-first, miracle-settings, miracle-screens, miracle-apps, miracle-browser
#              The new MiracleOS desktop (miracle.qml) in place of the old one,
#              also with GNOME drawing nothing. Ten passes, because there is a
#              lot to try: each has its own file, and miracle.sh is what they share.
#
# WHAT IT SHOWS
#   Whether GNOME's engine, with Aurora's additions, really lets our bar, dock,
#   panels and lock screen attach, be seen and be clicked, and how much memory
#   the shell uses.
#
# WHAT IT CANNOT SHOW
#   Anything about Apple's graphics, smoothness, battery, or how it feels.
#   There is no graphics card here: everything is painted by the processor.
# =============================================================================
set -uo pipefail

OUT="${1:?which folder should the results go in?}"
PASS="${2:-gnome aquarius miracle-desk miracle-panels miracle-computer miracle-record miracle-files miracle-first miracle-settings miracle-screens miracle-apps miracle-browser}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SHELL_DIR="$(cd "${HERE}/../.." && pwd)"
SIZE="${AQ_TRIAL_SCREEN:-2408x1506}"   # the MacBook Neo's screen
QS=/opt/aquarius-trial/qs-from-folder
PASSWORD="aquarius-trial"              # of the pretend person, in the container
cd /tmp || exit 1

# Started as the administrator: open the system-wide message bus, which GNOME
# expects to find, and then carry on as an ordinary person.
if [ "$(id -u)" = "0" ]; then
    mkdir -p /run/dbus
    # The real BlueZ only takes orders from whoever sits at the computer. Nobody
    # does here, so the message bus is told that the pretend person may.
    mkdir -p /etc/dbus-1/system.d
    cat > /etc/dbus-1/system.d/zz-pretend-radios.conf <<'BUS'
<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-BUS Bus Configuration 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig><policy user="tester"><allow send_destination="org.bluez"/></policy></busconfig>
BUS
    # Two things of ours that belong to the whole computer, as they will in the real
    # image: the letters, for the questions the engine asks, and who answers an
    # app that wants a file.
    install -Dm644 -t /usr/share/fonts/figtree "${SHELL_DIR}"/miracle/art/fonts/Figtree-*.ttf
    fc-cache /usr/share/fonts/figtree
    cp -r "${SHELL_DIR}/session/gnome/xdg-desktop-portal" /usr/share/
    dbus-daemon --system --fork --nopidfile
    echo "tester:${PASSWORD}" | chpasswd
    # The new desktop turns dark at sunset, so it needs to be somewhere.
    ln -sf ../usr/share/zoneinfo/America/Los_Angeles /etc/localtime
    # A pretend Wi-Fi and Bluetooth, once miracle-computer.sh asks for them. Only the
    # administrator may answer under those names.
    ( until [ -e /tmp/radios.please ]; do sleep 1; done
      exec python3 "${HERE}/radios.py" > /tmp/radios.log 2>&1 ) &
    # The parts of the computer that the first start talks to, once miracle-first.sh
    # asks for them. In here nobody sits at the computer, so the pretend person is
    # allowed everything. The second half is a computer without any account, which
    # the login screen will have: there it isn't a person who asks for one.
    ( until [ -e /tmp/first.please ]; do sleep 1; done
      printf 'polkit.addRule(function(action, subject) { if (subject.user == "tester") return polkit.Result.YES; });\n' \
          > /etc/polkit-1/rules.d/00-pretend.rules
      /usr/lib/polkit-1/polkitd --no-debug > /tmp/first.log 2>&1 & sleep 2
      /usr/libexec/accounts-daemon >> /tmp/first.log 2>&1 &
      # These two stop when nobody has asked them anything for a while, and in here
      # there is no systemd to start them again.
      for service in localed timedated; do
          while sleep 0.2; do
              SYSTEMD_LOG_LEVEL=debug SYSTEMD_LOG_TARGET=console "/usr/lib/systemd/systemd-${service}" >> /tmp/first.log 2>&1
              echo "systemd-${service} stopped, code $?" >> /tmp/first.log
          done &
      done; sleep 2
      touch /tmp/first.ready
      until [ -e /tmp/account.please ]; do sleep 1; done
      ( sleep 5; echo '{"make": {"name": "Mara Quinn", "user": "mara", "password": "correct horse", "language": "de_DE.UTF-8"}}'; sleep 8 ) \
          | dbus-run-session -- gjs -m "${SHELL_DIR}/miracle/first.js" > /tmp/account.txt 2>&1
      { id -nG mara; getent shadow mara | cut -d: -f2 | cut -c1-3; } > /tmp/account.made 2>&1
      chmod a+r /tmp/account.* /tmp/first.log ) &
    exec runuser -l tester -c "bash '${HERE}/check.sh' '${OUT}' '${PASS}'"
fi

if [ -z "${DBUS_SESSION_BUS_ADDRESS:-}" ]; then
    worst=0
    for pass in ${PASS}; do
        run="$(mktemp -d /tmp/aq-run.XXXXXX)"
        chmod 700 "${run}"
        # The message bus reads session/gnome/dbus-1 from here, once, now.
        data="${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
        if [ "${pass}" != "gnome" ]; then data="${SHELL_DIR}/session/gnome:${data}"; fi
        XDG_RUNTIME_DIR="${run}" XDG_DATA_DIRS="${data}" XDG_CURRENT_DESKTOP=GNOME dbus-run-session -- \
            bash "${HERE}/check.sh" "${OUT}/${pass}" "${pass}" || worst=1
    done
    exit "${worst}"
fi

mkdir -p "${OUT}"
failures=0
say()  { echo ""; echo "== [${PASS}] $*"; }
ok()   { echo "  OK    $*"; }
bad()  { echo "  FAIL  $*"; failures=$((failures + 1)); }
note() { echo "  note  $*"; }

export LANG=C.UTF-8 XDG_CURRENT_DESKTOP=GNOME XDG_SESSION_TYPE=wayland NO_COLOR=1
export LIBGL_ALWAYS_SOFTWARE=1 GSK_RENDERER=cairo NO_AT_BRIDGE=1
# When the engine takes longer than a tenth of a second to show a picture, Qt
# decides the window is hidden, and paints all of it again once it is shown. A
# Mac's graphics never take that long. Here every picture does, so our desktop
# would paint forever, keep the engine at 100% and make clicks arrive too late.
export QT_WAYLAND_FRAME_CALLBACK_TIMEOUT=0
engine=""; shell=""
trap 'kill ${shell} ${engine} 2> /dev/null' EXIT

# -----------------------------------------------------------------------------
say "GNOME, with no screen attached"
mode=()
if [ "${PASS}" != "gnome" ]; then
    export XDG_DATA_DIRS="${SHELL_DIR}/session/gnome:/usr/local/share:/usr/share"
    mode=(--mode=aquarius)
    # These add buttons to GNOME's bar, and there isn't one.
    gsettings set org.gnome.shell disabled-extensions "['dash-to-dock@micxgx.gmail.com', 'caffeine@patapon.info', 'gsconnect@andyholmes.github.io', 'appindicatorsupport@rgcjonas.gmail.com']"
else
    # GNOME's own dock would sit on top of ours.
    gsettings set org.gnome.shell disabled-extensions "['dash-to-dock@micxgx.gmail.com']"
fi
# Nobody is really holding a key down here, but this machine is slow enough that
# GNOME thinks so and repeats every letter.
gsettings set org.gnome.desktop.peripherals.keyboard repeat false
# Moving the mouse must not open GNOME's overview, which hides our bar and dock.
gsettings set org.gnome.desktop.interface enable-hot-corners false
# A blinking text cursor would count as "something changed on the screen".
gsettings set org.gnome.desktop.interface cursor-blink false
export AQ_POINTS=1204x753              # that screen at 200%
second=()
if [ "${PASS}" = "miracle-screens" ]; then
    second=(--virtual-monitor "${SIZE}")
    export AQ_POINTS=2408x753          # two of them next to each other
fi
gnome-shell "${mode[@]}" --headless --wayland --no-x11 --wayland-display aq-0 \
    --virtual-monitor "${SIZE}" "${second[@]}" > "${OUT}/gnome-shell.log" 2>&1 &
engine=$!
for _ in $(seq 60); do
    [ -S "${XDG_RUNTIME_DIR}/aq-0" ] && break
    kill -0 "${engine}" 2> /dev/null || break
    sleep 1
done
export WAYLAND_DISPLAY=aq-0
# A real session tells the helpers it starts later which desktop and screen this is.
dbus-update-activation-environment WAYLAND_DISPLAY XDG_CURRENT_DESKTOP XDG_SESSION_TYPE
sleep 12
if ! kill -0 "${engine}" 2> /dev/null; then
    bad "GNOME did not stay up"
    tail -80 "${OUT}/gnome-shell.log"
    exit 1
fi
ok "GNOME is running"

# 200%, which is what a person picks on a Mac's screen.
screens() {         # screens 1, or screens 2
    local more=()
    [ "$1" = 2 ] && more=(--logical-monitor --monitor Meta-1 --scale 2 --right-of Meta-0)
    gdctl set --logical-monitor --primary --monitor Meta-0 --scale 2 "${more[@]}" 2>&1 | sed 's/^/  /'
}
if [ "${PASS}" = "miracle-screens" ]; then screens 2; else screens 1; fi
# GNOME opens in its overview, and hides every bar and dock but its own there.
if [ "${PASS}" = "gnome" ]; then
    gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
        --method org.freedesktop.DBus.Properties.Set org.gnome.Shell OverviewActive "<false>" > /dev/null
fi
sleep 3

shot() {
    if grim -c "${OUT}/$1.png" 2>> "${OUT}/grim.log"; then ok "picture: $1.png"
    else bad "no picture for $1: $(tail -1 "${OUT}/grim.log")"; fi
}
# "It was asked to open" is not "it is on the screen". These two compare the
# picture itself before and after, leaving out the top strip with the clock.
look()  { grim -g "${1:-0,60 1204x690}" -t ppm - 2> /dev/null | sha256sum; }
settle() {      # wait until the screen has stopped moving
    local last now
    last="$(look)"
    for _ in $(seq 10); do sleep 1; now="$(look)"; [ "${now}" = "${last}" ] && return; last="${now}"; done
}
opens() {
    local name="$1" before; shift
    settle
    before="$(look)"
    "$@" 2>&1 | sed 's/^/  /'
    sleep 3
    if [ "$(look)" = "${before}" ]; then bad "${name}: nothing changed on the screen"
    else ok "${name}: appeared on the screen"; fi
    shot "${name}"
}
# How hard the engine and our desktop work while nothing happens, in percent of
# one processor core. Both have to rest, or a Mac's battery pays for it.
ticks() { awk '{print $14 + $15}' "/proc/$1/stat"; }
effort() {          # effort "what is on the screen" SECONDS [the number of an app of ours, instead of our desktop]
    local ours="${3:-${shell}}" name="our desktop" a=0 b
    [ -n "${3:-}" ] && name="our app"
    [ -n "${ours}" ] && a="$(ticks "${ours}")"; b="$(ticks "${engine}")"
    sleep "$2"
    [ -n "${ours}" ] && a=$(( ($(ticks "${ours}") - a) / $2 )); b=$(( ($(ticks "${engine}") - b) / $2 ))
    echo "  at rest, $1: ${name} ${a}%, the engine ${b}%" | tee -a "${OUT}/effort.txt"
    if [ "${a}" -gt 3 ]; then bad "${name} keeps working while nothing happens"; fi
    # Once a minute the clock changes, and painting that takes seconds here.
    if [ "${b}" -gt 20 ]; then bad "the engine keeps working while nothing happens"; fi
}
hands() { python3 "${HERE}/hands.py" "$@"; }

# -----------------------------------------------------------------------------
# How every pass ends.
finish() {
    say "What our shell complained about"
    grep -E 'WARN|ERROR|is not a type|TypeError|ReferenceError' "${OUT}/quickshell.log" \
        | sed 's/^[^A-Z]*//' | sort | uniq -c | sort -rn | head -40
    if grep -qE 'Failed to load|is not a type|TypeError|ReferenceError' "${OUT}/quickshell.log"; then
        bad "part of the shell did not load"
    fi
    grep -iE 'JS ERROR|extension|critical' "${OUT}/gnome-shell.log" | head -20
    if [ "${survived}" = "yes" ]; then ok "our shell survived to the end"; else bad "our shell died along the way"; fi
    if kill -0 "${engine}" 2> /dev/null; then ok "GNOME survived to the end"; else bad "GNOME died along the way"; fi

    echo ""
    echo "[${PASS}] ${failures} problem(s)"
    [ "${failures}" -eq 0 ]
}

# -----------------------------------------------------------------------------
say "What the engine offers"
wayland-info > "${OUT}/protocols.txt" 2>&1
for protocol in zwlr_layer_shell_v1 zwlr_foreign_toplevel_manager_v1 \
                ext_session_lock_manager_v1 zwlr_screencopy_manager_v1; do
    if grep -q "'${protocol}'" "${OUT}/protocols.txt"; then ok "${protocol}"
    else bad "${protocol} is missing"; fi
done
shot 1-before
effort "before our desktop starts" 10

if [[ "${PASS}" == miracle-* ]]; then
    # shellcheck source=harness/mac-engine/miracle.sh
    . "${HERE}/miracle.sh"
    finish
    exit
fi

# -----------------------------------------------------------------------------
say "Our shell"
# Painted by the processor directly. Going through a pretend graphics card also
# works (run 51857292723), but is so slow here that typing arrives seconds late.
export QT_QPA_PLATFORM=wayland QT_QUICK_BACKEND=software
# Always the same five icons, so that the middle one is where the test clicks.
# Which of our own apps are in the image changes from time to time.
mkdir -p "${HOME}/.config/aquarius-shell" "${HOME}/.local/share/applications"
printf '[Desktop Entry]\nType=Application\nName=Stand-in\nExec=true\n' > "${HOME}/.local/share/applications/stand-in.desktop"
echo '{"pinned": ["org.gnome.Nautilus.desktop", "stand-in.desktop", "org.gnome.Settings.desktop"]}' \
    > "${HOME}/.config/aquarius-shell/dock.json"
qs_start() {
    "${QS}" --no-color --log-times -p "${SHELL_DIR}" >> "${OUT}/quickshell.log" 2>&1 &
    shell=$!
    sleep 12
}
opens 2-bar-and-dock qs_start
shell="$(pgrep -n -x -u "$(id -u)" 'qs|quickshell')"
if [ -z "${shell}" ]; then
    bad "our shell is not running"
    tail -60 "${OUT}/quickshell.log"
    exit 1
fi
settle; effort "with our bar and dock" 10
call() { "${QS}" ipc --pid "${shell}" call "$@" 2>&1; }

say "Using it"
apps() { gnome-calculator > /dev/null 2>&1 & gnome-text-editor > /dev/null 2>&1 & sleep 8; }
opens 3-apps-open apps
opens 4-search-opens call search open
opens 5-search-typing hands type "calc"
hands key Escape; settle
top=15; [ "${PASS}" = "gnome" ] && top=43      # below GNOME's bar, or at the very top
opens 6-aquarius-menu hands click 18 "${top}"
hands key Escape; settle
# Things that open with a click and close with Escape. "It changed" is not enough
# for the small ones: GNOME once closed two of them the moment they opened. So
# look right after the click, look again later, and check that Escape works.
menu() {
    # Only a piece of the screen the card covers and nothing else changes in.
    # Windows change colour as they lose and regain the keyboard.
    local name="$1" part="$2" before open; shift 2
    settle; before="$(look "${part}")"
    AQ_HOLD=9 hands "$@" & local hand=$!
    sleep 5; open="$(look "${part}")"; shot "${name}"
    if [ "${open}" = "${before}" ]; then bad "${name}: nothing changed on the screen"
    else ok "${name}: appeared on the screen"; fi
    wait "${hand}"; sleep 1
    if [ "$(look "${part}")" = "${before}" ]; then bad "${name}: gone by itself"; fi
    hands key Escape; settle
    if [ "$(look "${part}")" = "${before}" ]; then ok "${name}: Escape closes it"
    else bad "${name}: Escape did not close it"; shot "${name}-after-escape"; fi
}
menu 7-notifications "960,80 80x100" click 1160 "${top}"
menu 8-quick-settings "960,80 80x100" click 1027 "${top}"
menu 15-dock-menu "500,500 200x90" rightclick 602 692
opens 9-app-switcher call switcher next
call switcher cancel > /dev/null; sleep 1

say "Memory"
python3 - "${shell}" "${engine}" <<'PY' | tee "${OUT}/memory.txt"
import sys
for name, pid in (("our shell", sys.argv[1]), ("GNOME Shell", sys.argv[2])):
    for line in open(f"/proc/{pid}/smaps_rollup"):
        if line.startswith("Pss:"):
            print(f"  {name}: {int(line.split()[1]) / 1024:.0f} MB")
PY

say "Lock screen"
opens 10-locked call lock lock
if [ "$(call lock isLocked)" = "true" ]; then ok "locked"; else bad "it did not lock"; fi
hands type "wrong"; sleep 3; hands key Return; sleep 8
if [ "$(call lock isLocked)" = "true" ]; then ok "a wrong password does not open it"; else bad "a WRONG password opened it"; fi
shot 11-wrong-password
hands type "${PASSWORD}"; sleep 3; hands key Return
for _ in $(seq 20); do [ "$(call lock isLocked)" = "false" ] && break; sleep 1; done
if [ "$(call lock isLocked)" = "false" ]; then ok "the right password opens it"; else bad "the right password did not open it"; fi
shot 12-unlocked
survived=no; kill -0 "${shell}" 2> /dev/null && survived=yes

# -----------------------------------------------------------------------------
if [ "${PASS}" = "gnome" ] && [ -f /trial/start.sh ]; then
    say "The folder a person downloads"
    kill "${shell}"; sleep 3
    # As on a Mac that never had our shell.
    rm -rf "${HOME}"/.config/{aquarius-shell,quickshell} "${HOME}"/.cache/quickshell \
        "${HOME}"/.local/{share,state}/quickshell
    ours() { find "${HOME}" -iname '*aquarius*' -o -iname '*quickshell*' 2> /dev/null | sort; }
    first="$(ours)"
    was="$(gsettings get org.gnome.shell disabled-extensions)"
    gsettings set org.gnome.shell disabled-extensions "['caffeine@patapon.info']"
    download_start() { setsid bash /trial/start.sh > "${OUT}/start.log" 2>&1 & sleep 20; }
    opens 13-download-started download_start
    opens 14-download-search bash "${HOME}/.local/share/aquarius-trial/start.sh" search
    if gsettings get org.gnome.shell disabled-extensions | grep -q dash-to-dock
    then ok "GNOME's dock is off during the trial"; else bad "GNOME's dock is still on"; fi
    kill -TERM -- "-$(pgrep -f 'bash /trial/start.sh' | head -1)"; sleep 4
    # Leaving out "Z": ended, and only waiting for the container to notice.
    if ps -C quickshell -o stat=,ppid=,args= | grep -v '^Z'; then bad "our shell is still running after the end"
    else ok "ending it closes our shell"; fi
    if [ "$(gsettings get org.gnome.shell disabled-extensions)" = "['caffeine@patapon.info']" ]
    then ok "the dock setting is back as it was"; else bad "the dock setting was not put back"; fi
    bash /trial/start.sh remove | sed 's/^/  /'
    left="$(comm -13 <(echo "${first}") <(ours))"
    if [ -z "${left}" ]; then ok "removing it leaves nothing"; else bad "left behind: ${left}"; fi
    gsettings set org.gnome.shell disabled-extensions "${was}"
    cat "${OUT}/start.log" | sed 's/^/  | /'
    shell=""
fi

finish
