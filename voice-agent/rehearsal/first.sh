#!/usr/bin/env bash
# =============================================================================
# first.sh: does Browse show its window the first time after a login? (a throwaway question)
# =============================================================================
#     first.sh IMAGE PROGRAM OUTPUT_FOLDER
#
# Logs in, goes through some apps, opens Browse, logs out, and again. When its
# window doesn't come, everything that could say why is written down.
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
image="$1" program="$2" out="$3" began="$(date +%s)"
mkdir -p "${out}" /tmp/tools && cp "${program}" /tmp/tools/agent
cp "${here}/poke.py" "${here}/cold.py" "${here}/first.py" "${here}/page.html" "${here}/../agent/ask.js" "${here}/../agent/apps.py" /tmp/tools/ && chmod -R a+rX /tmp/tools
(apt-get update -q && apt-get install -yq gdb) > /dev/null 2>&1; command -v gdb
start "${image}" /tmp/tools || exit 1

# Which one of the computers this is decides what it does.
case "${FOLDER:-first}" in *-4*|*-5*|*-6*) exact=""; echo "With most of the tries before it.";; *) exact=1; echo "With exactly the tries of hands.sh before it.";; esac
case "${FOLDER:-first}" in *-6*) more=(env WAYLAND_DEBUG=client "MOZ_LOG=timestamp,Widget:5,WidgetWayland:5"); echo "Browse tells everything.";; *) more=(env);; esac
case "${FOLDER:-first}" in *-5*|*-6*) tells='\nEnvironment=MUTTER_DEBUG=focus,stack,placement,window-state,window-ops,wayland,startup'; echo "The engine tells what it decides.";; *) tells="";; esac

me gsettings set org.gnome.desktop.interface toolkit-accessibility true
me bash -s <<'IN'
mkdir -p ~/Downloads ~/Documents
cd ~/Downloads || exit
for n in 1 2 3 4 5 6; do echo "take ${n}" > "clip-00${n}.txt"; touch -d "2026-12-0${n} 10:0${n}" "clip-00${n}.txt"; done
IN
# The engine says who gets the keyboard and why, and answers questions.
root env tells="${tells}" sh -c 'mkdir -p /etc/systemd/journald.conf.d; printf "[Journal]\nRateLimitIntervalSec=0\nRateLimitBurst=0\n" > /etc/systemd/journald.conf.d/all.conf; systemctl restart systemd-journald
    sed -i "s|--headless|--headless --unsafe-mode|; s|^TimeoutStartSec=.*|&${tells}|" /etc/systemd/user/org.gnome.Shell@.service.d/pretend.conf
    cat /etc/systemd/user/org.gnome.Shell@.service.d/pretend.conf'
root systemctl stop "user@${id}.service"
root cp -a "${home}" "${home}.before"

