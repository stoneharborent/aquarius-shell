#!/usr/bin/env bash
# =============================================================================
# cold.sh: does Browse always show its window? (a throwaway question)
# =============================================================================
#     cold.sh IMAGE PROGRAM OUTPUT_FOLDER
#
# Starts it from cold again and again, by the agent and without it. When its
# window doesn't come, everything that could say why is written down.
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
image="$1" program="$2" out="$3"
mkdir -p "${out}" /tmp/tools && cp "${program}" /tmp/tools/agent
cp "${here}/poke.py" "${here}/cold.py" "${here}/page.html" "${here}/../agent/ask.js" "${here}/../agent/apps.py" /tmp/tools/ && chmod -R a+rX /tmp/tools
(apt-get update -q && apt-get install -yq gdb) > /dev/null 2>&1; command -v gdb
start "${image}" /tmp/tools || exit 1
me gsettings set org.gnome.desktop.interface toolkit-accessibility true
root sh -c 'mkdir -p /etc/systemd/journald.conf.d; printf "[Journal]\nRateLimitIntervalSec=0\nRateLimitBurst=0\n" > /etc/systemd/journald.conf.d/all.conf; systemctl restart systemd-journald'
log_in || exit 1
hold
start_page
me python3 -I /tools/apps.py | me tee /tmp/apps.json > /dev/null
(me python3 -I /tools/cold.py watch > "${out}/watch.txt" 2>&1 &)
agent() { me "${more[@]}" timeout 150 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js "$@" 2> /dev/null; }
more=(env)
agent 'open "Calculator"' 'open "Text Editor"' 'open "Home"' 'open "Color and look settings"' 'press [Coral]' 'press [Screen]' 'open "Settings"' | grep -E "^(ok|FAIL)"

# With everything the browser and the system say to each other, in every second computer.
case "${FOLDER:-cold}" in *-2*) more=(env WAYLAND_DEBUG=client MOZ_LOG=timestamp,Widget:5,WidgetWayland:5); echo "It tells everything.";; esac

any() { root pgrep -f '^/usr/lib/miracleos-browser/firefox'; }
away() {
    root pkill -TERM -o -f '^/usr/lib/miracleos-browser/firefox' ; for _ in $(seq 60); do any > /dev/null || break; sleep 0.1; done
    if any > /dev/null; then echo "  it didn't end"; root pkill -KILL -f '^/usr/lib/miracleos-browser/firefox'; sleep 1; fi
    me rm -rf "${home}/.local/share/miracleos/browser" "${home}/.cache/miracleos/browser"
}
why() {    # why ROUND: everything that could say why
    local to="${out}/round-$1"; mkdir -p "${to}"
    me python3 -I /tools/cold.py state | tee "${to}/windows.txt"
    me rm -f /tmp/shot.png
    me gdbus call --session -d org.gnome.Shell -o /io/github/stoneharborent/Miracle/Pictures \
        -m io.github.stoneharborent.Miracle.Pictures.Take /tmp/shot.png 0 "[0, 0, 1204, 753]" > /dev/null
    podman cp mac:/tmp/shot.png "${to}/screen.png" > /dev/null 2>&1
    root ps -eLo pid,ppid,tid,stat,pcpu,wchan:32,comm --sort=-pcpu | head -60 > "${to}/threads.txt"
    # Seen from outside the container.
    for pid in $(pgrep -f '^/usr/lib/miracleos-browser/firefox$'); do
        timeout 60 gdb -p "${pid}" -batch -ex 'set pagination off' -ex 'thread apply all bt 40' > "${to}/stack-${pid}.txt" 2>&1
    done
}
ends=$(( $(date +%s) + 60 * ${minutes:-14} )) round=0 lost=0
while [ "$(date +%s)" -lt "${ends}" ]; do
    round=$((round + 1)); away
    if [ $((round % 3)) = 0 ]; then sync; echo 3 > /proc/sys/vm/drop_caches; how="nothing in memory"; else how=""; fi
    from="$(date '+%F %T')"
    if [ $((round % 2)) = 0 ]; then said="$(agent 'open "web"' | grep -E '^(ok|FAIL)')"; else said="$(me "${more[@]}" python3 -I /tools/cold.py start 12)"; fi
    echo "round ${round} ${from#* } ${how}: ${said:0:130}"
    case "${said}" in ok*) continue;; esac
    lost=$((lost + 1)); why "${round}"
    # Does it come by itself, or when somebody asks again?
    sleep 15; echo "  15 seconds later:"; me python3 -I /tools/cold.py state | tee "${out}/round-${round}/windows-later.txt"
    agent 'open "http://127.0.0.1:8000/page.html?older"' 'open "web"' | grep -E "^(ok|FAIL)"
    sleep 1; me python3 -I /tools/cold.py state | tee "${out}/round-${round}/windows-asked.txt"
    root journalctl --no-pager -o short-precise --since "${from}" > "${out}/round-${round}/journal.txt"
    [ "${lost}" -lt 6 ] || break
done
root journalctl -b --no-pager | grep -v "miracleos-browser\[" > "${out}/journal.txt"
echo ""
echo "${lost} of ${round} rounds without a window"
echo "${failures} problem(s)"
