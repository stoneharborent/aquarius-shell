# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle-first.sh: the first start, and the notch of a MacBook
# =============================================================================
# Read in by miracle.sh, which has the helpers. A person answers all six
# questions with the keyboard and the mouse, and the computer has to do as told.
# On a computer that can have Miracle Drive there are seven.
# =============================================================================
say "The first start"
rm -f "${HOME}/.config/miracleos/desktop.json"
touch /tmp/first.please /tmp/radios.please
for _ in $(seq 20); do [ -e /tmp/first.ready ] && break; sleep 1; done
start_at 2026-12-26T18:40; settle; shot 16-hello
is "somebody new is asked" 's["first"]["at"] == "language" and s["project"] != "Short film"'
is "it knows what is set now" 's["first"]["zone"] == "America/Los_Angeles" and s["first"]["language"] != ""'
# The stars move here, and nothing on this machine helps the engine paint them. So
# measure with less motion, which has to stop every one of them.
mkdir -p "${HOME}/.config/miracleos"
echo '{ "calm": true }' > "${HOME}/.config/miracleos/desktop.json"; sleep 3
is "less motion doesn't end the questions" 's["first"]["at"] == "language"'
effort "the first question on the screen, with less motion" 10

told() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1. It is: $2, not $3"; fi; }
mine() { gdbus call --system --dest org.freedesktop.Accounts --object-path "/org/freedesktop/Accounts/User$(id -u)" \
    --method org.freedesktop.DBus.Properties.Get org.freedesktop.Accounts.User "$1" | sed "s/^(<'//; s/'>,)\$//"; }
AQ_HOLD=2 hands type "german aus"; settle; shot 16-language
AQ_HOLD=2 hands key Return; sleep 3
is "a language is found by its English name" 's["first"]["language"] == "de_AT.UTF-8"'
is "and brings its keyboard along" 's["first"]["keyboard"] == "at"'
told "the computer has the keyboard" "$(gsettings get org.gnome.desktop.input-sources sources | cut -c1-14)" "[('xkb', 'at')"
case "$(mine Language)" in de*) ok "the account has the language: $(mine Language)";; *) bad "the account has another language: $(mine Language)";; esac
press 370 399; sleep 1; AQ_HOLD=2 hands type "new york"; settle; shot 16-zone; AQ_HOLD=2 hands key Return; sleep 3
is "a time zone too" 's["first"]["zone"] == "America/New_York" and s["first"]["wrong"] == ""'
told "the computer has it" "$(readlink /etc/localtime | sed 's/.*zoneinfo.//')" America/New_York
AQ_HOLD=2 hands key Return; sleep 2; settle; shot 16-wifi
is "then the Wi-Fi" 's["first"]["at"] == "wifi"'
AQ_HOLD=2 hands key Return; sleep 2
is "then your name" 's["first"]["at"] == "you"'
AQ_HOLD=2 hands type "Mara Quinn"; settle; shot 16-name; AQ_HOLD=2 hands key Return; sleep 3; settle
told "the account has it" "$(mine RealName)" "Mara Quinn"
is "then the color" 's["first"]["at"] == "color" and s["accent"].lower() == "#19b5a5"'
AQ_HOLD=2 hands key Right; AQ_HOLD=2 hands key Right; settle; shot 16-color
is "it changes at once" 's["accent"].lower() != "#19b5a5"'
AQ_HOLD=2 hands key Return; sleep 2
AQ_HOLD=2 hands type "Short film"; settle; shot 16-project; AQ_HOLD=2 hands key Return; sleep 2; settle; shot 16-ready
is "and then you're ready" 's["first"]["at"] == "ready"'
AQ_HOLD=2 hands key Return; sleep 4; settle; shot 16-desktop
is "the desktop is there, with the project and the color" 's["first"] == {} and s["project"] == "Short film" and s["accent"].lower() != "#19b5a5" and len(s["apps"]) > 0'
start_at 2026-12-26T18:40; settle
is "it asks only once" 's["first"] == {} and s["project"] == "Short film"'

