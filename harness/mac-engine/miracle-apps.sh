# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle-apps.sh: our own apps, beside the desktop. So far that is Files
# =============================================================================
# Read in by miracle.sh, which has the helpers. The window of Files is 930 by 685 on
# this screen, and the engine is told to put new windows in the middle, so its corner
# is at 137,58. The numbers after `at` are counted from there.
# =============================================================================
say "Every way to copy, move, throw away and undo"
if node "${SHELL_DIR}/tests/files-worker-tests.mjs" /dev/shm; then ok "no file gets lost"; else bad "something went wrong with a file"; fi

gsettings set org.gnome.mutter center-new-windows true
mkdir -p "${HOME}/.config" "${HOME}"/{Videos,Pictures,Documents,Downloads}
cat > "${HOME}/.config/user-dirs.dirs" <<'DIRS'
XDG_VIDEOS_DIR="$HOME/Videos"
XDG_PICTURES_DIR="$HOME/Pictures"
XDG_DOCUMENTS_DIR="$HOME/Documents"
XDG_DOWNLOAD_DIR="$HOME/Downloads"
DIRS
# Quick look belongs to GNOME, and is started by the message bus.
dbus-update-activation-environment GSK_RENDERER LIBGL_ALWAYS_SOFTWARE
FILM="${HOME}/Videos/Short film"

files() { timeout 10 "${QS}" -p "${SHELL_DIR}/files.qml" ipc call files status 2>&1; }
# shows "what it should be" 'a question about the window in front, in Python, as f'
shows() {
    local now; now="$(files)"
    if python3 -c 'import json,sys; f=json.loads(sys.argv[1]); sys.exit(not eval(sys.argv[2]))' "${now}" "$2" 2> /dev/null
    then ok "$1"; else bad "$1. Files says: ${now}"; fi
}
# until_it SECONDS 'the same kind of question': waits for something that takes a while
until_it() {
    for _ in $(seq "$1"); do
        python3 -c 'import json,sys; f=json.loads(sys.argv[1]); sys.exit(not eval(sys.argv[2]))' "$(files)" "$2" 2> /dev/null && return; sleep 1
    done
}
at() { press $((137 + $1)) $((58 + $2)); }
# pull X Y X2 Y2 SECONDS: takes what is at the first place, holds it over the second, lets go
pull() { AQ_HOLD=2 AQ_BEFORE_DROP="$5" hands drag $((137 + $1)) $((58 + $2)) $((137 + $3)) $((58 + $4)); sleep 2; }
cmd() { AQ_HOLD=2 hands chord Control "$1"; sleep 2; }
there() { if [ -e "${FILM}/$2" ]; then ok "$1"; else bad "$1. ${2} is not there"; fi; }
gone() { if [ -e "${FILM}/$2" ]; then bad "$1. ${2} is still there"; else ok "$1"; fi; }
# clip NAME SECONDS PICTURE PART WHEN: a part of one of our wallpapers, as a clip from the ZR
clip() {
    ffmpeg -v error -y -loop 1 -framerate 24000/1001 -i "${SHELL_DIR}/miracle/art/wallpaper/$3.jpg" -t 1 -vf "crop=$4,scale=3840:2160,format=yuv420p" -preset ultrafast /tmp/second.mov < /dev/null
    ffmpeg -v error -stream_loop "$(($2 - 1))" -i /tmp/second.mov -c copy -metadata com.apple.quicktime.model="NIKON ZR" -movflags use_metadata_tags "${FILM}/Footage/$1.mov" < /dev/null
    touch -d "$5" "${FILM}/Footage/$1.mov"
}

say "Files, in a project that has no folder"
start_at 2026-12-26T18:40; settle
opens 20-files-new press 339 24
is "its icon on the bar opens our own" 'apps["miracleos-files"]["windows"] == 1 and apps["miracleos-files"]["front"] and "org.gnome.nautilus" not in apps'
number="$(pgrep -f 'quickshell .*files.qml' | head -n 1)"
shows "it knows the project" 'f["project"] == "Short film" and f["rows"] == [] and f["title"] == "Home"'
at 99 112; sleep 1
shows "and offers to make a folder for it" 'f["menu"][:1] == ["Make a new folder for it"]'
at 106 160; sleep 2
shows "one click, and the project has a place for everything" 'f["folder"].endswith("/Videos/Short film") and [row[0] for row in f["rows"]] == ["Footage", "Sound", "Scripts", "Exports"]'
is "the desktop lost nothing by it" 's["project"] == "Short film" and len(s["apps"]) == 4 and all(a["own"] for a in s["apps"])'

