# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle-desk.sh: the bar, the list behind the plus and the wall of projects
# =============================================================================
# Read in by miracle.sh, which has the helpers. Ends with the desktop at rest.
# =============================================================================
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
is "Files opened and is in front" 'apps["miracleos-files"]["windows"] == 1 and apps["miracleos-files"]["front"]'
gnome-text-editor > /dev/null 2>&1 & gnome-calculator > /dev/null 2>&1 &
sleep 8; settle
is "apps outside the project come after it" '[a["id"] for a in s["apps"]][3] == "miracleos-files" and len(s["apps"]) == 6'
is "Files is not in front any more" 'not apps["miracleos-files"]["front"]'
press 339 24; sleep 3
is "clicking its icon brings it back" 'apps["miracleos-files"]["front"]'
shot 4-evening-apps
effort "three apps open" 10
pkill -x gnome-calculato; pkill -x gnome-text-edit; pkill -f files.qml; sleep 3; settle
is "closed apps leave the bar again" 'len(s["apps"]) == 4 and not any(a["windows"] for a in s["apps"])'
picture /tmp/again.ppm
if same /tmp/clear.ppm /tmp/again.ppm; then ok "the time scale is back on the empty desktop"
else bad "the empty desktop does not look as it did"; shot 4-evening-again; fi

say "Impatient clicks"
hands move 600 500; AQ_HOLD=3 hands doubleclick 339 24; sleep 3; settle
is "a double click opens one window and not two" 'apps["miracleos-files"]["windows"] == 1'
pkill -f files.qml; soon 'apps["miracleos-files"]["windows"] == 0'
AQ_HOLD=1 hands click 339 24; soon 'apps["miracleos-files"]["windows"] == 1'
pkill -f files.qml; press 339 24; sleep 3; settle
is "closed at once and clicked again, it opens again" 'apps["miracleos-files"]["windows"] == 1'
pkill -f files.qml; sleep 3; settle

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
is "Files is open in this project" 's["projects"][0]["windows"] == 1 and apps["miracleos-files"]["windows"] == 1'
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
is "going back brings the window back" 's["panel"] == "" and s["project"] == "Short film" and s["hidden"] == 0 and apps["miracleos-files"]["windows"] == 1'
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
pkill -f files.qml; sleep 2
cp /tmp/desktop.json "${desk_file}"; sleep 3

say "Windows of other projects"
one=io.github.stoneharborent.Single
printf '[Desktop Entry]\nType=Application\nName=Zebra\nExec=gjs -m %s/single.js\n' "${HERE}" > "${apps_folder}/${one}.desktop"
python3 - "${desk_file}" <<'PY'
import json, sys
saved = json.load(open(sys.argv[1]))
saved["projects"]["novel"] = {"name": "Novel", "apps": ["org.gnome.Nautilus"]}
json.dump(saved, open(sys.argv[1], "w"))
PY
sleep 3
to_project() { miracleos-desktop project "$1" "${one}"; sleep 4; settle; }
by_name() { miracleos-desktop toggle search; sleep 3; AQ_HOLD=2 hands type "$1"; sleep 1; AQ_HOLD=3 hands key Return; sleep "$2"; settle; }
windows() { is "$1" "s[\"project\"] == \"$2\" and [p[\"windows\"] for p in s[\"projects\"]] == $3 and $4"; }
by_name zebra 7
windows "a window that its app opens hidden is seen all the same" "Short film" "[1, 0]" 'apps["io.github.stoneharborent.single"]["front"]'
to_project novel
is "it stays in its project" 's["project"] == "Novel" and s["hidden"] == 1'
by_name zebra 9; shot 4-fetched
windows "an app that has one window only brings it along" Novel "[0, 1]" 's["hidden"] == 0 and apps["io.github.stoneharborent.single"]["front"]'
to_project short-film
case "$(miracleos-desktop open "${one}")" in ?*) bad "another program can't open an app";; esac; sleep 6; settle
windows "another program can ask for the same" "Short film" "[1, 0]" 's["hidden"] == 0 and apps["io.github.stoneharborent.single"]["front"]'
case "$(miracleos-desktop open no.such.App)" in "There is no app"*) ok "and hears if there is no such app";; *) bad "it doesn't hear that there is no such app";; esac
pkill -f single.js; sleep 2
by_name "text editor" 7
windows "an app that can open more of them" "Short film" "[1, 0]" 'apps["org.gnome.texteditor"]["front"]'
to_project novel; by_name "text editor" 9
windows "gets a new one, and the other stays where it was" Novel "[1, 1]" 's["hidden"] == 1 and apps["org.gnome.texteditor"]["front"]'
pkill -x gnome-text-edit; sleep 2; to_project short-film
rm "${apps_folder}/${one}.desktop"; cp /tmp/desktop.json "${desk_file}"; sleep 3

say "Doing nothing, with the real clock"
start_at ""; settle; sleep 5
effort "the clock running" 60
awk '/^Pss:/ {printf "  the new desktop: %.0f MB\n", $2 / 1024}' "/proc/${shell}/smaps_rollup" | tee "${OUT}/memory.txt"

# For the next step: panels over windows need real blur.
say "A panel with blur behind it"
timeout 45 "${QS}" --no-color -p "${HERE}/blur.qml" >> "${OUT}/blur.log" 2>&1 &
sleep 8; settle
effort "our desktop and one blurred panel" 10
shot 9-blur
