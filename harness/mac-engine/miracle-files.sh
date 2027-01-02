# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle-files.sh: an app opens and saves files, beside your work
# =============================================================================
# Read in by miracle.sh, which has the helpers. want.js is the app.
# =============================================================================
say "Opening files"
mkdir -p "${HOME}/.config" "${HOME}"/{Videos/B-roll,Pictures,Documents,Downloads}
cat > "${HOME}/.config/user-dirs.dirs" <<'DIRS'
XDG_VIDEOS_DIR="$HOME/Videos"
XDG_PICTURES_DIR="$HOME/Pictures"
XDG_DOCUMENTS_DIR="$HOME/Documents"
XDG_DOWNLOAD_DIR="$HOME/Downloads"
DIRS
clip() { ffmpeg -v error -f lavfi -i "$3" -t "$2" -r 10 -pix_fmt yuv420p "${HOME}/Videos/$1.mp4"; touch -d "$4" "${HOME}/Videos/$1.mp4"; }
clip "Tower, wide" 42 "gradients=s=640x360:c0=0x9cc4d8:c1=0xf4e6d0:x0=320:y0=0:x1=320:y1=360:speed=0.00001" "2026-12-24"
clip "Tower, close" 18 "gradients=s=640x360:c0=0x20303c:c1=0xd98a5a:x0=320:y0=0:x1=320:y1=360:speed=0.00001" "2026-12-25"
clip "Hands" 9 "testsrc2=s=640x360" "2026-12-26"
echo "  small pictures are made by: $(basename -s .thumbnailer -a /usr/share/thumbnailers/*.thumbnailer | tr '\n' ' '). Its sandbox: $(bwrap --ro-bind / / --proc /proc --unshare-all echo works 2>&1 | tail -1)"
echo "not a clip" > "${HOME}/Videos/notes.txt"

app=""
want() {            # want open, want beside, or want save
    [ -n "${app}" ] && kill "${app}" 2> /dev/null && sleep 1
    : > /tmp/want.txt
    gjs -m "${HERE}/want.js" "$1" > /tmp/want.txt 2> "${OUT}/want.log" & app=$!
    for _ in $(seq 25); do sleep 1; status | grep -q '"files":{"kind"' && break; done
    sleep 3; settle
}
# says "what it should be" WHAT_THE_APP_SAID
says() { if grep -qxF -- "$2" /tmp/want.txt; then ok "$1"; else bad "$1. The app says: $(cat /tmp/want.txt "${OUT}/want.log" | tail -5)"; fi; }
where() {           # the window of the app: x y width height
    busctl --user --json=short call org.gnome.Shell /io/github/stoneharborent/Miracle/Pictures io.github.stoneharborent.Miracle.Pictures Windows \
        | python3 -c 'import json,sys; w=[w for w in json.loads(json.load(sys.stdin)["data"][0]) if w["title"] == "Scene 4"][0]; print(w["x"], w["y"], w["width"], w["height"])'
}

pkill -u "$(id -u)" -f '^/usr/libexec/xdg-desktop-portal'
gsettings set org.gnome.desktop.wm.keybindings toggle-fullscreen "['<Control><Super>f']"
told() { echo "  TOLD $1: $(tr '\n' '|' < /tmp/want.txt) large: $(python3 "${HERE}/sizes.py" io.github.stoneharborent.Want)"; }
state() { echo "  STATE $1: $(status | python3 -c 'import json,sys; s=json.load(sys.stdin); print(s["files"].get("kind"), s["files"].get("name"), s["asks"])')"; }
for way in top new over; do
    export PANEL_WAY="${way}"; start_at 2026-12-26T18:40; settle
    want save; shot "90-${way}-beside"; AQ_HOLD=2 hands key Escape; sleep 2
    want save whole; shot "91-${way}-whole"; state "${way} whole"; told "${way} whole"
    press 1076 281; sleep 3; told "${way} after 1076 281"; state "${way}"
    press 1076 329; sleep 3; told "${way} after 1076 329"; state "${way}"
    shot "92-${way}-after"; AQ_HOLD=2 hands type "x"; sleep 2; told "${way} typed"
    rm -f "${HOME}"/Documents/Script*.pdf
    AQ_HOLD=2 hands key Escape; sleep 1; AQ_HOLD=2 hands key Escape; sleep 1
done
export PANEL_WAY=new; start_at 2026-12-26T18:40; settle
echo "a script" > "${HOME}/Documents/Script.pdf"
want save whole; AQ_HOLD=2 hands key Return; sleep 2; settle; shot 93-replace; state "replace"
AQ_HOLD=2 hands key Escape; sleep 2; shot 94-replace-no; state "no"
AQ_HOLD=2 hands key Escape; sleep 2; AQ_HOLD=2 hands type "typed after"; sleep 2; told "typed after"; shot 95-after
AQ_HOLD=2 hands chord Control Super f; sleep 2; settle; shot 96-small; told "small"
# The whole screen comes and goes while it asks.
want save; press 400 300; AQ_HOLD=2 hands chord Control Super f; sleep 2; settle; shot 97-whole-while-it-asks; told "whole while it asks"
AQ_HOLD=2 hands chord Control Super f; sleep 2; settle; shot 98-and-not; told "and not"
kill "${app}"
grep "PANEL" "${OUT}/quickshell.log" | tail -60
