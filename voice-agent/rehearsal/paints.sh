#!/usr/bin/env bash
# =============================================================================
# paints.sh: what does our own Files paint while nobody touches it? (a throwaway question)
# =============================================================================
#     paints.sh IMAGE PROGRAM OUTPUT_FOLDER
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
image="$1" program="$2" out="$3"
mkdir -p "${out}" /tmp/tools && cp "${program}" /tmp/tools/agent
cp "${here}/poke.py" "${here}/cold.py" "${here}/paints.py" "${here}/page.html" "${here}/../agent/ask.js" "${here}/../agent/apps.py" /tmp/tools/ && chmod -R a+rX /tmp/tools
(apt-get update -q && apt-get install -yq gdb strace) > /dev/null 2>&1; command -v gdb strace
start "${image}" /tmp/tools || exit 1
me gsettings set org.gnome.desktop.interface toolkit-accessibility true
me bash -s <<'IN'
mkdir -p ~/Downloads ~/Documents
cd ~/Downloads || exit
for n in 1 2 3 4 5 6; do echo "take ${n}" > "clip-00${n}.txt"; touch -d "2026-12-0${n} 10:0${n}" "clip-00${n}.txt"; done
IN
root sh -c 'sed -i "s|--headless|--headless --unsafe-mode|" /etc/systemd/user/org.gnome.Shell@.service.d/pretend.conf'
root systemctl stop "user@${id}.service"; root systemctl start "user@${id}.service"
log_in || exit 1
hold; start_page
me python3 -I /tools/apps.py | me tee /tmp/apps.json > "${out}/apps.json"
files=/usr/share/aquarius-shell/files.qml
# Files says of each of its pictures what was new in it.
tells=(env QT_LOGGING_RULES=qt.quick.dirty.debug=true)
agent() { me "${tells[@]}" timeout 150 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js "$@" 2> /dev/null; }
said() { me qs -p "${files}" log 2> /dev/null | sed 's/\x1b\[[0-9;]*m//g'; }
dirty() {    # what was new in its last pictures
    sed -E 's/0x[0-9a-f]+/0x/g; s/^.*qt.quick.dirty: +//' | sort | uniq -c | sort -rn | head -14 | cut -c1-250 | sed 's/^/       /'
}
rest() {    # rest WHAT: how it is when nobody has done anything for some seconds
    sleep 3
    if me python3 -I /tools/paints.py 3 "$@"; then return 0; fi
    local lines; lines="$(said | wc -l)"; sleep 2
    echo "     in two seconds it said:"; said | tail -n "+$((lines + 1))" > /tmp/new.txt; wc -l < /tmp/new.txt; dirty < /tmp/new.txt
    return 3
}
try() {    # as in hands.sh, only that nobody reads the pictures
    local name="$1"; shift
    me mkdir -p "/tmp/keep/${name}"
    me "${tells[@]}" timeout 150 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js --keep "/tmp/keep/${name}" "$@" 2> /dev/null | grep "^FAIL" | cut -c1-160 | sed "s/^/  ${name}: /"
    rest "after ${name}"
}
is_there() { :; }
sed -n '/^try calculator/,/^try web/p' "${here}/hands.sh" | sed '$d' > /tmp/exact.sh
say "At rest"
rest "nothing is open"
say "The tries of hands.sh"
# shellcheck source=/dev/null
. /tmp/exact.sh

say "Browse, opened for the first time, with two windows of Files behind it"
first_start() {
    root pkill -KILL -f '^/usr/lib/miracleos-browser/firefox'; sleep 1.5
    me rm -rf .cache/miracleos .local/share/miracleos/browser .cache/mozilla
    me timeout 40 python3 -I /tools/cold.py start 8 > /dev/null; sleep 3
    me python3 -I /tools/paints.py browse
}
starts() {    # starts HOW_OFTEN WHAT VARIABLE...
    local often="$1" what="$2" hidden=0 now; shift 2
    me qs -p "${files}" kill > /dev/null 2>&1; sleep 1
    me "${tells[@]}" env "$@" miracleos-files "${home}" > /dev/null 2>&1; sleep 4
    me env "$@" miracleos-files "${home}/Downloads" > /dev/null 2>&1; sleep 3; rest "${what}"
    for n in $(seq "${often}"); do
        now="$(first_start)"; echo "     ${n}: ${now}"
        case "${now}" in *hidden*) hidden=$((hidden + 1));; esac
    done
    echo "  ${what}: ${hidden} of ${often} hidden"
}
starts 10 "Files as my test started it so far" -u QT_WAYLAND_FRAME_CALLBACK_TIMEOUT
starts 10 "Files with the setting" A=1
root journalctl --no-pager -o short-precise > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
