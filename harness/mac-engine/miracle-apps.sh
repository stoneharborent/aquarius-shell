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
if node "${SHELL_DIR}/tests/files-dying-tests.mjs" /dev/shm; then ok "and of a card that is dying it says so"; else bad "something of a dying card would be missing without a word"; fi
if node "${SHELL_DIR}/tests/pictures-tests.mjs"; then ok "a clip that changes still gets its picture"; else bad "a clip would be left without its picture"; fi
for part in "" -jobs -safe -keep -trash "-trash /dev/shm"; do
    read -r part place <<< "${part}"
    if node "${SHELL_DIR}/tests/files-cloud${part}-tests.mjs" ${place:+"${place}"}; then ok "nor one of Miracle Drive (files-cloud${part}${place:+ ${place}})"; else bad "something went wrong with Miracle Drive"; fi
done

# Files has clips to look into while it is used, and would miss a press of a mouse that
# was plugged in a moment ago. A real one is always there.
python3 "${HERE}/hands.py" stay & stays=$!

gsettings set org.gnome.mutter center-new-windows true
gsettings set org.gnome.desktop.wm.keybindings toggle-fullscreen "['<Control><Super>f']"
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
    ffmpeg -v error -y -stream_loop "$(($2 - 1))" -i /tmp/second.mov -c copy -metadata com.apple.quicktime.model="NIKON ZR" -movflags use_metadata_tags "${FILM}/Footage/$1.mov" < /dev/null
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

say "Moving things around"
cmd c; at 99 226; sleep 1; cmd v; until_it 10 'f["names"]'
there "copied with the keys" "Exports/Clouds, drift.mov"
if cmp -s "${FILM}/Footage/Clouds, drift.mov" "${FILM}/Exports/Clouds, drift.mov"; then ok "and the copy is the same"; else bad "the copy is not the same"; fi
cmd z; gone "Undo takes it back" "Exports/Clouds, drift.mov"
at 99 112; sleep 1; at 613 125; AQ_HOLD=2 hands key F2 + type "First light" + key Return; sleep 2
there "renamed, and it keeps its ending" "Footage/First light.mov"
cmd z; there "and back" "Footage/Dawn.mov"
bin="$(files | python3 -c 'import json,sys; print(json.load(sys.stdin)["bin"])')"
at 613 125; AQ_HOLD=2 hands key Delete; until_it 10 "f['bin'] > ${bin}"
gone "Delete throws it away" "Footage/Dawn.mov"
shows "into the Trash" "f['bin'] == ${bin} + 1"
cmd z; there "and Undo brings it back" "Footage/Dawn.mov"

say "Pulled with the mouse"
# On a slow machine it always hangs there for so long that the folder opens. Undo brings the
# clip back but stays in that folder, so each of these begins with a click on Footage.
pull 461 125 309 125 0.2
there "onto a folder, and it goes in there" "Footage/Day 2/Clouds, drift.mov"
cmd z; there "and back" "Footage/Clouds, drift.mov"
at 99 112; sleep 1
# Held there for a while the folder opens, and what lies under the mouse is another place.
pull 461 125 309 125 4
there "it also goes in there once the folder has opened" "Footage/Day 2/Clouds, drift.mov"
shows "and the folder did open" 'f["title"] == "Day 2" and f["names"] == ["Clouds, drift.mov"]'
cmd z; there "and back again" "Footage/Clouds, drift.mov"
at 99 112; sleep 1
AQ_KEY=Control pull 461 125 99 226 0.2; until_it 10 'not f["jobs"]'
there "with Control, pressed on the way, it is copied" "Exports/Clouds, drift.mov"
there "and the first one stays" "Footage/Clouds, drift.mov"
cmd z; gone "Undo takes the copy back" "Exports/Clouds, drift.mov"
at 99 112; sleep 1
pull 461 125 99 419 5 &
sleep 5; shot 20-files-pulled; wait $!
gone "in the Trash it is gone" "Footage/Clouds, drift.mov"
cmd z; there "and it comes back" "Footage/Clouds, drift.mov"