say "Clips"
at 99 112
clip "Tower, wide" 42 day-08 1600:900:700:300 2026-12-23
clip "Tower, close" 18 night-19 900:506:1300:500 2026-12-24
clip "Dawn" 47 night-06 1400:788:200:500 2026-12-24
clip "Clouds, drift" 130 clouds-evening 1500:844:400:500 2026-12-25
clip "Moon rise" 56 clouds-night 1500:844:800:300 2026-12-25
clip "Folds" 25 silk-night 1500:844:300:400 2026-12-26
clip "Walk back" 64 clouds-day 1500:844:500:400 2026-12-26
mkdir "${FILM}/Footage/Day 2"
until_it 60 'f["pictures"] == 7 and len(f["lengths"]) == 7'
shows "what is put in the folder shows up by itself" 'f["title"] == "Footage" and f["names"] == ["Day 2"] + [name + ".mov" for name in ("Clouds, drift", "Dawn", "Folds", "Moon rise", "Tower, close", "Tower, wide", "Walk back")]'
shows "with a picture and the length of every clip" 'f["pictures"] == 7 and sorted(round(n) for n in f["lengths"]) == [18, 25, 42, 47, 56, 64, 130]'
settle; shot 20-files
effort "Files open" 10
effort "the same, but Files itself" 10 "${number}"
at 461 125; until_it 10 '"ZR" in str(f["details"])'
shows "a click chooses a clip, and it says what it was filmed with" 'f["chosen"] == ["Clouds, drift.mov"] and dict(f["details"])["Camera"] == "ZR" and dict(f["details"])["Picture"] == "4K, 23.98" and dict(f["details"])["Length"] == "2:10"'
settle; shot 20-files-chosen
clip "Folds" 11 night-06 1400:788:200:500 2026-12-27
until_it 20 'f["pictures"] == 7 and 11 in [round(n) for n in f["lengths"]]'
shows "exported again under the same name, it gets a new picture and length" 'f["pictures"] == 7 and sorted(round(n) for n in f["lengths"]) == [11, 18, 42, 47, 56, 64, 130]'

say "Pulled, and everything written down"
at 23 26; sleep 3
WAYLAND_DEBUG=client "${QS}" --no-color --log-times -p "${SHELL_DIR}/files.qml" > "${OUT}/files-wayland.log" 2>&1 &
sleep 8; number="$(pgrep -f 'quickshell .*files.qml' | head -n 1)"
at 99 112; until_it 30 'f["pictures"] == 7 and f["title"] == "Footage"'; settle; shot 30-ready
python3 "${HERE}/try-pull.py" "${QS}" "${SHELL_DIR}/files.qml" "${FILM}" 2>&1 | sed 's/^/  /'
shot 30-after

say "The arrows in the quick look"
(gdbus monitor --session --dest org.gnome.NautilusPreviewer 2>&1 | while read -r line; do echo "$(date +%T.%3N) ${line}"; done > "${OUT}/quick.log") & 
quick='sum(p["windows"] for p in s["projects"] if p["name"] == s["project"]) == sum(app["windows"] for app in s["apps"]) + 1'
at 99 112; sleep 1; at 461 125; echo "  $(date +%T.%3N) the space bar"; AQ_HOLD=2 hands key space
for tries in $(seq 40); do
    python3 -c 'import json,sys; s=json.loads(sys.argv[1]); sys.exit(not eval(sys.argv[2]))' "$(status)" "${quick}" 2> /dev/null && break; sleep 1
done
echo "  $(date +%T.%3N) its window is there"; shot 31-quick
for turn in 1 2 3; do
    echo "  $(date +%T.%3N) Right"; AQ_HOLD=2 hands key Right; echo "  $(date +%T.%3N) the hands are gone"
    for _ in $(seq 25); do echo "    $(date +%T.%3N) $(files | python3 -c 'import json,sys; print(json.load(sys.stdin)["chosen"])')"; sleep 0.6; done | uniq -f 1
    shot "31-quick-${turn}"
done
top -b -n 1 | head -n 16 | sed 's/^/    /'
AQ_HOLD=2 hands key Escape; sleep 2; pkill -f NautilusPreviewer; sleep 1
for one in ${number} $(pgrep -f apps/files/worker.js); do
    awk -v name="$(ps -o comm= -p "${one}")" '/^Pss:/ {printf "  Files, %s: %.0f MB\n", name, $2 / 1024}' "/proc/${one}/smaps_rollup"
done | tee "${OUT}/memory-files.txt"
"${QS}" log --no-color -p "${SHELL_DIR}/files.qml" > "${OUT}/files.log" 2>&1
at 23 26; sleep 3
if kill -0 "${number}" 2> /dev/null; then bad "it goes on running without a window"; else ok "the last window takes Files along"; fi

say "Files, by day"; if false; then
start_at 2026-12-26T10:20; settle
press 339 24; until_it 20 'f["pictures"] == 7'; at 461 125; until_it 10 '"ZR" in str(f["details"])'; settle; shot 20-files-day
"${QS}" log --no-color -p "${SHELL_DIR}/files.qml" >> "${OUT}/files.log" 2>&1
fi; pkill -f files.qml; sleep 2

say "What Files complained about"
grep -E 'WARN|ERROR|TypeError|ReferenceError' "${OUT}/files.log" | sed 's/^[^A-Z]*//' | sort | uniq -c | sort -rn | head -n 30
if grep -qE 'is not a type|TypeError|ReferenceError' "${OUT}/files.log"; then bad "a part of Files is broken"; fi
