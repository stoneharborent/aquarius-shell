# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle.sh: what check.sh does with the new MiracleOS desktop
# =============================================================================
# Read in by check.sh, which has already started the engine and has the helpers
# used here (say, ok, bad, shot, opens, settle, hands).
#
# The clock is stopped at a chosen moment for most of it, so that the pictures
# show an evening and a morning whatever the time is. The last part lets it run.
# =============================================================================
say "The new desktop"
export QT_QPA_PLATFORM=wayland QT_QUICK_BACKEND=software

# A project to show. Our own apps are not in the Mac image yet, so for their
# icons there are stand-ins that open nothing.
apps_folder="${HOME}/.local/share/applications"
mkdir -p "${apps_folder}" "${HOME}/.config/miracleos"
for stand_in in aquarius-editor:Editor aquarius-writer:Writer; do
    printf '[Desktop Entry]\nType=Application\nName=%s\nExec=true\n' "${stand_in#*:}" \
        > "${apps_folder}/${stand_in%:*}.desktop"
done
if ! ls /usr/share/applications/{firefox,org.mozilla.firefox}.desktop > /dev/null 2>&1; then
    note "Firefox is not in this image, so its icon is a stand-in too"
    printf '[Desktop Entry]\nType=Application\nName=Web\nExec=true\n' > "${apps_folder}/firefox.desktop"
fi
cat > "${HOME}/.config/miracleos/desktop.json" <<'JSON'
{
  "project": "short-film",
  "projects": {
    "short-film": {
      "name": "Short film",
      "apps": ["aquarius-editor", "aquarius-writer", "firefox", "org.gnome.Nautilus"]
    }
  }
}
JSON

# A pretend loudspeaker, because there is none in here. The sound service of a
# real computer is there before the desktop too.
pipewire > "${OUT}/pipewire.log" 2>&1 & sleep 1; wireplumber >> "${OUT}/pipewire.log" 2>&1 & sleep 3
pw-cli create-node adapter '{ factory.name=support.null-audio-sink node.name=speaker media.class=Audio/Sink object.linger=true audio.position=[FL FR] }' >> "${OUT}/pipewire.log" 2>&1
sleep 3; wpctl set-volume @DEFAULT_AUDIO_SINK@ 0.4 >> "${OUT}/pipewire.log" 2>&1