touch /tmp/account.please
for _ in $(seq 40); do [ -s /tmp/account.made ] && break; sleep 1; done; sleep 1
case "$(cat /tmp/account.made)" in *wheel*\$y\$*|*wheel*\$6\$*) ok "without any account it makes one, with a password";; *) bad "no account was made: $(cat /tmp/account.made /tmp/account.txt)";; esac
if grep -q "correct horse" "${OUT}"/*.log /tmp/first.log /tmp/account.txt; then bad "the password is in a log"; else ok "the password is in no log"; fi
cp /tmp/first.log "${OUT}/first.log"

say "The first start, on a computer that can have Miracle Drive"
echo '{ "calm": true }' > "${HOME}/.config/miracleos/desktop.json"
node "${SHELL_DIR}/harness/mac-engine/pretend-drive.mjs" "${HOME}/Miracle Drive" new > "${OUT}/pretend-drive.log" 2>&1 & drive=$!
start_at 2026-12-26T18:40; settle
for _ in language wifi you color; do AQ_HOLD=2 hands key Return; sleep 3; done; settle; shot 16-drive
is "it has found the Drive at home, and has a code for a phone" 's["first"]["at"] == "drive" and s["drive"]["from"] == "aquarius" and s["drive"]["hasCode"]'
kill -USR1 "${drive}"; sleep 4; settle; shot 16-drive-stays
is "after a yes on the phone it asks what stays here" 's["first"]["at"] == "drive" and s["drive"]["state"] == "" and s["drive"]["on"] == []'
press 559 474; sleep 2
is "Story worlds does" 's["drive"]["on"] == ["Story worlds"]'
AQ_HOLD=2 hands key Return; sleep 3; settle
is "then comes the first project" 's["first"]["at"] == "project"'
if grep -q '^POST /choice {"keep":\["[^"]*"\]}' "${OUT}/pretend-drive.log"; then ok "and Drive has heard it"; else bad "Drive wasn't told: $(cat "${OUT}/pretend-drive.log")"; fi
AQ_HOLD=2 hands type "Second film" + key Return; sleep 3; AQ_HOLD=2 hands key Return; sleep 4; settle
is "and then the desktop is there" 's["first"] == {} and s["project"] == "Second film"'
if pgrep -f miracle/drive.js > /dev/null; then bad "Drive's helper is still running"; else ok "and Drive's helper is gone"; fi
kill "${drive}"

say "The notch"
# There is none on the MacBook Neo, so this pretends that the screen has one.
export MIRACLE_NOTCH="panel_width 2408 panel_height 1506 cutout 1059 0 290 58 0 20 9 9 scanout_offset_y 0"
black() { grim -g "$1" -t ppm - | python3 -c 'import sys; d=sys.stdin.buffer.read()[-300:]; sys.exit(max(d) > 2)'; }
notify() {          # notify APP TITLE WORDS HINTS
    gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications \
        --method org.freedesktop.Notifications.Notify "$1" 0 "" "$2" "$3" "[]" "{'desktop-entry': <'$1'>$4}" 5000 > /dev/null
}
beside="672,36 20x3"
start_at 2026-12-26T10:20; settle; shot 17-notch
if black "560,2 80x20"; then ok "it is black where the notch is"; else bad "it isn't black where the notch is"; fi
if black "${beside}"; then bad "it is wide while nothing runs"; else ok "and no wider than it"; fi
notify org.gnome.Nautilus "Footage copied" "38 clips from the card" ""
seen=no; for _ in $(seq 8); do if black "${beside}"; then seen=yes; shot 17-notch-notice; break; fi; done
if [ "${seen}" = "yes" ]; then ok "a notification makes it wider"; else bad "a notification doesn't show in it"; fi
sleep 8; settle
if black "${beside}"; then bad "it stays wide"; else ok "and then it is small again"; fi
notify aquarius-editor "Export" "Scene 4" ", 'value': <int32 62>"; sleep 12; settle; shot 17-notch-export
is "an export has left the bar" 's["inBar"] == ""'
if black "${beside}"; then ok "but the notch still shows how far it is"; else bad "the notch doesn't show how far it is"; fi
unset MIRACLE_NOTCH
