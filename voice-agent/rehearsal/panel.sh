#!/usr/bin/env bash
# =============================================================================
# panel.sh: throwaway. Who has the keyboard while the save panel is up?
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
me mkdir -p "${home}/Shoot Day 3" "${home}/Documents"
me python3 -I /tools/apps.py | me tee /tmp/apps.json > /dev/null

watch() { (me timeout "$(($2 + 15))" /tools/agent miracle watch "$2" > "${out}/$1.log" 2>&1 &); sleep 1.5; }
hands() {
    me mkdir -p "/tmp/keep/$1"
    me timeout 140 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js --keep "/tmp/keep/$1" "${@:2}" \
        | while IFS= read -r line; do echo "    [$(($(date +%s%3N) % 1000000))] ${line}"; done
}
seen() { me pkill -f 'miracle watch'; sleep 1; sed 's/^/  /' "${out}/$1.log"; }

say "a first page is saved"
hands first 'open "Text Editor"' 'type "one"' 'press ctrl+s' 'has What is it called?' 'press ctrl+a' 'type "probe"' 'press [Save]' 'lacks What is it called?'
for n in 1 2 3 4 5; do
    say "the save panel, ${n}"
    watch "panel-${n}" 100
    hands "panel-${n}" 'press ctrl+t' 'type "two"' 'press ctrl+s' 'now' 'wait 1500' 'press ctrl+a' 'type "probe"' 'press [Save]' 'has Replace' 'now' 'wait 1500' \
        'press escape' 'lacks Replace' 'now' 'press escape' 'lacks What is it called?' 'now'
    seen "panel-${n}"
done
say "Files asks"
hands open 'open "Home"' 'has row:Shoot Day 3' 'press [row:Shoot Day 3]'
for n in 1 2 3 4 5 6; do
    say "with the hands, ${n}"
    hands "hands-${n}" 'press shift+delete' 'now' 'press [Keep it]' 'now' 'press shift+delete' 'now' 'press escape' 'now'
done
root journalctl -b --no-pager > "${out}/journal.txt"
say "done, ${failures} problem(s)"
