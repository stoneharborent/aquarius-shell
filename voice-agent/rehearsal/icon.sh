#!/usr/bin/env bash
# Throwaway: does Browse start from its icon, and does it come back hidden?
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
    print("  kept:", os.path.basename(f), [(w.get("sizemode"), w.get("workspaceID"), len(w.get("tabs", []))) for w in s.get("windows", [])], "closed", len(s.get("_closedWindows", [])))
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
{"project":"novel","projects":{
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
places() { me systemctl --user list-units --plain --no-legend 'app-miracleos*' 'run-*' | cut -c1-150 | sed 's/^/  place: /'; }
fox() { me pgrep -f '^/usr/lib/miracleos-browser/firefox' | head -1; }
stop_fox() { me systemctl --user stop 'app-miracleos\x2dbrowser-*.scope'; sleep 3; echo "  still running: $(fox)"; }

say "Browse's icon as it is"
rpm -q systemd 2> /dev/null; me systemd-run --version | head -1
click 227 24; sleep 12; state; places; whole_screen "${out}/1-as-it-is"
echo "  the same words as the desktop has them, and what they say:"
me sh -c 'place="app-miracleos\\x2dbrowser-$$.scope"; exec systemd-run --user --scope --quiet --collect --expand-environment=no --slice=app.slice --unit="$place" -- miracleos-browser'; echo "  ended with $?"
sleep 6; echo "  firefox: $(fox)"; state

say "the same with another name for its own place"
root sed -i 's|x2dbrowser-\$\$\.scope|x2dbrowser-b$$.scope|' /usr/bin/miracleos-browser
me grep -n 'scope' /usr/bin/miracleos-browser
click 227 24; sleep 12; state; places; whole_screen "${out}/2-other-name"
echo "  firefox lives in: $(me cat "/proc/$(fox)/cgroup")"
me /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js 'press ctrl+l' 'type "127.0.0.1:8000/page.html"' 'press enter' 'has C 3.21' 2>&1 | grep -v '"event":"\(picture\|did\|app\)"' | cut -c1-160

say "ended while its project isn't open, as when the computer is restarted"
to short-film; state; sleep 17; me python3 -I /tools/sizes.py
stop_fox; me python3 -I /tools/sizes.py
to novel; click 227 24; sleep 12; state; whole_screen "${out}/3-comes-back"; me python3 -I /tools/sizes.py
click 227 24; sleep 4; state

say "ended while somebody has put it away with Command-H"
away h; state; sleep 17; stop_fox
click 227 24; sleep 12; state; whole_screen "${out}/4-comes-back-too"
click 227 24; sleep 4; state

say "ended while it can be seen"
sleep 17; stop_fox
click 227 24; sleep 12; state

say "without that memory of the engine's"
me sh -c 'echo "user_pref(\"widget.wayland.session-management.enabled\", false);" >> ~/.local/share/miracleos/browser/user.js'
stop_fox; click 227 24; sleep 12; state
to short-film; sleep 17; stop_fox; to novel; click 227 24; sleep 12; state; whole_screen "${out}/5-without"
me sh -c 'rm ~/.local/share/miracleos/browser/user.js'

say "Text Editor and Files, ended while they are put away"
to short-film; click 210 24; sleep 6; click 252 24; sleep 6; state
to novel; sleep 2; me pkill -f gnome-text-editor; me pkill -f files.qml; sleep 3
to short-film; click 210 24; sleep 6; click 252 24; sleep 6; state; whole_screen "${out}/6-others"

root journalctl -b --no-pager > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