began=no
start_at() {        # start_at 2026-12-26T18:40, or start_at "" for the real time
    if [ "${began}" = "yes" ]; then kill "${shell}"; sleep 2; fi
    began=yes
    MIRACLE_NOW="$1" "${QS}" --no-color --log-times -p "${SHELL_DIR}/miracle.qml" >> "${OUT}/quickshell.log" 2>&1 &
    sleep 10
    shell="$(pgrep -n -x -u "$(id -u)" 'qs|quickshell')"
    if [ -z "${shell}" ]; then
        bad "the new desktop is not running"
        tail -60 "${OUT}/quickshell.log"
        exit 1
    fi
}
status() { timeout 10 "${QS}" ipc --pid "${shell}" call miracle status 2>&1; }
# is "what it should be" 'a question about the status, in Python, as s'
is() {
    local now; now="$(status)"
    if python3 -c 'import json,sys; s=json.loads(sys.argv[1]); apps={a["id"]: a for a in s["apps"]}; sys.exit(not eval(sys.argv[2]))' "${now}" "$2" 2> /dev/null
    then ok "$1"; else bad "$1. It says: ${now}"; fi
}
scheme() { gsettings get org.gnome.desktop.interface color-scheme | tr -d "'"; }
told_accent() { local now; now="$(gsettings get org.gnome.desktop.interface accent-color | tr -d "'")"; if [ "${now}" = "$1" ]; then ok "the other apps get the accent $1"; else bad "the other apps have the accent ${now}, not $1"; fi; }
other_apps() { if [ "$(scheme)" = "$1" ]; then ok "the other apps are told: $1"; else bad "the other apps are told $(scheme), not $1"; fi; }

# Two empty desktops are the same if no spot differs by more than a shade or
# two. Fading back in can leave that much behind.
picture() { grim -g "${2:-0,60 1204x690}" -t ppm "$1" 2> /dev/null; }      # picture FILE [REGION]
same() {
    python3 - "$1" "$2" <<'PY'
import sys
a, b = (open(f, "rb").read() for f in sys.argv[1:])
sys.exit(len(a) != len(b) or max(abs(x - y) for x, y in zip(a[::7], b[::7])) > 4)
PY
}
# A person moves the mouse to a thing and doesn't unplug it right after.
press() { hands move 600 500; AQ_HOLD=3 hands click "$1" "$2"; }

say "After sunset, nothing open"
# Is it our desktop that keeps the engine busy, or any window at all?
timeout 40 "${QS}" --no-color -p "${HERE}/blur.qml" > "${OUT}/blur.log" 2>&1 &
sleep 8; settle; effort "one blurred panel and nothing else" 10; wait $!
settle; empty="$(look)"
start_at 2026-12-26T18:40; settle     # not through "opens", which would forget ${shell}
if [ "$(look)" = "${empty}" ]; then bad "the wallpaper is not on the screen"; else ok "the wallpaper is on the screen"; fi
shot 2-evening
is "it knows where it is" 's["zone"] == "America/Los_Angeles" and round(s["place"][0]) == 34'
is "it is dark" 's["look"] == "dark"'
is "the project and its four apps are there" 's["project"] == "Short film" and len(s["apps"]) == 4'
other_apps prefer-dark
is "the accent is teal" 's["accent"] == "#19b5a5"'
told_accent teal
effort "nothing open" 10

say "Opening an app from the bar"
picture /tmp/clear.ppm
opens 3-evening-files press 339 24
sleep 4
is "Files opened and is in front" 'apps["org.gnome.nautilus"]["windows"] == 1 and apps["org.gnome.nautilus"]["front"]'
gnome-text-editor > /dev/null 2>&1 & gnome-calculator > /dev/null 2>&1 &
sleep 8; settle
is "apps outside the project come after it" '[a["id"] for a in s["apps"]][3] == "org.gnome.nautilus" and len(s["apps"]) == 6'
is "Files is not in front any more" 'not apps["org.gnome.nautilus"]["front"]'
press 339 24; sleep 3
is "clicking its icon brings it back" 'apps["org.gnome.nautilus"]["front"]'
shot 4-evening-apps
effort "three apps open" 10
pkill -x gnome-calculato; pkill -x gnome-text-edit; pkill -x nautilus; sleep 3; settle
is "closed apps leave the bar again" 'len(s["apps"]) == 4 and not any(a["windows"] for a in s["apps"])'
picture /tmp/again.ppm
if same /tmp/clear.ppm /tmp/again.ppm; then ok "the time scale is back on the empty desktop"
else bad "the empty desktop does not look as it did"; shot 4-evening-again; fi

say "The list behind the plus"
desk_file="${HOME}/.config/miracleos/desktop.json"; cp "${desk_file}" /tmp/desktop.json
opens 4-plus press 382 24
is "it is open" 's["panel"] == "plus"'
effort "the list open" 10
AQ_HOLD=2 hands type calc; settle; shot 4-plus-typing
AQ_HOLD=3 hands key Return; sleep 5; settle
is "typing and Return open the calculator, and the list closes" 's["panel"] == "" and apps["org.gnome.calculator"]["windows"] == 1'
is "it stands in the bar, but not in the project" '[a["own"] for a in s["apps"]] == [True] * 4 + [False] and s["used"][0] == "org.gnome.calculator"'
pkill -x gnome-calculato; sleep 3
press 382 24; sleep 3; AQ_HOLD=2 hands key Escape; sleep 1
is "Escape closes it" 's["panel"] == ""'
press 382 24; sleep 3
is "it opens again" 's["panel"] == "plus"'
press 382 24; sleep 1
is "a second click on the plus closes it" 's["panel"] == ""'
AQ_HOLD=2 hands key Escape; press 382 24; sleep 3; press 1000 600; sleep 1
is "a click elsewhere closes it" 's["panel"] == ""'
press 382 24; sleep 3; settle
# The calculator is the first of those used lately. In front of the third icon.
AQ_BEFORE_DROP=6 AQ_HOLD=2 hands drag 427 186 275 26 &
sleep 6; shot 4-plus-dragging; wait $!; sleep 2
is "an app dragged into the bar stays in the project" '[a["id"] for a in s["apps"]][2] == "org.gnome.calculator" and len(s["apps"]) == 5 and all(a["own"] for a in s["apps"])'
if python3 -c 'import json,sys; p=json.load(open(sys.argv[1]))["projects"]["short-film"]; sys.exit(p["name"] != "Short film" or len(p["apps"]) != 5)' "${desk_file}"
then ok "and it is saved"; else bad "it is not saved: $(cat "${desk_file}")"; fi
shot 4-plus-kept
cp /tmp/desktop.json "${desk_file}"; sleep 3
is "the file put back by hand is followed" 'len(s["apps"]) == 4'

say "The wall of projects"
press 339 24; sleep 5; settle      # one window, so there is something to hide
is "Files is open in this project" 's["projects"][0]["windows"] == 1 and apps["org.gnome.nautilus"]["windows"] == 1'
opens 4-wall press 100 24
is "a click on the project's name opens the wall" 's["panel"] == "wall"'
# Quickshell only takes pictures if the engine can share memory with a graphics
# card. There is none here, so this also shows that the wall opens without one.
if grep -q linux_dmabuf "${OUT}/protocols.txt"; then is "with a picture of it" 's["projects"][0]["picture"]'
else note "no graphics card, so the wall has no pictures of the projects"; fi
effort "the wall open" 10
press 600 220; sleep 2; settle
is "the last place asks what you are making" 's["part"] == "new"'
press 459 300; AQ_HOLD=2 hands type vlog; settle; shot 4-wall-new
AQ_HOLD=3 hands key Return; sleep 3; settle; shot 4-wall-made
is "there is a second project, and it is open" 's["panel"] == "" and s["project"] == "vlog" and [p["open"] for p in s["projects"]] == [False, True]'
is "it began with its own wallpaper and apps" 's["projects"][1]["wall"] == "clouds" and len(s["apps"]) >= 3 and all(a["own"] and not a["windows"] for a in s["apps"])'
is "the other project keeps its window" 's["projects"][0]["windows"] == 1 and s["hidden"] == 1'
press 80 24; sleep 3; settle; shot 4-wall-two
press 230 220; sleep 4; settle; shot 4-wall-back
is "going back brings the window back" 's["panel"] == "" and s["project"] == "Short film" and s["hidden"] == 0 and apps["org.gnome.nautilus"]["windows"] == 1'
press 100 24; sleep 3; press 362 150; sleep 1; settle; shot 4-wall-menu
press 376 431; sleep 1; settle; shot 12-delete
is "deleting a project asks first" 's["asks"].startswith("Delete") and len(s["projects"]) == 2'
AQ_HOLD=2 hands key Escape; sleep 1; settle
is "Escape keeps it" 's["asks"] == "" and s["panel"] == "wall" and len(s["projects"]) == 2'
press 362 150; sleep 1
AQ_HOLD=2 hands type r; sleep 1; settle; shot 4-wall-rename
AQ_HOLD=2 hands type "first cut"; AQ_HOLD=2 hands key Return; sleep 1
is "R renames it" 's["projects"][0]["name"] == "first cut" and s["panel"] == "wall"'
AQ_HOLD=2 hands key Right; AQ_HOLD=2 hands type p; sleep 1; settle; shot 4-wall-away
is "P puts the chosen one away" '[p["away"] for p in s["projects"]] == [False, True] and s["project"] == "first cut"'
AQ_HOLD=2 hands key Escape; sleep 2
is "Escape goes back to where you were" 's["panel"] == "" and s["project"] == "first cut"'
if python3 -c 'import json,sys; p=json.load(open(sys.argv[1]))["projects"]; sys.exit(not (len(p) == 2 and p["short-film"]["name"] == "first cut" and p["vlog"]["away"]))' "${desk_file}"
then ok "and all of it is saved"; else bad "it is not saved: $(cat "${desk_file}")"; fi
press 100 24; sleep 3; press 362 150; sleep 1; press 376 431; sleep 1; settle; AQ_HOLD=2 hands key Return; sleep 2
is "Return deletes it" 's["asks"] == "" and "first cut" not in [p["name"] for p in s["projects"]]'
AQ_HOLD=2 hands key Escape; sleep 2
pkill -x nautilus; sleep 2
cp /tmp/desktop.json "${desk_file}"; sleep 3

say "Notifications"
notify() {          # notify APP TITLE WORDS
    gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications \
        --method org.freedesktop.Notifications.Notify "$1" 0 "" "$2" "$3" "[]" "{'desktop-entry': <'$1'>}" 5000 > /dev/null
}
who="$(gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications \
    --method org.freedesktop.Notifications.GetServerInformation 2>&1)"
case "${who}" in *quickshell*) ok "they come to our desktop";; *) bad "they go somewhere else: ${who}";; esac
notify org.gnome.Nautilus "Footage copied" "38 clips from the card"; sleep 2; shot 4-notice
is "a new one shows itself in the bar" 's["inBar"] == "Footage copied"'
sleep 7
is "and leaves by itself" 's["inBar"] == "" and len(s["notices"]) == 1'
notify aquarius-editor "Export <b>finished</b>" "Scene 4, ready to share"; notify org.gnome.Software "An update is ready" "Installs when you restart"; sleep 8
opens 4-notices press 1082 24
is "the list is sorted by project" '[(n["project"], len(n["titles"])) for n in s["notices"]] == [("Short film", 2), ("", 1)]'
press 1143 145; sleep 1
is "Quiet can be switched on" 's["quiet"]'
notify org.gnome.Nautilus "Backup is done" "214 GB copied"; sleep 2
is "then a new one only waits in the list" 's["inBar"] == "" and len(s["notices"][0]["titles"]) == 3'
press 1143 145; press 1142 93; sleep 1
is "Clear all clears all" 'not s["quiet"] and s["notices"] == []'
AQ_HOLD=2 hands key Escape; sleep 1
# GNOME's own apps have a way of their own.
gnome_way() { gdbus call --session --dest org.gtk.Notifications --object-path /org/gtk/Notifications --method "org.gtk.Notifications.$1" org.gnome.Nautilus copying "${@:2}" > /dev/null; }
gnome_way AddNotification "{'title': <'Copied'>, 'body': <'12 files'>}"; sleep 3
is "those of GNOME's apps arrive too" 's["inBar"] == "Copied" and s["notices"][0]["project"] == "Short film"'
gnome_way RemoveNotification; sleep 2
is "and leave when the app says so" 's["notices"] == []'