fresh() {    # everything of the last time is gone, and somebody logs in for the first time
    root systemctl stop pretend-login@miracleos > /dev/null 2>&1
    root systemctl stop "user@${id}.service" > /dev/null 2>&1
    root pkill -KILL -u tester; sleep 1
    root sh -c "rm -rf '${home}' /tmp/keep /tmp/apps.json && cp -a '${home}.before' '${home}'"
    root systemctl start "user@${id}.service"
    root systemctl start pretend-login@miracleos
    wait_for 60 me systemctl --user --quiet is-active miracleos-desktop.service || return 1
    sleep 15
    me gdctl set --logical-monitor --primary --monitor Meta-0 --scale "${scale:-1}" > /dev/null
    sleep 3
    names="$(me systemctl --user show-environment | sed -n 's/^XDG_CURRENT_DESKTOP=//p')"
    hold
    start_page
    me python3 -I /tools/apps.py | me tee /tmp/apps.json > "${out}/apps.json"
    # The first time this asked for another browser, and nobody noticed for twenty minutes.
    grep -q '"id": *"miracleos-browser"' "${out}/apps.json" || { echo "Browse isn't in the list"; cat "${out}/apps.json"; exit 1; }
}
agent() { me "${more[@]}" timeout 150 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js "$@" 2> /dev/null; }
try() {    # try NAME ORDER...: as in hands.sh, only that nobody reads the pictures
    local name="$1"; shift
    me mkdir -p "/tmp/keep/${name}"
    me timeout 150 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js --keep "/tmp/keep/${name}" "$@" 2> /dev/null | grep "^FAIL" | cut -c1-160 | sed "s/^/  ${name}: /"
}
is_there() { :; }
sed -n '/^try calculator/,/^try web/p' "${here}/hands.sh" | sed '$d' > /tmp/exact.sh
before() {
    if [ -n "${exact}" ]; then
        # shellcheck source=/dev/null
        . /tmp/exact.sh > /tmp/exact.txt 2>&1; grep "^  [a-z-]*: FAIL" /tmp/exact.txt
    else
        try calculator 'open "Calculator"' 'press [2]' 'press [4]' 'press [×]' 'press [1]' 'press [8]' 'press [=]' 'has 432'
        try text 'open "Text Editor"' 'type "buy two SD cards and charge the Komodo batteries"' 'has Komodo' 'press ctrl+s' 'press ctrl+a' 'type "shoot list"' \
            'now' 'see' 'press [Save]' 'lacks What is it called?' 'see'
        try files 'open "Home"' 'press ctrl+shift+n' 'type "Shoot Day 3"' 'press return' 'has row:Shoot Day 3' 'click [row:Shoot Day 3]' 'now'
        try for-good 'press [row:Shoot Day 3]' 'press shift+delete' 'has for good?' 'press [button:Delete]' 'lacks row:Shoot Day 3' 'see'
        try downloads 'open "Downloads"' 'has clip-001' 'press [List]' 'see'
        try aside 'open "Text Editor"' 'press ctrl+t' 'type "left open"' 'press ctrl+s' 'has What is it called?' 'open "Files"' 'has tab:List' 'now' \
            'open "Text Editor"' 'press [button: Cancel]' 'lacks What is it called?'
        try settings 'open "Sound settings"' 'has Volume' 'click [slider: Volume]' 'now' 'see' 'open "Color and look settings"' 'has Coral' 'press [Coral]' 'see' \
            'press [Screen]' 'has Bigger' 'see' 'open "Settings"' 'in Settings'
    fi
}
state() { echo "  -- $1"; { echo "== $1 $(date '+%T.%3N')"; me python3 -I /tools/cold.py state; me python3 -I /tools/first.py engine; } >> "${to}/windows.txt" 2>&1; me python3 -I /tools/cold.py state; }
shot() {
    me rm -f /tmp/shot.png
    me gdbus call --session -d org.gnome.Shell -o /io/github/stoneharborent/Miracle/Pictures \
        -m io.github.stoneharborent.Miracle.Pictures.Take /tmp/shot.png 0 "[0, 0, 1204, 753]" > /dev/null
    podman cp mac:/tmp/shot.png "${to}/$1.png" > /dev/null 2>&1
}
first() { pgrep -o -f '^/usr/lib/miracleos-browser/firefox'; }
waiting() {    # what nobody has read yet, seen from outside the container and without touching anybody
    root ps -eLo pid,ppid,tid,stat,pcpu,wchan:32,comm --sort=-pcpu | head -80 > "${to}/threads-$1.txt"
    nsenter -t "$(first)" -n ss -xap > "${to}/sockets-$1.txt" 2>&1
}
stacks() {    # this stops them for a moment
    for pid in $(first) $(pgrep -u "$(stat -c %u "/proc/$(first)")" -x gnome-shell | head -1); do
        timeout 60 gdb -p "${pid}" -batch -ex 'set pagination off' -ex 'thread apply all bt 45' > "${to}/stack-$1-${pid}.txt" 2>&1
    done
}
why() {    # why ROUND: everything that could say why, and what brings it back
    to="${out}/round-$1"; mkdir -p "${to}"
    waiting now; state "at once"; shot screen
    sleep 10; waiting later; state "ten seconds later"
    stacks now; sleep 2; state "after it was stopped for a moment"
    me python3 -I /tools/poke.py key Shift > /dev/null 2>&1; sleep 2; state "after a key"
    me python3 -I /tools/first.py activate; sleep 2; state "asked from inside the engine"; shot asked
    me gio open "http://127.0.0.1:8000/page.html?older" > /dev/null 2>&1; sleep 6; state "with a link"; shot link
    me gio open "http://127.0.0.1:8000/page.html?newer" > /dev/null 2>&1; sleep 6; state "with another link"; shot link-2
    stacks later
    agent 'open "web"' 'now' | grep -E "^(ok|FAIL)" | cut -c1-200; state "by the agent once more"; shot last
    root journalctl --no-pager -o short-precise --since "${from}" > "${to}/journal.txt"
}
round=0 lost=0
while [ $(( $(date +%s) - began )) -lt $(( 60 * ${minutes:-20} )) ]; do
    round=$((round + 1)) from="$(date '+%F %T')"
    if ! fresh; then echo "round ${round}: the desktop didn't start"; root journalctl --no-pager --since "${from}" | tail -40; continue; fi
    before
    said="$(agent 'open "web"' | grep -E '^(ok|FAIL)')"
    echo "round ${round} $(date +%T): ${said:0:130}"
    if [ "${round}" = 1 ]; then to="${out}/round-1-good"; mkdir -p "${to}"; sleep 1; state "a good one"; shot screen; waiting good; fi
    case "${said}" in ok*'"Browse"'*) continue;; esac
    lost=$((lost + 1)); why "${round}"
    [ "${lost}" -lt 4 ] || break
done
root journalctl --no-pager -o short-precise --since "${from}" > "${out}/journal-last.txt"
echo ""
echo "${lost} of ${round} first starts without a window"
echo "${failures} problem(s)"
