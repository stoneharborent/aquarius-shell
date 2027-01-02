# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle-settings.sh: Settings, and whether what you change there really changes
# =============================================================================
# Read in by miracle.sh, which has the helpers. The window is 930 by 685 on this
# screen, and the engine is told to put new windows in the middle, so its corner is
# at 137,58. The numbers after `at` are counted from there.
# =============================================================================
say "Settings"
gsettings set org.gnome.mutter center-new-windows true
gsettings set org.gnome.desktop.wm.keybindings toggle-fullscreen "['<Control><Super>f']"
touch /tmp/first.please /tmp/radios.please
for _ in $(seq 20); do [ -e /tmp/first.ready ] && break; sleep 1; done
export MIRACLE_DRIVE_PATIENCE=900000    # this machine is slow: only closing Settings tells Drive what was chosen
start_at 2026-12-26T18:40; settle

at() { press $((137 + $1)) $((58 + $2)); }
type_in() { AQ_HOLD=2 hands type "$1"; sleep 1; }
return_key() { AQ_HOLD=2 hands key Return; sleep 2; }
page() { miracleos-settings "$1"; sleep 2; settle; }
kept() {            # kept "what" SCHEMA KEY VALUE
    local now; now="$(gsettings get "$2" "$3")"
    if [ "${now}" = "$4" ]; then ok "$1"; else bad "$1. It is ${now}, not $4"; fi
}

opens 18-color gtk-launch miracleos-settings
is "the app list opens it" 's["settings"]["page"] == "color"'
is "it stands in the bar like any app" 'apps["miracleos-settings"]["windows"] == 1 and apps["miracleos-settings"]["front"]'
is "the engine tells it how things are" 's["settings"]["values"]["text"] == 1 and s["settings"]["screen"]["size"] == "normal"'
effort "Settings on the screen" 10
at 594 628; sleep 2
is "another wallpaper for this project" 'any(p["open"] and p["wall"] == "clouds" for p in s["projects"])'
at 399 362; sleep 2
is "another color" 's["accent"].lower() != "#19b5a5"'
at 594 491; sleep 3; settle; shot 18-color-light
is "always light" 's["look"] == "light"'
at 793 491; sleep 2

AQ_HOLD=2 hands click 260 143; type_in "bigger text"; settle; shot 18-easier
is "a setting is found by what it does" 's["settings"]["page"] == "easier"'
at 555 174; sleep 2; kept "bigger text in the apps" org.gnome.desktop.interface text-scaling-factor 1.25
at 858 174; sleep 2; kept "stronger contrast in the apps" org.gnome.desktop.a11y.interface high-contrast true
is "and in our own desktop" 's["strong"]'
at 858 222; sleep 2; kept "a bigger pointer" org.gnome.desktop.interface cursor-size 48
settle; shot 18-easier-strong
at 858 174; at 858 222; at 555 174; sleep 2; kept "and back again" org.gnome.desktop.interface text-scaling-factor 1.0

page screen; shot 18-screen
is "it only offers sizes that this screen has" 's["settings"]["screen"]["sizes"] == ["normal"]'
page sound; shot 18-sound
is "the page can be asked for" 's["settings"]["page"] == "sound"'
page networks; shot 18-networks
page bluetooth; shot 18-bluetooth
page projects; shot 18-projects
is "it knows which app opens what" '"pictures" in s["settings"]["opens"] or "web" in s["settings"]["opens"]'
page battery; shot 18-battery
page computer; shot 18-computer
is "it knows this computer" 's["settings"]["computer"] != ""'
AQ_HOLD=2 hands click 260 143; type_in "miracle drive"
is "no Miracle Drive on a computer that can't have it" 's["settings"]["page"] != "drive"'

page keys; sleep 3; settle; shot 18-keys
is "it knows the keyboard" 's["settings"]["keyboard"] != ""'
at 800 338; sleep 2; type_in "german aus"; settle; shot 18-keyboards; return_key
is "another keyboard" 's["settings"]["keyboard"] == "at"'
case "$(gsettings get org.gnome.desktop.input-sources sources)" in "[('xkb', 'at')"*) ok "the computer has it";; *) bad "the computer has another keyboard: $(gsettings get org.gnome.desktop.input-sources sources)";; esac
# The rest is typed on the keyboard we know.
gsettings set org.gnome.desktop.input-sources sources "[('xkb', 'us')]"; sleep 2

