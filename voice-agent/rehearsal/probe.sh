#!/usr/bin/env bash
# =============================================================================
# probe.sh: how the real image behaves in the places the talk key needs
# =============================================================================
#     probe.sh IMAGE PROGRAM OUTPUT_FOLDER
#
# Notes that stay and change, a shortcut that is held down, the keyring, a
# program that systemd keeps, the internet. Only to look at.
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
image="$1" program="$2" out="$3"
mkdir -p "${out}" /tmp/tools && cp "${program}" /tmp/tools/agent
cp "${here}"/*.py "${here}"/*.html "${here}"/../agent/* /tmp/tools/ && chmod -R a+rX /tmp/tools
start "${image}" /tmp/tools || exit 1
me gsettings set org.gnome.desktop.interface toolkit-accessibility true
log_in || exit 1
hold

shot() {    # shot NAME [HEIGHT]: the upper part of the screen
    me rm -f /tmp/shot.png
    me gdbus call --session -d org.gnome.Shell -o /io/github/stoneharborent/Miracle/Pictures \
        -m io.github.stoneharborent.Miracle.Pictures.Take /tmp/shot.png 0 "[0, 0, 1204, ${2:-60}]" > /dev/null
    podman cp mac:/tmp/shot.png "${out}/$1.png" > /dev/null 2>&1
}
note() { me notify-send --app-name=Miracle --icon=audio-input-microphone-symbolic --print-id "$@"; }

say "notes"
id1="$(note --urgency=critical "Listening…" "Press Control-Command-M again when you are done.")"
sleep 2; shot a-listening-2s; sleep 6; shot a-listening-8s
note --urgency=critical --replace-id="${id1}" "One moment…" > /dev/null; sleep 1; shot a-changed-9s
sleep 3
id2="$(note --urgency=critical "Listening…" "Press Control-Command-M again when you are done.")"
sleep 2; note --urgency=critical --replace-id="${id2}" "Go to Downloads and sort it by date" "Working in Files…" > /dev/null
sleep 1; shot b-working-3s
sleep 1; note --urgency=normal --replace-id="${id2}" "24 times 18 is 432." > /dev/null
sleep 1; shot b-answer-1s; sleep 4; shot b-answer-5s; sleep 4; shot b-answer-9s
me miracleos-desktop toggle notices > /dev/null; sleep 2; shot b-list 700; me miracleos-desktop toggle notices > /dev/null
echo "  ids ${id1} ${id2}"

say "the shortcut"
keys=org.gnome.settings-daemon.plugins.media-keys
path=/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings
me gsettings get "${keys}" custom-keybindings
for part in "name Probe" "command sh -c 'date +%s.%N >> /tmp/presses; env > /tmp/env'" "binding <Control><Super>m"; do
    me gsettings set "${keys}.custom-keybinding:${path}/miracle-agent/" "${part%% *}" "${part#* }"
done
me gsettings set "${keys}" custom-keybindings "['${path}/aquarius-dictate/', '${path}/miracle-agent/']"
sleep 2
me python3 -I /tools/poke.py key Control Super m > /dev/null; sleep 1
echo "  a short press: $(me wc -l /tmp/presses)"
me python3 -I /tools/poke.py keep 2 Control Super m > /dev/null; sleep 1
echo "  and one of two seconds: $(me wc -l /tmp/presses)"
me cat /tmp/presses
me sort /tmp/env | grep -v "^LS_COLORS" | cut -c1-160 | sed 's/^/    /'
me python3 -I /tools/poke.py key Control Super d > /dev/null; sleep 2; shot c-dictation

say "the keyring"
me sh -c 'printf pretend-secret | timeout 25 secret-tool store --label="Pretend key" service miracle-agent account claude; echo "store: $?"'
shot d-keyring 700
me sh -c 'timeout 10 secret-tool lookup service miracle-agent account claude; echo " lookup: $?"; timeout 10 secret-tool clear service miracle-agent account claude; echo "clear: $?"; timeout 10 secret-tool lookup service miracle-agent account claude; echo "after: $?"'
root journalctl -b --no-pager | grep -i "oo7\|keyring\|secret" | tail -20

say "a program that systemd keeps"
me systemd-run --user --quiet --collect --unit=miracle-agent-brain -p NoNewPrivileges=yes -p PartOf=graphical-session.target \
    -p UMask=0077 -p MemoryMax=600M -p TimeoutStopSec=5 python3 -I -c 'import os, time; print(os.environ.get("XDG_RUNTIME_DIR"), flush=True); time.sleep(300)'
sleep 1; me systemctl --user show miracle-agent-brain -p ActiveState,SubState,MainPID,MemoryCurrent
me systemctl --user stop miracle-agent-brain; me systemctl --user show miracle-agent-brain -p ActiveState,LoadState

say "the internet"
root cat /etc/systemd/resolved.conf.d/pretend.conf
me curl -sS -o /dev/null -w '  example.com: %{http_code} after %{time_total} s\n' https://example.com
me curl -sS -o /dev/null -w '  api.anthropic.com without a key: %{http_code} after %{time_total} s\n' https://api.anthropic.com/v1/models
me python3 -I /tools/apps.py | me tee /tmp/apps.json > /dev/null
for page in 'search https://duckduckgo.com/?q=Nikon%20ZR%20firmware' 'maker https://downloadcenter.nikonimglib.com/en/index.html'; do
    name="${page%% *}"
    me mkdir -p "/tmp/keep/${name}"
    me timeout 60 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js --keep "/tmp/keep/${name}" "open \"${page#* }\"" 'wait 6000' 'now' 'see' > "${out}/${name}.log"
    podman cp "mac:/tmp/keep/${name}" "${out}/${name}" > /dev/null 2>&1
    grep -c '^    #' "${out}/${name}.log"
done

root journalctl -b --no-pager > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