say "Quick controls and the volume"
opens 4-quick press 1047 24
is "the volume is known" 's["sound"] == 40'
press 907 256; sleep 1
is "a click on the slider changes it" '23 <= s["sound"] <= 27 and s["level"] == ""'
case "$(wpctl get-volume @DEFAULT_AUDIO_SINK@ 2>&1)" in *0.2[3-7]*) ok "for the whole computer";; *) bad "but not for the whole computer";; esac
press 904 184; sleep 1
is "the tile for Quiet works" 's["quiet"]'
press 904 184; AQ_HOLD=2 hands key Escape; sleep 1
wpctl set-volume @DEFAULT_AUDIO_SINK@ 0.62; sleep 0.7
is "a change by a key shows at the edge" 's["level"] == "sound" and s["sound"] == 62'
# Painting it takes longer here than it stays, so the key is pressed again and
# again, by next to nothing, until a picture shows it.
edge="1104,190 90x330"; sleep 6; settle; picture /tmp/without.ppm "${edge}"
( while :; do for level in 0.7 0.703; do wpctl set-volume @DEFAULT_AUDIO_SINK@ "${level}"; sleep 0.7; done; done ) & keys=$!
seen=no; since=${SECONDS}
while [ $(( SECONDS - since )) -lt 40 ]; do
    sleep 1; picture /tmp/with.ppm "${edge}"
    if [ -s /tmp/without.ppm ] && [ -s /tmp/with.ppm ] && ! same /tmp/without.ppm /tmp/with.ppm; then seen=yes; break; fi
