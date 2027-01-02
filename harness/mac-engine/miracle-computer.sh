# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle-computer.sh: passwords, permissions, Wi-Fi and Bluetooth
# =============================================================================
# Read in by miracle.sh, which has the helpers. What our desktop does together with the rest of the computer.
# =============================================================================
start_at 2026-12-26T10:20; settle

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
is "a new speaker pairs and connects in one click" "sorted($(on bluetooth)) == [\"Headphones\", \"Living room speaker\"]"
press 900 335; sleep 5; settle; shot 10-bluetooth-refused
is "a keyboard that refuses is not paired" '"Keyboard K3" not in [n["name"] for n in s["bluetooth"]]'
AQ_HOLD=2 hands key Escape; AQ_HOLD=2 hands key Escape; AQ_HOLD=2 hands key Escape; sleep 2
is "Escape closes one thing at a time" 's["panel"] == ""'
if [ "$(grep 'looking for devices' /tmp/radios.log | tail -1)" = "no longer looking for devices" ]
then ok "it only looks for devices while the page is open"; else bad "it goes on looking for devices"; fi
start_at 2026-12-26T10:20; settle; quick; press 890 110; sleep 1; settle; shot 11-day-wifi
cp /tmp/radios.log "${OUT}/"
