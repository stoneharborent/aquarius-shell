# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle-panels.sh: notifications, quick controls, volume, search, sunset and day
# =============================================================================
# Read in by miracle.sh, which has the helpers. Everything happens with pretend times.
# =============================================================================
start_at 2026-12-26T18:40; settle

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
# One that changes its words, and one that can't wait.
said() {            # said ID TITLE HINTS: a new one with 0. Prints its number.
    gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications \
        --method org.freedesktop.Notifications.Notify Dictation "$1" "" "$2" "" "[]" "{$3}" 5000 | grep -o "[0-9]*,)$" | tr -d ",)"
}
one="$(said 0 "Listening" "")"; sleep 9
is "one more has come and gone" 's["inBar"] == ""'
said "${one}" "Writing it down" "" > /dev/null; sleep 2
is "with new words it shows itself again" 's["inBar"] == "Writing it down"'
said "${one}" "Halfway" "'value': <50>" > /dev/null; sleep 8
said "${one}" "Nearly" "'value': <90>" > /dev/null; sleep 2
is "but not at every step of something that takes a while" 's["inBar"] == ""'
said "${one}" "The battery is empty" "'urgency': <byte 2>" > /dev/null; sleep 9
is "an urgent one stays" 's["inBar"] == "The battery is empty"'
gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications \
    --method org.freedesktop.Notifications.CloseNotification "${one}" > /dev/null; sleep 2
is "until it is taken back" 's["inBar"] == "" and len(s["notices"]) == 1'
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
# In the middle of a film only what can't wait is seen.
bar() { settle; picture "/tmp/bar-$1.ppm" "0,0 1204x46"; }
bar desktop; gjs -m "${HERE}/plain.js" whole 2> "${OUT}/plain.log" & film=$!
sleep 6; bar film
if same /tmp/bar-desktop.ppm /tmp/bar-film.ppm; then bad "the film doesn't cover the bar"; else ok "a film on the whole screen covers the bar"; fi
notify org.gnome.Nautilus "Copied" "All of it"; sleep 2; bar quiet
if same /tmp/bar-film.ppm /tmp/bar-quiet.ppm; then ok "and a notification doesn't disturb it"; else bad "a notification disturbs the film"; fi
sleep 7; one="$(said 0 "The battery is almost empty" "'urgency': <byte 2>")"; sleep 3; bar urgent; shot 4-notice-over-a-film
if same /tmp/bar-film.ppm /tmp/bar-urgent.ppm; then bad "nobody sees over the film that the battery is almost empty"; else ok "an urgent one is seen over the film"; fi
press 800 24; sleep 3; bar after
is "a click on it is an answer" 's["inBar"] == ""'
if same /tmp/bar-film.ppm /tmp/bar-after.ppm; then ok "and then the film has the whole screen again"; else bad "something stays over the film"; fi
kill "${film}"; sleep 2
gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications \
    --method org.freedesktop.Notifications.CloseNotification "${one}" > /dev/null; sleep 1
press 1082 24; sleep 2; press 1142 93; sleep 1; AQ_HOLD=2 hands key Escape; sleep 1
is "nothing of that is left" 's["notices"] == [] and s["panel"] == ""'
# A click does something, wherever it lands.
heard="${OUT}/notice-clicks.txt"; gdbus monitor --session --dest org.freedesktop.Notifications > "${heard}" 2>&1 & listener=$!
wishing() { gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications \
    --method org.freedesktop.Notifications.Notify "$1" 0 "" "$2" "Click anywhere on this one" "['default', 'Show']" "{'desktop-entry': <'$1'>}" 5000 > /dev/null; }
