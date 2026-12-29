#!/usr/bin/env bash
# Throwaway: windows of another project, with the mended hands, and with the desktop's own icons.
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
image="$1" program="$2" out="$3"
mkdir -p "${out}" /tmp/tools && cp "${program}" /tmp/tools/agent
cat > /tmp/tools/sizes.py <<'PY'
# How Firefox has written down its windows.
import glob, json, os, struct
def plain(path):
    raw = open(path, "rb").read(); size, = struct.unpack("<I", raw[8:12]); data = raw[12:]; out = bytearray(); i = 0
    while i < len(data):
        t = data[i]; i += 1; n = t >> 4
        if n == 15:
            while True:
                b = data[i]; i += 1; n += b
                if b != 255: break
        out += data[i:i+n]; i += n
        if i >= len(data): break
        at = data[i] | data[i+1] << 8; i += 2; m = t & 15
        if m == 15:
            while True:
                b = data[i]; i += 1; m += b
                if b != 255: break
        for _ in range(m + 4): out.append(out[-at])
    return json.loads(out)
home = os.path.expanduser("~/.local/share/miracleos/browser")
for f in sorted(glob.glob(home + "/sessionstore.jsonlz4") + glob.glob(home + "/sessionstore-backups/*.jsonlz4*")):
    s = plain(f)
    print("  kept:", os.path.basename(f), [(w.get("sizemode"), w.get("sizemodeBeforeMinimized"), len(w.get("tabs", []))) for w in s.get("windows", [])], "closed", len(s.get("_closedWindows", [])))
PY
cat > /tmp/tools/entries.py <<'PY'
# What a click on an app's icon runs, and what its desktop entry says about windows.
import re, sys
from gi.repository import Gio, GLib
for name in sys.argv[1:]:
    app = next((a for a in Gio.AppInfo.get_all() if a.get_id() == name + ".desktop"), None)
    if not app: continue
    kf = GLib.KeyFile(); kf.load_from_file(app.get_filename(), GLib.KeyFileFlags.NONE)
    words = [w for w in GLib.shell_parse_argv(app.get_commandline())[1] if not re.fullmatch("%[A-Za-z]", w)]
    single = any(k in ("SingleMainWindow", "X-GNOME-SingleMainWindow") for k in kf.get_keys("Desktop Entry")[0])
    print(name, "more" if "new-window" in app.list_actions() else "-", "single" if single else "-", *words)
PY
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
me python3 -I /tools/apps.py | me tee /tmp/apps.json > "${out}/apps.json"

state() {
    me miracleos-desktop status 2> /dev/null | tail -n 1 > "${out}/status.json"
    python3 -I - "${out}/status.json" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
print("  state:", s["project"], "| windows", {p["name"]: p["windows"] for p in s["projects"]}, "| hidden", s["hidden"], "| here", {a["id"]: ("front" if a["front"] else "", a["windows"]) for a in s["apps"] if a["windows"]}, "| notices", s["notices"])
PY
    me /tools/agent miracle look > "${out}/look.json"
    python3 -I - "${out}/look.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
print("  tops:", " / ".join(t[0].split(".")[-1] + " “" + t[1][:26] + "”" + (" front" if t[2] else "") + (" AWAY" if t[3] else "") for t in d["tops"]))
print("  door:", " / ".join(w[1].split(".")[-1] + " “" + w[2][:26] + "”" for w in d["windows"]))
PY
}
orders() { me timeout 100 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js "$@" 2>&1 | grep -v '"event":"\(picture\|did\|app\)"\|^Done' | cut -c1-200; }
away() { me python3 -I /tools/poke.py key Super "$1" > /dev/null; sleep 1.5; }
click() { me python3 -I /tools/poke.py click "$1" "$2" > /dev/null; }
to() { me miracleos-desktop project "$1" none; sleep 4; }

say "the desktop answers"
time me miracleos-desktop status > /dev/null 2>&1
me miracleos-desktop nonsense a b; echo "nonsense: $?"

say "in the first project"
orders 'open "Text Editor"' 'type "first project"' 'open "Calculator"' 'press [2]' 'open "Files"' 'open "web"' 'open "Characters"' 'now'
state
say "in the second one"
to novel
for app in "Text Editor" "Calculator" "Files" "web" "Characters"; do
    orders "open \"${app}\"" 'now'
    state
done
orders 'open "Text Editor"' 'lacks first project' 'type "second project"' 'open "Calculator"' 'press [3]'
whole_screen "${out}/1-novel"
say "back in the first: the ones from here"
to short-film; state
orders 'open "Text Editor"' 'has first project' 'open "Calculator"' 'has field: 2' 'open "Files"' 'open "web"'
state; whole_screen "${out}/2-short-film"
say "all of them away, and again"
for _ in 1 2 3 4 5; do away h; done
state
orders 'open "Text Editor"' 'has first project' 'open "Calculator"' 'has field: 2' 'open "Files"' 'open "web"'
state; whole_screen "${out}/3-again"

say "the desktop's own icons: Text Editor"
end_all() { me pkill -f gnome-text-editor; me pkill -f gnome-calculator; me pkill -f files.qml; me pkill -f gnome-characters; me pkill -f org.gnome.Characters; me systemctl --user stop 'app-miracleos\x2dbrowser-*.scope'; sleep 4; }
end_all; to short-film; state
click 252 24; sleep 6; state
to novel; state
click 185 24; sleep 6; state; whole_screen "${out}/4-icon-novel"
click 185 24; sleep 6; state

say "Browse, ended while it is put away"
end_all; to novel; me python3 -I /tools/sizes.py
click 227 24; sleep 10; state
to short-film; sleep 18; me python3 -I /tools/sizes.py
me systemctl --user stop 'app-miracleos\x2dbrowser-*.scope'; sleep 3; me python3 -I /tools/sizes.py
to novel
click 227 24; sleep 10; state; whole_screen "${out}/5-browse"
click 227 24; sleep 3; state

say "every other app, started again in a second project"
end_all; to short-film
list=(org.gnome.Characters org.gnome.baobab org.gnome.DiskUtility org.gnome.Papers org.gnome.Loupe org.gnome.font-viewer org.gnome.Logs org.gnome.Software org.gnome.SystemMonitor org.gnome.tweaks ca.desrt.dconf-editor org.gnome.FileRoller org.gnome.TextEditor org.gnome.Calculator)
me python3 -I /tools/entries.py "${list[@]}" > /tmp/entries; cat /tmp/entries
each() { while read -r -u 9 name _ _ words; do
    # shellcheck disable=SC2086
    (me ${words} > /dev/null 2>&1 &); sleep 5
    me /tools/agent miracle look > "${out}/look.json"
    python3 -I - "${out}/look.json" "${name}" <<'PY'
import json, sys
d = json.load(open(sys.argv[1])); n = sys.argv[2].split(".")[-1].lower()
print(f"  {sys.argv[2]}:", " / ".join(t[0].split(".")[-1] + (" front" if t[2] else "") + (" AWAY" if t[3] else "") for t in d["tops"] if n[:6] in t[0].lower() or (n == "systemmonitor" and "monitor" in t[0].lower())), "| shows:", sum(n[:6] in w[1].lower() or (n == "systemmonitor" and "monitor" in w[1].lower()) for w in d["windows"]))
PY
done 9< /tmp/entries; }
each
to novel; say "again, in the second"; each
state; whole_screen "${out}/6-each"
root journalctl -b --no-pager > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
