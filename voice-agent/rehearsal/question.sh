#!/usr/bin/env bash
# =============================================================================
# question.sh: throwaway. Who has the keyboard while Files asks its question?
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
image="$1" program="$2" out="$3"
mkdir -p "${out}" /tmp/tools && cp "${program}" /tmp/tools/agent
cp "${here}"/*.py "${here}/../agent/ask.js" "${here}/../agent/apps.py" /tmp/tools/ && chmod -R a+rX /tmp/tools
start "${image}" /tmp/tools || exit 1
me gsettings set org.gnome.desktop.interface toolkit-accessibility true
log_in || exit 1
hold
me mkdir -p "${home}/Shoot Day 3"
me python3 -I /tools/apps.py | me tee /tmp/apps.json > /dev/null
(me timeout 900 busctl --user monitor --match "interface='org.freedesktop.Notifications'" > "${out}/notes.txt" 2>&1 &)

stamp() { echo "    [$(($(date +%s%3N) % 1000000))] $*"; }
watch() { (me timeout "$(($2 + 15))" /tools/agent miracle watch "$2" > "${out}/$1.log" 2>&1 &); sleep 1.5; }
key() { stamp "$*"; me python3 -I /tools/poke.py key "$@" > /dev/null; stamp "done"; }
hands() {
    me mkdir -p "/tmp/keep/$1"
    me timeout 100 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js --keep "/tmp/keep/$1" "${@:2}" \
        | while IFS= read -r line; do echo "    [$(($(date +%s%3N) % 1000000))] ${line}"; done
}
seen() { sleep 1; sed 's/^/  /' "${out}/$1.log"; }

say "opening it"
hands open 'open "Home"' 'has row:Shoot Day 3' 'press [row:Shoot Day 3]'
sleep 2

for n in 1 2 3 4 5 6; do
    say "only keys, ${n}"
    watch "keys-${n}" 11
    key Shift Delete; sleep 3; key Escape; sleep 3
    seen "keys-${n}"
done
for n in 1 2 3; do
    say "a note comes and goes meanwhile, ${n}"
    watch "note-${n}" 22
    key Shift Delete; sleep 2; stamp "note"
    me notify-send --app-name=Probe --expire-time=1500 "A note" "that goes away by itself"; sleep 11; key Escape; sleep 3
    seen "note-${n}"
done
for n in 1 2 3; do
    say "a note goes away meanwhile, ${n}"
    watch "before-${n}" 22
    stamp "note"; me notify-send --app-name=Probe --expire-time=4000 "A note" "that goes away by itself"; sleep 1
    key Shift Delete; sleep 11; key Escape; sleep 3
    seen "before-${n}"
done
for n in 1 2 3 4; do
    say "with the hands, ${n}"
    watch "hands-${n}" 45
    hands "hands-${n}" 'press shift+delete' 'has for good?' 'now' 'press [Keep it]' 'lacks for good?' 'now' 'press shift+delete' 'now' 'press escape' 'lacks for good?'
    me pkill -f 'miracle watch'
    seen "hands-${n}"
done
say "notes"
grep -c 'Member=Notify' "${out}/notes.txt"
root journalctl -b --no-pager > "${out}/journal.txt"
say "done, ${failures} problem(s)"
