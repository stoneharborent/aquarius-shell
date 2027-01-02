#!/usr/bin/env bash
# =============================================================================
# choices.sh: every other way to get the thinking done, one after the other
# =============================================================================
#     choices.sh IMAGE PROGRAM OUTPUT_FOLDER PACKAGE_FOLDER
#
# A key for OpenAI at the setup, then `miracle brain` for a ChatGPT plan (with
# its page in the browser), a key for Google and a model on a computer of one's
# own. After each change somebody asks for something, and it has to go to the
# new one. agent.sh does the same with a key for Claude and with a Claude plan.
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/talking.sh
. "${here}/talking.sh"
begin "$1" "$3" "$4" || exit 1

change() { say "somebody else: $1"; terminal "${agent} brain"; sees "Number: " && types "$2"; }
kept() { echo "  chosen: $(me cat "${home}/miracle-agent/thinks.json" | tr -d '\n')"; }

say "the one command, with a key for OpenAI"
fetch_it package
sees "Number: " 60 && types 4
sees "You make one at" && types sk-ant-somebody-elses
sees "That isn't a key for OpenAI" && types sk-this-one-is-wrong
sees "didn't accept your key" && types sk-this-one-is-pretend
ready setup-openai
kept
talk "What is 24 times 18?"; expect "24 times 18 is 432."; by openai
talk "Turn the volume down to half"; expect "The volume is at half."

say "Web is open already"
(me "${browser}" http://127.0.0.1:8000/page.html > /dev/null 2>&1 &)
in_front "${web} *" 60
change "a ChatGPT plan" 3
sees "Continue with ChatGPT"
wait_for 60 grep -q "the page of ChatGPT is open" "${out}/thinkers.log" || bad "the page doesn't open"
in_front "${web} *"
sleep 6; shot chatgpt-page 753
poke key Return    # "Allow" has the keyboard
sees "It works: ChatGPT answered" 30
in_front '*Ptyxis *'
shot chatgpt-done 753
kept
first="$(date +%s)"
talk "What is 24 times 18?"; expect "24 times 18 is 432."; by chatgpt
# The pretend passes are good for a minute, and then the next one has to come by itself.
while [ $(($(date +%s) - first)) -lt 65 ]; do sleep 2; done
talk "Make the accent color orange"; expect "There is no orange, so I took Coral"; by chatgpt
if grep -q "for refresh_token" "${out}/thinkers.log"; then ok "it got a new pass by itself"; else bad "no new pass"; fi
if secret chatgpt | grep -q '"access": "access-[2-9]'; then ok "and the keyring has the new one"; else bad "the keyring has an old pass"; fi

change "Google" 5
sees "You make one at" && types this-one-is-wrong
sees "didn't accept your key" && types this-one-is-pretend
sees "It works: Google answered"
kept
# It writes places in its own way, on a grid of a thousand.
me wpctl set-volume @DEFAULT_AUDIO_SINK@ 0.9
talk "Turn the volume down to half"; expect "The volume is at half."; by google
if grep "google turn 2 .*'click " "${out}/thinkers.log"; then ok "with a click on its own grid"; else bad "without a click"; fi

change "a model at home" 6
sees "Address: " && types 127.0.0.1:8090/own/v1
sees "Model, by the name" && types qwen3.5-vl
sleep 2; poke key Return    # it needs no key
sees "It works: 127.0.0.1:8090 answered"
kept
talk "What is 24 times 18?"; expect "24 times 18 is 432."; by own
say "the same once more, now that the calculator is in front already"
talk "What is 24 times 18?"; expect "24 times 18 is 432."; by own

change "nobody, with Control-C" 2
sees "You make one at"; sleep 1; poke key Control c
sees "Stopped. Nothing has changed."
kept
change "a Claude plan, but no to the program that it needs" 1
sees "Fetch it? Type yes: " && types no
sees "Nothing has changed." && types ""
sees "It stays as it is."
is_gone "${home}/.local/bin/claude" "nothing was fetched"
talk "What is 24 times 18?"; expect "24 times 18 is 432."; by own

say "miracle check"
me env XDG_SESSION_DESKTOP=miracleos "${pretend}" "${agent}" check || bad "check"
me "${agent}" report > "${out}/report.txt"; grep " thinks (" "${out}/report.txt"
if grep -E "is-pretend|is-wrong|access-[0-9]|refresh-[0-9]" "${out}/report.txt"; then bad "a secret is in the report"; else ok "no secret is in the report"; fi
podman cp mac:/tmp/said "${out}/said" > /dev/null 2>&1
remove_it
if grep -qx "ChatGPT: the sign-in is over" "${out}/thinkers.log"; then ok "ChatGPT knows that the sign-in is over"; else bad "ChatGPT doesn't know that the sign-in is over"; fi

root journalctl -b --no-pager -o short-precise > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
[ "${failures}" = 0 ]