say "The same name twice"
cp "${FILM}/Footage/Folds.mov" "${FILM}/Footage/Day 2/Dawn.mov"
at 613 125; cmd c; AQ_HOLD=3 hands doubleclick $((137 + 309)) $((58 + 125)); sleep 2
shows "a double click opens a folder" 'f["title"] == "Day 2" and f["way"][-1] == "Day 2"'
cmd v; settle; shot 20-files-asks
shows "nothing is written over without a question" 'f["asks"] != ""'
AQ_HOLD=2 hands key Escape; sleep 2
if cmp -s "${FILM}/Footage/Folds.mov" "${FILM}/Footage/Day 2/Dawn.mov"; then ok "Escape leaves both as they are"; else bad "Escape changed a file"; fi
cp -p "${FILM}/Footage/Dawn.mov" "${FILM}/Footage/Day 2/Dawn.mov"; sleep 1
cmd v; settle; shot 20-files-asks-again
AQ_HOLD=2 hands key Return; sleep 2
shows "with the very same clip Return skips it" 'f["asks"] == "" and f["names"] == ["Dawn.mov"]'

say "Lists and menus"
at 99 112; sleep 1; AQ_HOLD=3 hands rightclick $((137 + 461)) $((58 + 125)); sleep 1; settle; shot 20-files-menu
shows "the right button opens a menu" '"Move to the Trash" in f["menu"]'
AQ_HOLD=2 hands key Escape; sleep 1
cmd 2; settle; shot 20-files-list
shows "Command 2 is the list" 'f["list"]'
cmd f; AQ_HOLD=2 hands type tower; sleep 1; settle; shot 20-files-find
shows "Command F finds a name" 'f["names"] == ["Tower, close.mov", "Tower, wide.mov"]'
AQ_HOLD=2 hands key Return + key Down; sleep 1
shows "and after Return the arrows go through what was found" 'f["chosen"] == ["Tower, wide.mov"]'
AQ_HOLD=2 hands key Escape; sleep 1; cmd 1
# wide APP: how wide its window is
wide() { busctl --user --json=short call org.gnome.Shell /io/github/stoneharborent/Miracle/Pictures io.github.stoneharborent.Miracle.Pictures Windows \
    | python3 -c 'import json,sys; print(max([w["width"] for w in json.loads(json.load(sys.stdin)["data"][0]) if sys.argv[1] in w["app"]], default=0))' "$1"; }
is_wide() { local now; now="$(wide files)"; if [ "${now}" = "$1" ]; then ok "$2"; else bad "$2. It is ${now} wide, not $1"; fi; }
# This comes first. Once a window has filled the screen, the engine knows its size by itself.
AQ_HOLD=2 hands chord Super Left; sleep 2; settle; is_wide 602 "Super and an arrow key make it a half"
AQ_HOLD=2 hands chord Super Down; sleep 2; settle; is_wide 930 "and Super Down gives it its own size back"
at 73 26; sleep 3; settle; shot 20-files-filled; is_wide 1204 "the square fills the screen with it"
press 73 74; sleep 2; settle; is_wide 930 "and makes it small again"
AQ_HOLD=2 hands chord Control Super f; sleep 2; settle; is_wide 1204 "Control-Command-F gives it the whole screen"
press 73 26; sleep 2; settle; is_wide 930 "and from there the square makes it small again too"

