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
V="${HOME}/Videos"

# The engine may have started the go-between for apps before there was a screen.
# It starts again by itself, now that there is one.
pkill -u "$(id -u)" -f '^/usr/libexec/xdg-desktop-portal'
start_at 2026-12-26T18:40; settle
say "Saving a file"
want save; shot 15-save
is "the name and the kind are there already" 's["files"]["kind"] == "save" and s["files"]["name"] == "Script.pdf" and s["files"]["places"][0] == "Documents"'
AQ_HOLD=2 hands type "Draft 3"; sleep 1
is "typing gives it another name, without a click" 's["files"]["name"] == "Draft 3.pdf"'
AQ_HOLD=2 hands key Return; sleep 3
says "Return saves it" "files: ${HOME}/Documents/Draft 3.pdf"
want save; AQ_HOLD=2 hands type "Draft 3"; press 1076 329; sleep 2; settle; shot 15-save-replace
is "a file is never replaced without asking" '"Draft 3.pdf" in s["asks"]'
AQ_HOLD=2 hands key Escape; sleep 2
is "no goes back to the name" 's["asks"] == "" and s["files"]["kind"] == "save"'
for c in p q r; do echo "  TELL typing ${c} $(( $(date +%s%3N) % 1000000 ))"; AQ_HOLD=1 hands type "${c}"; sleep 1; echo "  TELL name $(status | grep -o '"name":"[^"]*","places') app: $(tail -1 /tmp/want.txt)"; done
grep -a TELL "${OUT}/quickshell.log" | tail -30
AQ_HOLD=2 hands type "Draft 4"; sleep 1
is "and typing gives it another one, without a click" 's["files"]["name"] == "Draft 4.pdf"'
