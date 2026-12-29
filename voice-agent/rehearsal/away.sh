#!/usr/bin/env bash
# Throwaway: windows that somebody has put away, and windows of another project.
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
image="$1" program="$2" out="$3"
mkdir -p "${out}" /tmp/tools && cp "${program}" /tmp/tools/agent
cp "${here}/poke.py" "${here}/page.html" "${here}/../agent/ask.js" "${here}/../agent/apps.py" /tmp/tools/ && chmod -R a+rX /tmp/tools
start "${image}" /tmp/tools || exit 1
me gsettings set org.gnome.desktop.interface toolkit-accessibility true
me tee "${home}/.config/miracleos/desktop.json" > /dev/null <<'JSON'
{"project":"short-film","projects":{
  "short-film":{"name":"Short film","apps":["miracleos-files","org.gnome.TextEditor"]},
  "novel":{"name":"Novel","apps":["org.gnome.TextEditor","miracleos-browser"]}}}
JSON
log_in || exit 1
hold
start_page
me python3 -I /tools/apps.py | me tee /tmp/apps.json > "${out}/apps.json"
me gsettings get org.gnome.desktop.wm.keybindings minimize

state() {
    me miracleos-desktop status 2> /dev/null | tail -n 1 > "${out}/status.json"
    python3 -I - "${out}/status.json" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
print("  state:", s["project"], "| windows", {p["name"]: p["windows"] for p in s["projects"]}, "| hidden", s["hidden"], "| here", {a["id"]: ("front" if a["front"] else "", a["windows"]) for a in s["apps"] if a["windows"]})
PY
    me /tools/agent miracle look > "${out}/look.json"
    python3 -I - "${out}/look.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
print("  tops:", " / ".join(t[0].split(".")[-1] + " “" + t[1][:26] + "”" + (" front" if t[2] else "") + (" AWAY" if t[3] else "") for t in d["tops"]))
print("  door:", " / ".join(w[1].split(".")[-1] + " “" + w[2][:26] + "”" for w in d["windows"]))
PY
}
orders() { me timeout 100 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js "$@" 2>&1 | grep -v '"event":"\(picture\|did\)"' | cut -c1-230; }
away() { me python3 -I /tools/poke.py key Super "$1"; sleep 1.5; }
to() { me miracleos-desktop project "$1" none; sleep 4; }

say "put away with the keys, and opened again"
key=m
for app in "Text Editor" "Calculator" "Files" "Sound settings" "web"; do
    echo "-- ${app}, with ${key}"
    orders "open \"${app}\""
    away "${key}"; state
    orders 'now'
    orders "open \"${app}\"" 'now'
    state
    [ "${key}" = m ] && key=h || key=m
done
whole_screen "${out}/1-all"
echo "-- all of them away"
for _ in 1 2 3 4 5; do away h; done
state; whole_screen "${out}/2-away"
orders 'now' 'open "Calculator"' 'press [2]' 'has 2'
state

say "in another project"
to novel; state; whole_screen "${out}/3-novel"
for app in "Text Editor" "Calculator" "Files" "Sound settings" "web"; do
    echo "-- ${app}"
    orders "open \"${app}\"" 'now'
    state
done
whole_screen "${out}/4-novel-open"
echo "-- back in the first"
to short-film; state; whole_screen "${out}/5-short-film"
echo "-- and in the second once more"
to novel; state; whole_screen "${out}/6-novel-again"

say "the same with the icons' own commands, without the agent"
me pkill -f gnome-text-editor; me pkill -f gnome-calculator; me pkill -f files.qml; me pkill -f miracleos/browser; me pkill -f firefox; sleep 4
to short-film; state
for program in gnome-text-editor gnome-calculator miracleos-files miracleos-browser; do
    echo "-- ${program}"
    to short-film
    (me "${program}" > /dev/null 2>&1 &); sleep 6; state
    to novel; state
    (me "${program}" > /dev/null 2>&1 &); sleep 6; state
done
whole_screen "${out}/7-icons"
to short-film; state; whole_screen "${out}/8-icons-back"
root journalctl -b --no-pager > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
