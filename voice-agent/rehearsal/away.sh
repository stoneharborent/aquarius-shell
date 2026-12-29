#!/usr/bin/env bash
# Throwaway: what the hands do when everything is put away, in both projects.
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


start_page
each() { say "$1"; shift; orders "$@"; state; }
each "in the first project" 'open "Text Editor"' 'type "first project"' 'open "Calculator"' 'press [2]' 'open "Files"' 'open "web"'
to novel
each "in the second one" 'open "Text Editor"' 'lacks first project' 'type "second project"' 'open "Calculator"' 'lacks field: 2' 'press [3]' 'open "Files"' 'open "web"' \
    'press ctrl+l' 'type "127.0.0.1:8000/page.html?second"' 'press enter' 'has C 3.21'
to short-film
for _ in 1 2 3 4; do away h; done; state
each "all of them away, and nobody has clicked in the desktop yet" 'open "Text Editor"' 'now'
to novel; to short-film; state
click 600 24; sleep 1
for _ in 1 2 3 4; do away h; done; state
each "all of them away, after a click in the bar" 'open "Text Editor"' 'has first project' 'open "Calculator"' 'has field: 2' 'open "Files"' 'open "web"'
whole_screen "${out}/1-again"

say "a page, while Browse is put away here and in the other project"
away h; state
orders 'open "http://127.0.0.1:8000/page.html?first"' 'has C 3.21' 'now'; state
away h
orders 'open "http://127.0.0.1:8000/page.html?once-more"' 'has C 3.21' 'now'; state
whole_screen "${out}/2-page"
say "a folder, while everything is put away"
for _ in 1 2 3 4; do away h; done
orders 'open "Downloads"' 'now'; state

say "Browse was put away when it ended"
orders 'open "web"' 'now'; away h; sleep 17; state
me systemctl --user stop 'app-miracleos\x2dbrowser-*.scope'; sleep 4
orders 'open "web"' 'now'; state; whole_screen "${out}/3-came-back"

say "and the other project is as it was"
to novel; state
orders 'open "Text Editor"' 'has second project' 'open "Calculator"' 'has field: 3'
root journalctl -b --no-pager > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
