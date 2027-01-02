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
want() {            # want open, want beside, want save, or want save whole
    [ -n "${app}" ] && kill "${app}" 2> /dev/null && sleep 1
    : > /tmp/want.txt
    gjs -m "${HERE}/want.js" "$@" > /tmp/want.txt 2> "${OUT}/want.log" & app=$!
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
want open; shot 15-open
is "an app that wants a file gets our panel" 's["files"]["title"] == "Add clips to scene 4" and s["files"]["places"][0] == "Videos"'
is "it shows folders, and only what the app can use, the newest first" 's["files"]["names"] == ["B-roll", "Hands.mp4", "Tower, close.mp4", "Tower, wide.mp4"]'
is "with a picture of each clip" 's["files"]["pictures"] == 3'
read -r x y w _ < <(where)
if [ "$((x + w))" -le 761 ]; then ok "the window of the app makes room"; else bad "the window lies under the panel: ${x} to $((x + w))"; fi
press 977 210; press 1110 210; sleep 1; settle; shot 15-open-chosen
is "a click chooses a clip, and another one too" 's["files"]["chosen"] == ["Hands.mp4", "Tower, close.mp4"]'
effort "the panel for files" 10
press 1106 705; sleep 3
says "the app gets both" "files: ${V}/Hands.mp4 | ${V}/Tower, close.mp4"
is "and the panel is gone" 's["files"] == {}'
read -r x2 _ w2 _ < <(where); sleep 1
if [ "$((x2 + w2))" -gt 900 ]; then ok "the window is back where it was"; else bad "the window did not come back: ${x2} to $((x2 + w2))"; fi

want beside
read -r x y w h < <(where)
press "$((x + w / 2))" "$((y + 70))"; AQ_HOLD=2 hands type "still working"; sleep 1
says "an app that goes on listening can be used beside it" "typed: still working"
AQ_HOLD=4 AQ_BEFORE_DROP=2 hands drag 977 210 "$((x + w / 2))" "$((y + h * 2 / 3))"; sleep 3
says "a clip can be dragged straight into it" "dropped: ${V}/Hands.mp4"
is "after that nobody has to press a button" 's["files"] == {}'
want open
AQ_HOLD=4 AQ_BEFORE_DROP=2 hands drag 977 210 950 730; sleep 2
is "letting go anywhere else changes nothing" 's["files"]["kind"] == "open"'
AQ_HOLD=4 AQ_BEFORE_DROP=2 hands drag 977 210 "$((x + w / 2))" "$((y + h * 2 / 3))"; sleep 3
says "an app that waits for its file gets it by letting go on it" "files: ${V}/Hands.mp4"
is "and then too the panel is gone" 's["files"] == {}'
want open; press 844 210; sleep 2
is "a click opens a folder" 's["files"]["folder"].endswith("/Videos/B-roll")'
shot 15-open-empty
press 1117 134; sleep 1; settle; shot 15-open-more
is "More has all the other places" 's["files"]["more"]'
AQ_HOLD=2 hands key Escape; sleep 2
if grep -q "^nothing:" /tmp/want.txt; then ok "Escape leaves without a file"; else bad "after Escape: $(cat /tmp/want.txt)"; fi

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
AQ_HOLD=2 hands type "Draft 4"; sleep 1
is "and typing gives it another one, without a click" 's["files"]["name"] == "Draft 4.pdf"'
press 977 277; sleep 2; press 977 235; sleep 2; press 1140 178; sleep 1
AQ_HOLD=2 hands type "Stills"; AQ_HOLD=2 hands key Return; sleep 2; settle; shot 15-save-folder
is "a new folder somewhere else" 's["files"]["folder"].endswith("/Pictures/Stills")'
press 1106 705; sleep 2; settle; shot 15-save-elsewhere
is "becomes one of the three" 's["files"]["places"][2] == "Stills" and not s["files"]["away"]'
press 1076 329; sleep 3
says "and it is saved there" "files: ${HOME}/Pictures/Stills/Draft 4.pdf"
want save
is "next time in this project it is there at once" '"Stills" in s["files"]["places"]'
AQ_HOLD=2 hands type "Draft 5"; AQ_HOLD=2 hands key Return; sleep 3
want save; AQ_HOLD=2 hands type "Draft 5"; AQ_HOLD=2 hands key Return; sleep 2
is "Return asks before it replaces" '"Draft 5.pdf" in s["asks"]'
AQ_HOLD=2 hands key Return; sleep 3
if grep -q "^files: .*/Draft 5.pdf$" /tmp/want.txt; then ok "and Return again replaces it"; else bad "after Return twice: $(cat /tmp/want.txt)"; fi
# A window that has the whole screen covers the bar, and there the panel begins where the bar was.
want save whole; shot 15-save-whole; press 1076 281; sleep 3
if grep -q "^files: .*/Script.pdf$" /tmp/want.txt; then ok "an app on the whole screen doesn't hide the panel"; else bad "on the whole screen: $(cat /tmp/want.txt)"; fi
AQ_HOLD=2 hands type "on it goes"; sleep 1
says "and has the keys again afterwards" "typed: on it goes"
want save whole; press 1076 281; sleep 2; settle; shot 15-save-whole-replace
is "it asks there too before it replaces" '"Script.pdf" in s["asks"]'
AQ_HOLD=2 hands key Return; sleep 3
if grep -q "^files: .*/Script.pdf$" /tmp/want.txt; then ok "and hears the answer"; else bad "after Return on the whole screen: $(cat /tmp/want.txt)"; fi
want save
kill "${app}"; sleep 2
is "an app that is gone takes its question along" 's["files"] == {}'

start_at 2026-12-26T10:20; settle
want open; press 977 210; sleep 1; settle; shot 15-day-open
want save; shot 15-day-save
kill "${app}"
