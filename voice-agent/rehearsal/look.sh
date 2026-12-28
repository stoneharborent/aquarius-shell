#!/usr/bin/env bash
# =============================================================================
# look.sh: what the agent's eyes see in the apps of the real image
# =============================================================================
#     look.sh IMAGE PROGRAM OUTPUT_FOLDER
#
# Opens each app of the ten test sentences, in the size of a MacBook Neo, and
# writes down what the app tells about its windows, how long that takes, and a
# picture of it. Nothing is decided here: it is to look at.
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
# shellcheck disable=SC2034  # session.sh reads them
image="$1" program="$2" out="$3" screen=2408x1506 scale=2
mkdir -p "${out}" /tmp/tools && cp "${program}" /tmp/tools/agent && cp "${here}/poke.py" "${here}/page.html" /tmp/tools/ && chmod -R a+rX /tmp/tools
start "${image}" /tmp/tools || exit 1
# Our own windows and Firefox only tell about themselves when somebody listens.
me gsettings set org.gnome.desktop.interface toolkit-accessibility true
me bash -s <<'IN'
mkdir -p ~/Downloads ~/Documents/Scripts
cd ~/Downloads || exit
for n in 1 2 3 4 5 6; do echo "take ${n}" > "clip-00${n}.txt"; touch -d "2026-12-0${n} 10:0${n}" "clip-00${n}.txt"; done
echo "INT. KITCHEN - NIGHT" > ../Documents/Scripts/first-draft.txt
IN
log_in || exit 1
hold

look() {    # look NAME [APP]: what the eyes make of it, and a picture
    me timeout 30 /tools/agent miracle look ${2:+"$2"} > "${out}/$1.json" 2> "${out}/$1.err"
    me rm -f /tmp/shot.png
    me gdbus call --session -d org.gnome.Shell -o /io/github/stoneharborent/Miracle/Pictures \
        -m io.github.stoneharborent.Miracle.Pictures.Take /tmp/shot.png 0 '[0, 0, 1204, 753]' > /dev/null
    podman cp mac:/tmp/shot.png "${out}/$1.png" > /dev/null 2>&1
    python3 - "$1" "${out}/$1.json" <<'PY'
import json, sys
print(f"\n---- {sys.argv[1]}")
try:
    d = json.load(open(sys.argv[2]))
except Exception as wrong:
    sys.exit(f"nothing: {wrong}")
for key in ("app", "screens", "windows", "tops", "apps", "ms", "nodes", "partial", "popups", "dialogs"):
    print(f"{key}: {json.dumps(d[key])[:900]}")
print("\n".join(d["items"][:75]))
PY
}
tree() {    # tree NAME APP: everything that an app tells, for later
    me timeout 60 /tools/agent miracle tree "$2" > "${out}/$1.tree.json" 2>> "${out}/$1.err"
    python3 - "${out}/$1.tree.json" <<'PY'
import json, sys
try:
    for w in json.load(open(sys.argv[1])):
        print("  tree:", w["app"], w["pid"], repr(w["window"]), "role", w["role"], w["rect"], w["ms"], "ms", w["nodes"], "nodes", "PARTIAL" if w["partial"] else "")
except Exception as wrong:
    print("no tree:", wrong)
PY
}
poke() { me python3 -I /tools/poke.py "$@"; }
open() { me systemd-run --user --quiet --collect --scope --slice=app.slice gtk-launch "$1"; wait_for 40 shows "$2"; sleep "${3:-3}"; }
shows() { me gdbus call --session -d org.gnome.Shell -o /io/github/stoneharborent/Miracle/Pictures -m io.github.stoneharborent.Miracle.Pictures.Windows | grep -q "\"$1\""; }
close() { me pkill -f "$1"; sleep 1.5; }

say "The empty desktop"
look desktop

say "Calculator"
open org.gnome.Calculator org.gnome.Calculator; look calculator
# Does the stream count in points or in dots? 7 is at a known place.
place() { python3 - "${out}/$1.json" "$2" <<'PY'
import json, re, sys
for line in json.load(open(sys.argv[1]))["items"]:
    if line.startswith(f'{sys.argv[2]}'):
        x, y, w, h = map(int, re.findall(r"-?\d+", line[line.rindex("["):])); print(x + w // 2, y + h // 2); break
PY
}
read -r x y <<< "$(place calculator 'button "7"')"
echo "the 7 is at ${x:-?} ${y:-?}"
poke click "${x:-0}" "${y:-0}"; look calculator-points
me env POKE_BY=2 python3 -I /tools/poke.py click "${x:-0}" "${y:-0}"; look calculator-dots
close gnome-calculator

say "Text Editor"
open org.gnome.TextEditor org.gnome.TextEditor; poke type "buy two SD cards"; look text
poke key Control s; sleep 4; look text-saving; tree text-saving quickshell
poke key Escape; sleep 1; close gnome-text-editor

say "Files"
open org.gnome.Nautilus org.gnome.Nautilus; look files
poke key Control Shift n; sleep 2; look files-new-folder
poke type "Shoot Day 3"; poke key Return; sleep 2; look files-made
poke key Delete; sleep 2; look files-deleted
poke key Control l; sleep 1; poke type "Downloads"; poke key Return; sleep 2; look files-downloads
poke key F10; sleep 1; look files-menu; poke key Escape
close nautilus

say "Settings"
me miracleos-desktop settings sound; sleep 4; look settings-sound miracleos-settings; tree settings-sound quickshell
me miracleos-desktop settings color; sleep 3; look settings-color miracleos-settings; tree settings-color quickshell
me miracleos-desktop status | head -c 1500

say "Web"
start_page; me systemd-run --user --quiet --collect --scope --slice=app.slice firefox --new-window "http://127.0.0.1:8000/page.html" > /dev/null 2>&1 & wait_for 60 shows org.mozilla.firefox; sleep 15
look web; look web-again; tree web Firefox
root journalctl -b --no-pager > "${out}/journal.txt"
echo "${failures} problem(s)"