page you; sleep 2; settle
at 800 338; sleep 2; type_in "Mara Quinn"; shot 18-name; return_key; settle
is "your name" 's["settings"]["name"] == "Mara Quinn"'
at 800 404; sleep 2; type_in "not my password"; return_key; type_in "blue horse battery"; return_key; type_in "blue horse battery"; return_key; sleep 4; settle; shot 18-password-wrong
is "a wrong old password is noticed" 's["settings"]["wrong"] == "password-old"'
page computer; page you; sleep 2; at 800 404; sleep 2
type_in "${PASSWORD}"; return_key; type_in "blue horse battery"; return_key; type_in "blue horse battery"; return_key; sleep 5; settle; shot 18-password
is "a new password" 's["settings"]["right"] == "password" and s["settings"]["wrong"] == ""'
if grep -q "blue horse\|not my password" "${OUT}"/*.log; then bad "a password is in a log"; else ok "no password is in a log"; fi

page notices; shot 18-notices
note_from() { gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications \
    --method org.freedesktop.Notifications.Notify "$1" 0 "" "$2" "" "[]" "{'desktop-entry': <'$1'>}" 5000 > /dev/null; sleep 2; }
note_from org.gnome.Nautilus "Footage copied"
is "a notification shows in the bar" 's["inBar"] == "Footage copied"'
sed -i 's/^{/{ "hush": ["org.gnome.nautilus"],/' "${HOME}/.config/miracleos/desktop.json"; sleep 2
note_from org.gnome.Nautilus "Copied again"
is "not from an app that you hushed" 's["hush"] == ["org.gnome.nautilus"] and s["inBar"] != "Copied again"'
is "but it is in the list" 'any("Copied again" in g["titles"] for g in s["notices"])'

at 73 26; sleep 3; settle; shot 18-filled
# The whole screen has no bar above the window, so the square is higher up there.
how_large() { python3 "${HERE}/sizes.py" miracleos-settings; }
AQ_HOLD=2 hands chord Control Super f; sleep 2; large="$(how_large)"; press 73 26; sleep 2; large="${large}, then $(how_large)"
if [ "${large}" = "1204x753, then 1204x705" ]; then ok "on the whole screen its square gives the window back"; else bad "on the whole screen its square does something else: ${large}"; fi
at 460 -40; sleep 1       # the bar, so that the pointer is out of the way
press 23 74; sleep 2
is "it closes" 's["settings"] == {} and "miracleos-settings" not in apps'
if pgrep -f miracle/keeper.js > /dev/null; then bad "its helper is still running"; else ok "and its helper is gone"; fi

say "Miracle Drive's page"
for part in helper door; do
    if node "${SHELL_DIR}/tests/drive-${part}-tests.mjs"; then ok "its ${part} does what it says"; else bad "something is wrong with its ${part}"; fi
done
node "${SHELL_DIR}/harness/mac-engine/pretend-drive.mjs" "${HOME}/Miracle Drive" > "${OUT}/pretend-drive.log" 2>&1 & drive=$!
sleep 2; page drive; shot 18-drive
is "it says what stays here, and what doesn't fit" 's["drive"]["state"] == "" and s["drive"]["on"] == ["Drops", "Films", "Story worlds"] and s["drive"]["full"] == ["Exports"]'
at 875 371; at 875 425; sleep 1; settle; shot 18-drive-films
is "what doesn't fit stays off, and Films goes" 's["drive"]["on"] == ["Drops", "Story worlds"]'
if grep -q "POST /keep" "${OUT}/pretend-drive.log"; then bad "Drive was told too early"; else ok "nothing happens yet"; fi
at 23 31; sleep 2       # it isn't filling the screen now
if grep -q '^POST /keep .*"keep":false' "${OUT}/pretend-drive.log"; then ok "whoever closes Settings has decided"; else bad "Drive wasn't told: $(cat "${OUT}/pretend-drive.log")"; fi
if pgrep -f miracle/drive.js > /dev/null; then bad "its helper is still running"; else ok "and its helper is gone"; fi
kill "${drive}"

say "Signing in to Miracle Drive"
node "${SHELL_DIR}/harness/mac-engine/pretend-drive.mjs" "${HOME}/Another Miracle Drive" new > "${OUT}/pretend-drive-new.log" 2>&1 & drive=$!
sleep 2; page drive; sleep 2; settle; shot 18-drive-door
is "it finds the Drive at home, and has a code for a phone" 's["drive"]["state"] == "out" and s["drive"]["from"] == "aquarius" and s["drive"]["hasCode"]'
AQ_HOLD=2 hands type "you@example.com" + key Tab + type "nonsense" + key Return; sleep 3; settle; shot 18-drive-door-wrong
is "a wrong password is noticed" 's["drive"]["state"] == "out" and s["drive"]["wrong"] == "enter"'
AQ_HOLD=2 hands chord Control a + type "a-good-password" + key Return; sleep 4; settle; shot 18-drive-choose
is "after the right one it asks what stays here" 's["drive"]["state"] == "" and s["drive"]["on"] == [] and s["drive"]["full"] == ["Exports"]'
at 875 425; at 842 250; sleep 4; settle; shot 18-drive-chosen
is "Films does" 's["drive"]["on"] == ["Films"]'
if grep -q '^POST /choice {"keep":\["[^"]*"\]}' "${OUT}/pretend-drive-new.log"; then ok "and Drive hears it"; else bad "Drive wasn't told: $(cat "${OUT}/pretend-drive-new.log")"; fi
if grep -q "a-good-password\|nonsense" "${OUT}"/*.log; then bad "a password is in a log"; else ok "no password is in a log"; fi
at 23 31; sleep 2; kill "${drive}"