done
if [ "${seen}" = "yes" ]; then ok "and is on the screen, after $(( SECONDS - since )) seconds"
else bad "but it is not on the screen, not even after 40 seconds: $(status)"; fi
sleep 5; shot 4-volume; kill "${keys}"; wait "${keys}" 2> /dev/null; sleep 6
picture /tmp/with.ppm "${edge}"
if same /tmp/without.ppm /tmp/with.ppm; then ok "nothing of it stays behind"; else bad "something of it stays behind"; fi
is "and goes away again" 's["level"] == ""'

say "Search"
touch "${HOME}/tower wide, take 3.mov"
opens 4-search press 1013 24
AQ_HOLD=2 hands type tower; sleep 1; settle; shot 4-search-file
AQ_HOLD=2 hands key Escape; sleep 1
is "Escape empties it first" 's["panel"] == "search"'
AQ_HOLD=2 hands type restart; AQ_HOLD=2 hands key Return; sleep 1; settle; shot 4-search-sure
is "it asks before it restarts the computer" 's["panel"] == "" and s["asks"] == "Restart the computer?"'
AQ_HOLD=2 hands key Escape; sleep 1; settle
is "Escape says no" 's["asks"] == ""'
press 1013 24; sleep 2; AQ_HOLD=2 hands type calc; sleep 1; settle; shot 4-search-app
AQ_HOLD=3 hands key Return; sleep 5; settle
is "Return opens the app" 's["panel"] == "" and apps["org.gnome.calculator"]["windows"] == 1'
pkill -x gnome-calculato; sleep 2; rm "${HOME}/tower wide, take 3.mov"