say "Folders beside each other"
# The first column begins at 221 and each of them is 221 wide. The first row is at 79, and
# the next one 38 below it: in Footage that is Day 2, and then Clouds, drift.
folders='[column["folder"].rsplit("/", 1)[-1] for column in f["columns"]]'
cmd 3; until_it 10 'f["columns"]'
shows "Command 3 shows columns" "f['shape'] == 'columns' and ${folders} == ['Footage']"
at 331 117; until_it 10 '"ZR" in str(f["details"])'; settle; shot 20-files-columns
shows "a clip that is clicked is looked at beside them" "f['chosen'] == ['Clouds, drift.mov'] and dict(f['details'])['Length'] == '2:10' and ${folders} == ['Footage']"
at 331 79; until_it 10 'len(f["columns"]) == 2'
shows "a folder that is clicked opens beside them" "f['chosen'] == ['Day 2'] and ${folders} == ['Footage', 'Day 2'] and f['columns'][0]['own'] and f['title'] == 'Day 2'"
AQ_HOLD=2 hands key Right; until_it 10 '"ZR" in str(f["details"])'; settle; shot 20-files-columns-two
shows "the right arrow goes into it" "f['chosen'] == ['Dawn.mov'] and ${folders} == ['Footage', 'Day 2'] and f['columns'][1]['own']"
AQ_HOLD=2 hands key Left; sleep 1
shows "and the left one back" "f['chosen'] == ['Day 2'] and ${folders} == ['Footage', 'Day 2'] and f['columns'][0]['own']"
pull 331 117 552 330 0.2; until_it 10 'f["columns"][-1]["files"] == 2'
there "a clip pulled from one column to the other goes there" "Footage/Day 2/Clouds, drift.mov"
cmd z; there "and Undo brings it back" "Footage/Clouds, drift.mov"
AQ_HOLD=2 hands drag $((137 + 442)) $((58 + 400)) $((137 + 522)) $((58 + 400)); sleep 2; settle; shot 20-files-columns-wide
kept="${XDG_STATE_HOME:-${HOME}/.local/state}/miracleos/files.json"
if python3 -c 'import json,sys; sys.exit(not any(290 < one.get("wide", 0) < 310 for one in json.load(open(sys.argv[1]))["views"].values()))' "${kept}" 2> /dev/null
then ok "a column can be pulled wider, and Files remembers it"; else bad "the column is not 300 wide: $(cat "${kept}")"; fi
cmd 1; at 99 112; sleep 1
shows "Command 1 is the grid again" 'f["shape"] == "grid" and f["title"] == "Footage"'
picture="$( (python3 -c 'import json,os,sys; print(json.dumps({"large": sys.argv[1], "changed": int(os.stat(sys.argv[1]).st_mtime)}))' "${FILM}/Footage/Dawn.mov"; sleep 12) \
    | gjs -m "${SHELL_DIR}/apps/files/worker.js" 2> /dev/null | python3 -c 'import json,sys; print(next((one["picture"] for one in map(json.loads, sys.stdin) if "large" in one), ""))')"
if [ "$(ffprobe -v error -show_entries stream=width -of csv=p=0 "${picture}" 2>&1)" = 1024 ]; then ok "a sharp picture can be made for a wide look at a clip"
else bad "no sharp picture: ${picture} $(ffprobe -v error -show_entries stream=width -of csv=p=0 "${picture}" 2>&1)"; fi

say "With other apps"
at 461 125; AQ_HOLD=2 hands key space
# A machine without a graphics chip needs a while for it. Its window is there then, but it
# is no app of its own in the bar.
quick='sum(p["windows"] for p in s["projects"] if p["name"] == s["project"]) == sum(app["windows"] for app in s["apps"]) + 1'
for tries in $(seq 40); do
    python3 -c 'import json,sys; s=json.loads(sys.argv[1]); sys.exit(not eval(sys.argv[2]))' "$(status)" "${quick}" 2> /dev/null && break; sleep 1