clicks() { grep -c "ActionInvoked.*'default'" "${heard}"; }
gnome-calculator > /dev/null 2>&1 & sleep 4; gnome-text-editor > /dev/null 2>&1 & sleep 6; settle
is "another app is in front" 'not apps["org.gnome.calculator"]["front"]'
wishing org.gnome.Calculator "Sums are done"; sleep 1.5; press 800 24; sleep 2
is "a click on the words in the bar brings the app to the front" 'apps["org.gnome.calculator"]["front"] and s["inBar"] == "" and s["notices"] == []'
if [ "$(clicks)" = 1 ]; then ok "and the app hears of it"; else bad "the app heard $(clicks) clicks: $(cat "${heard}")"; fi
pkill -x gnome-calculato; sleep 2
wishing org.gnome.Calculator "More sums"; sleep 8
opens 4-notice-wish press 1082 24; press 1000 250; sleep 7; settle
is "a click in the list starts an app that had gone" 'apps["org.gnome.calculator"]["windows"] == 1 and s["panel"] == "" and s["notices"] == []'
if [ "$(clicks)" = 2 ]; then ok "after asking it first"; else bad "the app heard $(clicks) clicks"; fi
pkill -x gnome-calculato; pkill -x gnome-text-edit; kill "${listener}"; sleep 2; settle
# A window that another app wants to bring to the front stays where it is, because
# nobody clicked. The engine only marks it, and then the bar says so. Every time.
for page in one two three; do echo "page ${page}" > "/tmp/page-${page}.txt"; done
page() { gnome-text-editor "/tmp/page-$1.txt" > /dev/null 2>&1; sleep "${2:-4}"; }
gnome-text-editor > /dev/null 2>&1 & sleep 6; gnome-calculator > /dev/null 2>&1 & sleep 5; settle
is "an app waits behind another one" 'not apps["org.gnome.texteditor"]["front"] and s["notices"] == []'
page one
is "when a page opens in it, the bar says so" 's["inBar"] == "Text Editor" and not apps["org.gnome.texteditor"]["front"]'
is "and it belongs to its project" 's["notices"][0]["project"] == "Short film"'
shot 4-notice-ready; sleep 6
page two
is "a second page is news as well" 's["inBar"] == "Text Editor" and len(s["notices"][0]["titles"]) == 1'
sleep 6; opens 4-notices-ready press 1082 24; press 1142 93; sleep 1; AQ_HOLD=2 hands key Escape; sleep 1
is "it can be cleared away" 's["notices"] == []'
page three 1.5      # it leaves the bar after six seconds, and the click takes three
is "and the next page is news again" 's["inBar"] == "Text Editor"'
press 800 24; sleep 2
is "a click on it brings the app to the front" 'apps["org.gnome.texteditor"]["front"] and s["notices"] == []'
pkill -x gnome-calculato; pkill -x gnome-text-edit; sleep 2; settle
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

say "The star's menu"
opens 4-star press 27 24
is "a click on the star opens it" 's["panel"] == "star"'
AQ_HOLD=2 hands key Escape; sleep 1
is "Escape puts it away" 's["panel"] == ""'
press 1 1; sleep 2; settle
is "a click in the very corner opens it too" 's["panel"] == "star"'
press 27 24; sleep 1
is "a second click on the star closes it" 's["panel"] == ""'
press 27 24; sleep 2; press 60 81; sleep 1; settle; shot 4-star-sure
is "Restart asks first" 's["panel"] == "" and s["asks"] == "Restart the computer?"'
AQ_HOLD=2 hands key Escape; sleep 1; settle
press 27 24; sleep 2; press 60 115; sleep 1; settle
is "Shut down asks first" 's["panel"] == "" and s["asks"] == "Shut the computer down?"'
AQ_HOLD=2 hands key Escape; sleep 1; settle
is "and Escape says no" 's["asks"] == ""'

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
opens 6-day-star press 27 24; AQ_HOLD=2 hands key Escape; sleep 1
opens 6-day-plus press 382 24; AQ_HOLD=2 hands key Escape; sleep 1
opens 6-day-search press 1013 24; AQ_HOLD=2 hands type files; settle; shot 6-day-search
AQ_HOLD=2 hands key Escape; AQ_HOLD=2 hands key Escape; sleep 2
opens 7-day-files press 339 24
gnome-text-editor > /dev/null 2>&1 & sleep 6; settle
shot 8-day-apps
pkill -x gnome-text-edit; pkill -f files.qml; sleep 2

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
