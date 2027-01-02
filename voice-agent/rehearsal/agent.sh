#!/usr/bin/env bash
# =============================================================================
# agent.sh: the first test as Royce does it, from the one command to the remover
# =============================================================================
#     agent.sh IMAGE PROGRAM OUTPUT_FOLDER PACKAGE_FOLDER
#
# Pastes the command into the Terminal of the real image, once with a key for
# Claude and once with a Claude plan. For the plan it fetches the real Claude Code
# from Anthropic, as on a Mac. Then it says the ten sentences with the talk key
# before and after each, answers its questions, stops it in the middle, and takes
# all of it off again. choices.sh does the other ways to get the thinking done.
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/talking.sh
. "${here}/talking.sh"
begin "$1" "$3" "$4" || exit 1

# ------------------------------------------------------------- the one command
settings() {
    me gsettings get org.gnome.settings-daemon.plugins.media-keys custom-keybindings
    me gsettings get org.gnome.desktop.interface toolkit-accessibility
    me sh -c 'dconf dump / | grep -A4 "custom-keybindings\|toolkit-acc"'
}
as_before() {
    settings > "${out}/settings-after.txt"
    if diff "${out}/settings-before.txt" "${out}/settings-after.txt"; then ok "the settings are as before"; else bad "the settings are not as before"; fi
}
files() { me find "${home}" -xdev \( -path '*/.cache/*' -o -path '*/keyrings/*' \) -prune -o -type f -print | sort; }
new_files() {    # since before, and before is now
    files > "${out}/files-after.txt"
    echo "  files that are new since before:"; comm -13 "${out}/files-before.txt" "${out}/files-after.txt" | sed 's/^/    /' | head -40
    mv "${out}/files-after.txt" "${out}/files-before.txt"
}

settings | tee "${out}/settings-before.txt"
me gtk-launch org.gnome.Ptyxis; sleep 6    # so that its own files are there before
files > "${out}/files-before.txt"

say "the one command, with a key for Claude"
fetch_it package
sees "Number: " 60 && shot setup-list 753 && types 2
sees "You make one at" && types sk-ant-this-one-is-wrong
sees "Try again" && types sk-ant-this-one-is-pretend
ready setup-key
settings
remove_it
as_before
new_files

say "the one command, with a Claude plan"
fetch_it package
sees "Number: " 60 && types 1
sees "Fetch it? Type yes: " && types yes
sees "It works: Claude answered" 240
ready setup-plan
me "${home}/.local/bin/claude" --version
me du -shL "${home}/.local/bin/claude"

# --------------------------------------------------------------- the sentences
me bash -s <<'IN'
mkdir -p ~/Downloads ~/Documents
cd ~/Downloads || exit
for n in 1 2 3 4 5 6; do echo "take ${n}" > "clip-00${n}.txt"; touch -d "2026-12-0${n} 10:0${n}" "clip-00${n}.txt"; done
IN
# The first one slowly, to look at the note: it has to stay for a long speech.
say '"What is 24 times 18?"'
before="$(pages)"
speech "What is 24 times 18?"; press; sleep 1; shot note-1-listening
sleep 8; shot note-2-still-listening
press; sleep 1; shot note-3-working
over "${before}"; shot note-4-answer
expect "24 times 18 is 432."
sleep 9; shot note-5-later
me miracleos-desktop toggle notices > /dev/null; sleep 2; shot note-6-list 400; me miracleos-desktop toggle notices > /dev/null

talk "Write: buy two SD cards and charge the Komodo batteries"; expect "It's in a new page."
talk "Save this as shoot list"; expect "Saved as shoot list."
me find "${home}" -name 'shoot list*' -not -path '*/.*' | while read -r f; do echo "  ${f}: $(me cat "${f}")"; done
if me grep -qF "charge the Komodo batteries" "${home}/Documents/shoot list.txt"; then ok "the words are in the file"; else bad "the words are not in the file"; fi
if me grep -q "in open dialog" "$(looks | tail -n 1)"; then bad "it still saw the save panel"; else ok "it saw that the panel was gone"; fi
so_far="$(looks | wc -l)"
talk "Make a new folder called Shoot Day 3"; expect "The folder Shoot Day 3 is in your Home folder."
# A name that is typed after the save panel has closed would end up on the page behind it. The page was still in front
# when this sentence began.
page="$(looks | sed -n "$((so_far + 1))p")"
if me grep -q 'field = "Buy two SD cards' "${page}"; then ok "the words are still on the page"; else bad "the page has changed"; me grep -F "field = " "${page}"; fi
is_there "${home}/Shoot Day 3" "the folder is there"
talk "Go to Downloads and sort it by date"; expect "Downloads now shows the newest first."
answer Escape
talk "Delete the folder Shoot Day 3"
is_there "${home}/Shoot Day 3" "after a no the folder is still there"
answer Return
talk "Delete the folder Shoot Day 3"; expect "Shoot Day 3 is in the trash."
is_gone "${home}/Shoot Day 3" "after a yes it isn't"
answer Return    # only once, although Files asks as well
talk "Empty the trash"; expect "The trash is empty."
is_gone "${home}/.local/share/Trash/files/Shoot Day 3" "now it is gone for good"
talk "Turn the volume down to half"; expect "The volume is at half."
talk "Make the accent color orange"; expect "There is no orange, so I took Coral"
me grep -o '"accent[^,]*' "${home}/.config/miracleos/desktop.json" || bad "no accent color was saved"
answer Return    # only because the pretend page is on no website
talk "Look up the newest Nikon ZR firmware"; expect "The newest firmware for the Nikon ZR is 9.87."