done
note "it took ${tries} looks: $(pgrep -af NautilusPreviewer | head -n 2 | tr '\n' ' ')"
# It gets as wide as the clip once that is loaded.
for tries in $(seq 40); do [ "$(wide Previewer)" -gt 500 ] && break; sleep 1; done
sleep 1; shot 20-files-quick
is "Space gives a quick look" "${quick}"
AQ_HOLD=2 hands key Right; until_it 40 'f["chosen"] == ["Dawn.mov"]'; settle; shot 20-files-quick-next
shows "with the arrows it goes through the clips" 'f["chosen"] == ["Dawn.mov"]'
AQ_HOLD=2 hands key Escape; sleep 2; pkill -f NautilusPreviewer; sleep 1
: > /tmp/want.txt; gjs -m "${HERE}/want.js" drop > /tmp/want.txt 2> "${OUT}/want.log" & app=$!
sleep 6; press 339 24; sleep 2; settle
AQ_HOLD=4 AQ_BEFORE_DROP=2 hands drag $((137 + 461)) $((58 + 125)) 1130 420; sleep 3; shot 20-files-dropped
if grep -qxF "dropped: ${FILM}/Footage/Clouds, drift.mov" /tmp/want.txt; then ok "a clip can be dragged into another app"
else bad "the other app got: $(cat /tmp/want.txt "${OUT}/want.log" | tail -n 5)"; fi
there "and stays where it is" "Footage/Clouds, drift.mov"
kill "${app}"; sleep 1

for one in ${number} $(pgrep -f apps/files/worker.js); do
    awk -v name="$(ps -o comm= -p "${one}")" '/^Pss:/ {printf "  Files, %s: %.0f MB\n", name, $2 / 1024}' "/proc/${one}/smaps_rollup"
done | tee "${OUT}/memory-files.txt"
"${QS}" log --no-color -p "${SHELL_DIR}/files.qml" > "${OUT}/files.log" 2>&1
at 23 26; sleep 3
if kill -0 "${number}" 2> /dev/null; then bad "it goes on running without a window"; else ok "the last window takes Files along"; fi

say "Files, by day"
start_at 2026-12-26T10:20; settle
press 339 24; until_it 20 'f["pictures"] == 7'; at 461 125; until_it 10 '"ZR" in str(f["details"])'; settle; shot 20-files-day
"${QS}" log --no-color -p "${SHELL_DIR}/files.qml" >> "${OUT}/files.log" 2>&1
pkill -f files.qml; sleep 2

say "Files, and signing in to Miracle Drive"
node "${SHELL_DIR}/harness/mac-engine/pretend-drive.mjs" "${HOME}/Miracle Drive" new > "${OUT}/pretend-drive.log" 2>&1 & drive=$!
sleep 2; press 339 24; until_it 20 'f["pictures"] == 7 and f["cloud"]'
shows "where its folders will be it says that nobody is signed in" 'f["cloud"] == ["out"]'
at 99 306; sleep 4; settle; shot 20-files-door
shows "a click, and there is the page" 'f["title"] == "Miracle Drive" and f["folder"] == "cloud:///"'
AQ_HOLD=2 hands type "you@example.com" + key Tab + type "a-good-password" + key Return; until_it 20 'f["cloud"][0] == ""'; sleep 2; settle; shot 20-files-choose
shows "its folders are in the list, and none of them is here" '[row[1] for row in f["cloud"][1:]] == ["away"] * 5'
at 875 435; at 842 260; until_it 20 'f["folder"].endswith("/Miracle Drive")'; sleep 2; settle; shot 20-files-drive
shows "after that it is the Drive's own folder, and Films is here" 'f["folder"].endswith("/Miracle Drive") and [row[0] for row in f["cloud"][1:] if row[1] == "here"] == ["Films"]'
there "and it really is" "../../Miracle Drive/Films/Moon rise.mov"
"${QS}" log --no-color -p "${SHELL_DIR}/files.qml" >> "${OUT}/files.log" 2>&1
if grep -q "a-good-password" "${OUT}"/*.log; then bad "a password is in a log"; else ok "no password is in a log"; fi
pkill -f files.qml; sleep 2; kill "${drive}"

say "What Files complained about"
grep -E 'WARN|ERROR|TypeError|ReferenceError' "${OUT}/files.log" | sed 's/^[^A-Z]*//' | sort | uniq -c | sort -rn | head -n 30
if grep -qE 'is not a type|TypeError|ReferenceError' "${OUT}/files.log"; then bad "a part of Files is broken"; fi
kill "${stays}"