say "Sunset"
start_at 2026-12-26T16:52; settle
is "three minutes after sunset it is dark" 's["look"] == "dark"'
shot 5-sunset

say "By day"
start_at 2026-12-26T10:20; settle
is "it is light" 's["look"] == "light"'
other_apps default
is "the accent is a deeper teal" 's["accent"] == "#087c70"'
shot 6-day
notify org.gnome.Nautilus "Footage copied" "38 clips from the card"; sleep 8
opens 6-day-notices press 1082 24; AQ_HOLD=2 hands key Escape; sleep 1
opens 6-day-quick press 1047 24; AQ_HOLD=2 hands key Escape; sleep 1
opens 6-day-plus press 382 24; AQ_HOLD=2 hands key Escape; sleep 1
opens 6-day-search press 1013 24; AQ_HOLD=2 hands type files; settle; shot 6-day-search
AQ_HOLD=2 hands key Escape; AQ_HOLD=2 hands key Escape; sleep 2
opens 7-day-files press 339 24
gnome-text-editor > /dev/null 2>&1 & sleep 6; settle
shot 8-day-apps
pkill -x gnome-text-edit; pkill -x nautilus; sleep 2

say "Questions the engine asks, by day and in the evening"
# The rest is dimmed: a spot far away from the pane gets darker, the bar as well.
bright() { grim -g "$1" -t ppm - | python3 -c 'import sys; d=sys.stdin.buffer.read()[-3000:]; print(sum(d) // 30)'; }
dimmed() { if [ "$(bright "0,8 60x30")" -lt "$1" ] && [ "$(bright "1000,600 60x30")" -lt "$2" ]; then ok "the screen and the bar are dimmed"; else bad "the screen or the bar is not dimmed"; fi; }
bar_was="$(bright "0,8 60x30")"; screen_was="$(bright "1000,600 60x30")"
gjs -m "${HERE}/ask.js" permission > /tmp/permission.txt 2>&1 & sleep 4; settle; shot 12-day-permission
dimmed "${bar_was}" "${screen_was}"
AQ_HOLD=2 hands key Escape; sleep 3
if grep -q "answer: not allowed" /tmp/permission.txt; then ok "Escape does not allow it"; else bad "the permission: $(cat /tmp/permission.txt)"; fi
start_at 2026-12-26T18:40; settle
bar_was="$(bright "0,8 60x30")"; screen_was="$(bright "1000,600 60x30")"
gjs -m "${HERE}/ask.js" password > /tmp/password.txt 2>&1 & sleep 4; settle; shot 12-password
dimmed "${bar_was}" "${screen_was}"
AQ_HOLD=2 hands type "correct horse"; sleep 1; shot 12-password-typed; AQ_HOLD=2 hands key Return; sleep 3
if grep -q "answer: correct horse" /tmp/password.txt; then ok "the password arrives"; else bad "the password: $(cat /tmp/password.txt)"; fi
if grep -q "keeps its own clothes" "${OUT}/gnome-shell.log"; then bad "a question kept its own clothes"; else ok "nothing went wrong dressing them"; fi