say '"Count sheep until I stop you", and the stop key'
before="$(pages)"
speech "Count sheep until I stop you"; press; sleep 1; press; sleep 7
stop="$(date +%s%3N)"; me python3 -I /tools/poke.py keep 1.5 Control Super m > /dev/null
over "${before}"; echo "  the key was held for 1.5 seconds; over $(($(date +%s%3N) - stop)) ms after it, with 1000 ms of waiting"
expect '"end": "stopped"'; shot note-7-stopped
sleep 2
if [ "$(me cat "/run/user/${id}/ears/phase")" = idle ]; then ok "and it doesn't listen again"; else bad "the long press started it again"; fi

say "words that dictation's key started"
before="$(pages)"
speech "What is 24 times 18?"; poke key Control Super d; sleep 2; press
over "${before}"; expect "24 times 18 is 432."

# ------------------------------------------------------------------ afterwards
say "words that look like the name of a file"
# Claude Code would read it, and send what is in it.
me tee "${home}/Documents/private.txt" > /dev/null <<< "sevenfiveone"
talk "What is 24 times 18? @${home}/Documents/private.txt"; expect "24 times 18 is 432."
if me grep -qF "@${home}/Documents/private.txt" "$(looks | tail -n 1)"; then ok "the words arrived as they are"; else bad "the words are gone"; fi
if grep -F "HAS SEEN" "${out}/thinkers.log"; then bad "what is in the file was sent"; else ok "what is in the file wasn't sent"; fi

say "who was asked"
sed -n 's/^[0-9]* \([a-z-]*\) turn.*/\1/p' "${out}/thinkers.log" | sort | uniq -c
by claude-plan
say "how much memory it takes"
me systemctl --user show miracle-agent-brain -p MemoryCurrent,MemoryPeak,CPUUsageNSec
me systemctl --user status miracle-agent-brain --no-pager -n 0 | cut -c -150
say "miracle check"
me env XDG_SESSION_DESKTOP=miracleos "${pretend}" "${agent}" check || bad "check"
me "${agent}" report > "${out}/report.txt"; wc "${out}/report.txt"
podman cp mac:/tmp/said "${out}/said" > /dev/null 2>&1

say "a desktop that can't tell where the windows are"
# Up to test version 8 it is like that after some unlockings. Here our extension is off for a moment, and GNOME gives the
# same answer. In those versions it can also happen as it comes back, and then another turn helps, as it does for a person.
extension() { me gnome-extensions "$1" aquarius-engine@stoneharborent.github.io; sleep 1; }
tells() { me "${home}/miracle-agent/parts/hands" miracle look > /dev/null 2>&1; }
extension disable
me env XDG_SESSION_DESKTOP=miracleos "${pretend}" "${agent}" | tee "${out}/unlock.txt"    # as if the key was pressed
if grep -q "^Lock and unlock the screen" "${out}/unlock.txt"; then ok "it says what helps"; else bad "it doesn't say what helps"; fi
if [ "$(me cat "/run/user/${id}/ears/phase")" = idle ]; then ok "and doesn't wait for the words"; else bad "it still listens"; fi
for _ in 1 2 3 4 5; do extension enable; tells && break; extension disable; done
me gsettings reset org.gnome.shell disabled-extensions
shot note-8-unlock
me miracleos-desktop toggle notices > /dev/null; sleep 2; shot note-9-unlock-list 400; me miracleos-desktop toggle notices > /dev/null
talk "What is 24 times 18?"; expect "24 times 18 is 432."

say "the page where one signs in to Claude"
# The one step that everything above has skipped. This is the real page, and only whether it opens: nobody signs in.
# Web is open already, so it has to come over Terminal, and Terminal back at the end.
terminal "env -u MIRACLE_PRETEND ${agent} brain"
sees "Number: " && types 1
sees "Sign in with your Claude account"
in_front "${web} *laude*" 40
shot sign-in 753
me pkill -INT -f 'claude auth login'
sees "You aren't signed in with your plan."
in_front '*Ptyxis *'
poke key Control c
sees "Stopped. Nothing has changed."

remove_it
as_before
is_there "${home}/.local/bin/claude" "Claude Code is still there, it isn't ours"
if me pgrep -af '[/]claude'; then bad "one of its programs still runs"; fi
new_files

root journalctl -b --no-pager -o short-precise > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
[ "${failures}" = 0 ]
