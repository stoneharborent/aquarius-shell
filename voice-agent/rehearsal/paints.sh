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
pid() { pgrep -o -f "[-]p ${files}"; }
said() { me qs -p "${files}" log 2> /dev/null | sed 's/\x1b\[[0-9;]*m//g'; }
dirty() {    # what was new in its last pictures
    sed -E 's/0x[0-9a-f]+/0x/g; s/^.*qt.quick.dirty: +//' | sort | uniq -c | sort -rn | head -14 | cut -c1-250 | sed 's/^/       /'
}
looked=0
rest() {    # rest WHAT: how it is when nobody has done anything for some seconds
    sleep 3
    if me python3 -I /tools/paints.py 3 "$@"; then return 0; fi
    local lines; lines="$(said | wc -l)"; sleep 2
    echo "     in two seconds it said:"; said | tail -n "+$((lines + 1))" > /tmp/new.txt; wc -l < /tmp/new.txt; dirty < /tmp/new.txt
    return 3
}
look() {    # look NAME: everything about it, once
    local to="${out}/$1"; mkdir -p "${to}"; looked=1
    said | tail -n 4000 > "${to}/said.txt"
    top -H -b -n 2 -d 2 -p "$(pid)" > "${to}/threads.txt"; awk '/^top/ {n++} n == 2 && $9 > 0' "${to}/threads.txt" | tail -n +7 | head -12 | cut -c1-110
    timeout 5 strace -f -tt -s 60 -p "$(pid)" -o "${to}/strace.txt" > /dev/null 2>&1; wc -l "${to}/strace.txt"
    awk '{print $3}' "${to}/strace.txt" | sed 's/(.*//' | sort | uniq -c | sort -rn | head -12
    for n in 1 2 3; do timeout 60 gdb -p "$(pid)" -batch -ex 'set pagination off' -ex 'thread apply all bt 40' > "${to}/stack-${n}.txt" 2>&1; done
    whole_screen "${to}/screen-1"; sleep 0.4; whole_screen "${to}/screen-2"
}
try() {    # as in hands.sh, only that nobody reads the pictures
    local name="$1"; shift
    me mkdir -p "/tmp/keep/${name}"
    me "${tells[@]}" timeout 150 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js --keep "/tmp/keep/${name}" "$@" 2> /dev/null | grep "^FAIL" | cut -c1-160 | sed "s/^/  ${name}: /"
    rest "after ${name}" || [ "${looked}" = 1 ] || look "${name}"
}
is_there() { :; }
sed -n '/^try calculator/,/^try web/p' "${here}/hands.sh" | sed '$d' > /tmp/exact.sh
say "At rest"
rest "nothing is open"
say "The tries of hands.sh"
# shellcheck source=/dev/null
. /tmp/exact.sh
said > "${out}/said-all.txt"; wc -l "${out}/said-all.txt"

say "What changes it"
rest "still"
me python3 -I /tools/poke.py move 1190 740; rest "with the mouse in the corner"
me python3 -I /tools/paints.py front miracleos-files; rest "with Files in front"
me python3 -I /tools/poke.py move 600 700; rest "with Files in front, the mouse in it"
me python3 -I /tools/poke.py move 1190 740; me python3 -I /tools/paints.py front org.gnome.TextEditor; rest "with the Text Editor in front"

say "Browse's first window while Files paints"
me timeout 40 python3 -I /tools/cold.py start 12
me python3 -I /tools/paints.py browse; rest "with Browse"
kill -STOP "$(pid)"; sleep 2; echo "Files stands still:"; me python3 -I /tools/paints.py browse; kill -CONT "$(pid)"

fresh() {    # fresh WHAT VARIABLE...: Files from the start, with two windows
    local what="$1"; shift
    me qs -p "${files}" kill > /dev/null 2>&1; sleep 1
    me "${tells[@]}" "$@" miracleos-files "${home}"; sleep 4; rest "${what}, one window"
    me miracleos-files "${home}/Downloads"; sleep 3; rest "${what}, two windows"
}
say "Files from the start"
fresh "as always" A=1
fresh "painted by Qt itself" QT_QUICK_BACKEND=software
fresh "without our setting for hidden windows" QT_WAYLAND_FRAME_CALLBACK_TIMEOUT=100
root journalctl --no-pager -o short-precise > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