say "Pictures and videos of the screen"
# A pretend microphone, that hears nothing.
pw-cli create-node adapter '{ factory.name=support.null-audio-sink node.name=microphone media.class=Audio/Source/Virtual object.linger=true audio.position=[FL FR] }' >> "${OUT}/pipewire.log" 2>&1
panel() { timeout 10 "${QS}" ipc --pid "${shell}" call miracle toggle "$1" > /dev/null; sleep 2; settle; }
gnome-calculator > /dev/null 2>&1 & sleep 6
panel shot; shot 13-part
press 461 693; sleep 1
read -r x y < <(busctl --user --json=short call org.gnome.Shell /io/github/stoneharborent/Miracle/Pictures io.github.stoneharborent.Miracle.Pictures Windows \
    | python3 -c 'import json,sys; w=json.loads(json.load(sys.stdin)["data"][0])[0]; print(w["x"] + w["width"] // 2, w["y"] + w["height"] // 3)')
press "${x:-600}" "${y:-300}"; sleep 1; settle; shot 13-window
AQ_HOLD=2 hands key Return; sleep 4; shot 13-saved
is "Return takes the picture and says so" 's["panel"] == "" and s["inBar"] == "Picture saved"'
found="$(find "${HOME}/Pictures" -name '*.png' | head -1)"
if [ -n "${found}" ]; then ok "it is in $(dirname "${found#"${HOME}"/}")"; cp "${found}" "${OUT}/13-picture-of-a-window.png"
else bad "there is no picture. $(grep -A3 'a picture of the screen' "${OUT}/gnome-shell.log" | head -5)"; fi
sleep 6; panel shot; press 774 693; sleep 1; press 442 693; sleep 1; settle; shot 13-video
press 998 693
for _ in $(seq 45); do sleep 1; status | grep -q '"video":"[0-9]' && break; done
is "it records" 's["video"] not in ("", "starting") and s["panel"] == ""'
sleep 5; shot 13-recording
press 950 24; for _ in $(seq 20); do sleep 1; status | grep -q '"video":""' && break; done; shot 13-stopped
is "Stop ends it and it is saved" 's["video"] == "" and s["inBar"] == "Video saved"'
found="$(find "${HOME}/Videos" -name '*.mp4' -o -name '*.webm' | head -1)"
if [ -n "${found}" ]; then
    about="$(ffprobe -v error -show_entries stream=codec_name,width,height,duration -of csv "${found}" | tr '\n' ' ')"
    if [[ "${about}" == *1444,752* && "${about}" == *aac* || "${about}" == *1444,752* && "${about}" == *opus* ]]; then ok "with sound, in the right size: ${about}"; else bad "the video is not what it should be: ${about}"; fi
    cp "${found}" "${OUT}/13-video.${found##*.}"
else bad "there is no video"; fi
pkill -x gnome-calculato; sleep 2

say "Wi-Fi and Bluetooth, with pretend ones"
# Not from the start, because they add an icon to the bar and move the others.
touch /tmp/radios.please; sleep 3
if grep -q ready /tmp/radios.log; then ok "the pretend ones are there"; else bad "the pretend ones did not start: $(cat /tmp/radios.log)"; fi
quick() { timeout 10 "${QS}" ipc --pid "${shell}" call miracle toggle quick > /dev/null; sleep 2; settle; }
start_at 2026-12-26T18:40; settle; quick; shot 10-tiles
on() { echo "[n[\"name\"] for n in s[\"$1\"] if n[\"connected\"]]"; }
is "one of each is connected" "$(on networks) == [\"Studio\"] and $(on bluetooth) == [\"Headphones\"]"
press 890 110; sleep 1; settle; shot 10-wifi
is "the tile opens the page" 's["panel"] == "quick" and s["part"] == "wifi"'
effort "the networks on the screen" 10
press 900 201; sleep 1; AQ_HOLD=2 hands type "not this one"; settle; shot 10-wifi-password
AQ_HOLD=2 hands key Return; sleep 5; settle; shot 10-wifi-wrong
is "a wrong password does not connect" "$(on networks) == [\"Studio\"]"
AQ_HOLD=2 hands type "correct horse"; AQ_HOLD=2 hands key Return; sleep 4; settle; shot 10-wifi-right
is "it asks again in the same place, and the right one connects" "$(on networks) == [\"Kitchen\"]"
press 900 412; sleep 1; AQ_HOLD=2 hands type Attic; AQ_HOLD=2 hands key Return
AQ_HOLD=2 hands type "correct horse"; settle; shot 10-wifi-hidden; AQ_HOLD=2 hands key Return; sleep 6; settle
is "one that hides its name connects" "$(on networks) == [\"Attic\"]"
press 900 151; sleep 1; settle; shot 10-wifi-forget; press 908 193; sleep 3
is "and can be forgotten" '"Attic" not in [n["name"] for n in s["networks"]]'
AQ_HOLD=2 hands key Escape; sleep 1
is "Escape goes back to the tiles" 's["panel"] == "quick" and s["part"] == ""'
press 1080 110; sleep 1; settle; shot 10-bluetooth
is "Bluetooth has a page too" 's["part"] == "bluetooth"'
press 900 335; sleep 6; settle
is "a new speaker pairs and connects in one click" "$(on bluetooth) == [\"Headphones\", \"Living room speaker\"]"
press 900 335; sleep 5; settle; shot 10-bluetooth-refused
is "a keyboard that refuses is not paired" '"Keyboard K3" not in [n["name"] for n in s["bluetooth"]]'
AQ_HOLD=2 hands key Escape; AQ_HOLD=2 hands key Escape; AQ_HOLD=2 hands key Escape; sleep 2
is "Escape closes one thing at a time" 's["panel"] == ""'
if [ "$(grep 'looking for devices' /tmp/radios.log | tail -1)" = "no longer looking for devices" ]
then ok "it only looks for devices while the page is open"; else bad "it goes on looking for devices"; fi
start_at 2026-12-26T10:20; settle; quick; press 890 110; sleep 1; settle; shot 11-day-wifi
cp /tmp/radios.log "${OUT}/"

say "Changing the project's file while it runs"
sed -i 's/"Short film"/"Camera review"/; s/"project"/"look": "dark", "project"/' "${HOME}/.config/miracleos/desktop.json"
sleep 4
is "the new name and the dark look arrive by themselves" 's["project"] == "Camera review" and s["look"] == "dark"'
sed -i 's/"look"/"accent": "#B48CFF", "look"/' "${HOME}/.config/miracleos/desktop.json"
sleep 4
is "another accent colour arrives by itself" 's["accent"] == "#b48cff"'
told_accent purple
shot 8-other-accent
echo "{ broken" > "${HOME}/.config/miracleos/desktop.json"; sleep 3
is "a broken file changes nothing" 's["project"] == "Camera review"'

say "Doing nothing, with the real clock"
start_at ""; settle; sleep 5
effort "the clock running" 60
awk '/^Pss:/ {printf "  the new desktop: %.0f MB\n", $2 / 1024}' "/proc/${shell}/smaps_rollup" | tee "${OUT}/memory.txt"
survived=no; kill -0 "${shell}" 2> /dev/null && survived=yes

# For the next step: panels over windows need real blur.
say "A panel with blur behind it"
timeout 45 "${QS}" --no-color -p "${HERE}/blur.qml" >> "${OUT}/blur.log" 2>&1 &
sleep 8; settle
effort "our desktop and one blurred panel" 10
shot 9-blur
