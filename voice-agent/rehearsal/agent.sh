#!/usr/bin/env bash
# =============================================================================
# agent.sh: the first test as Royce does it, from the one command to the remover
# =============================================================================
#     agent.sh IMAGE PROGRAM OUTPUT_FOLDER PACKAGE_FOLDER
#
# Pastes the command into the Terminal of the real image, gives it a key, says
# the ten sentences with the talk key before and after each, answers its
# questions, stops it in the middle, and takes all of it off again. Only three
# things are pretend: the voice (ears.sh), Claude (claude.py knows the sentences
# by heart) and the web pages.
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
image="$1" out="$3" package="$4"
mkdir -p "${out}" /tmp/tools
cp "${here}"/*.py "${here}"/*.html "${here}/ears.sh" /tmp/tools/
# As GitHub hands out a branch: everything in one folder with a name of its own.
tar -czf /tmp/tools/package.tar.gz --transform 's,^\.,aquarius-shell-0000000,' -C "${package}" .
chmod -R a+rX /tmp/tools
ls -la /tmp/tools/package.tar.gz
start "${image}" /tmp/tools || exit 1

# ------------------------------------------------------------- what is pretend
root install -m 755 /tools/ears.sh /usr/libexec/aquarius/vane-dictate
root sh -c 'mkdir -p /dev/accel && : > /dev/accel/accel0'
me systemctl --user set-environment MIRACLE_CLAUDE=http://127.0.0.1:8090/v1
start_page
(me python3 /tools/claude.py 8090 --keep /tmp/said > "${out}/claude.log" 2>&1 &)
log_in || exit 1
# On a Mac the password at the login screen opens the keyring.
root sh -c 'echo tester:pretend | chpasswd
    { echo "auth required pam_unix.so"; grep -h "pam_oo7" /usr/lib/pam.d/gdm-password /etc/pam.d/gdm-password 2> /dev/null | sort -u
      echo "account required pam_permit.so"; } > /etc/pam.d/pretend
    cat /etc/pam.d/pretend'
root python3 -I /tools/password.py pretend tester pretend
hold

# --------------------------------------------------------------------- helpers
poke() { me python3 -I /tools/poke.py "$@" > /dev/null; }
press() { poke key Control Super m; }
shot() {    # shot NAME [HEIGHT]: the upper part of the screen
    me rm -f /tmp/shot.png
    me gdbus call --session -d org.gnome.Shell -o /io/github/stoneharborent/Miracle/Pictures \
        -m io.github.stoneharborent.Miracle.Pictures.Take /tmp/shot.png 0 "[0, 0, 1204, ${2:-60}]" > /dev/null
    podman cp mac:/tmp/shot.png "${out}/$1.png" > /dev/null 2>&1
}
asked() { shot "question-$(date +%H%M%S)" 753; }
is_there() { if me test -e "$1"; then ok "$2"; else bad "$2"; fi; }
is_gone()  { if me test -e "$1"; then bad "$2"; else ok "$2"; fi; }
diary="${home}/miracle-agent/diary.jsonl"
pages() { me sh -c "cat '${diary}' 2> /dev/null | wc -l"; }
speech() { me mkdir -p "/run/user/${id}/ears"; me tee "/run/user/${id}/ears/speech" > /dev/null <<< "$1"; }
over() {    # over PAGES: wait until the diary has more than that, and show what is new
    for _ in $(seq 200); do [ "$(pages)" -gt "$1" ] && break; sleep 0.5; done
    sleep 1
    me tail -n 1 "${diary}" | tee "${out}/last.json" | python3 -c '
import json, sys
page = json.load(sys.stdin)
for at, kind, what in page["steps"]:
    print(f"    {at:6.2f}  {kind}  " + ", ".join(f"{k}: {v}" for k, v in what.items()))
print("    %6.2f  %s: %s" % (page["took"], page["end"], page["answer"]))' || bad "nothing in the diary"
}
expect() {  # expect WORDS: in the answer
    if grep -qF -- "$1" "${out}/last.json"; then ok "it says: $1"; else bad "it doesn't say: $1"; fi
}
looks() { me find /tmp/said -name '*.txt' | sort; }    # what Claude was told, one file for each look
talk() {    # talk SENTENCE: the key, the words, the key
    local before; before="$(pages)"
    say "\"$1\""
    speech "$1"; press; sleep 1; press
    over "${before}"
}

# ------------------------------------------------------------- the one command
settings() {
    me gsettings get org.gnome.settings-daemon.plugins.media-keys custom-keybindings
    me gsettings get org.gnome.desktop.interface toolkit-accessibility
    me sh -c 'dconf dump / | grep -A4 "custom-keybindings\|toolkit-acc"'
}
said() { grep -qF -- "$1" <(me cat /tmp/setup.log 2> /dev/null); }
install_it() {    # install_it NAME: as it is written in the steps
    say "the one command, in Terminal"
    me gtk-launch org.gnome.Ptyxis; sleep 6
    poke type 'mkdir -p ~/miracle-agent && curl -fsSL http://127.0.0.1:8000/package.tar.gz | tar -xz --strip-components=1 -C ~/miracle-agent && ~/miracle-agent/miracle setup | tee /tmp/setup.log'
    poke key Return
    wait_for 60 said "Paste your key" || bad "it doesn't ask for the key"
    sleep 1; poke type sk-ant-this-one-is-wrong; poke key Return
    wait_for 20 said "Try again" || bad "it takes a wrong key"
    sleep 1; poke type sk-ant-this-one-is-pretend; poke key Return
    wait_for 60 said "Ready." || bad "it isn't ready"
    sleep 1; shot "$1" 753
    me cat /tmp/setup.log
    if said "  NO  "; then bad "something is missing"; fi
}
remove_it() {
    say "and off again"
    me "${home}/miracle-agent/miracle" remove --yes
    is_gone "${home}/miracle-agent" "the folder is gone"
    is_gone "/run/user/${id}/miracle-agent" "and what it wrote while it ran"
    if me timeout 20 secret-tool lookup service miracle-agent account claude; then bad "the key is still in the keyring"; else ok "the key is gone"; fi
    if me systemctl --user --quiet is-active miracle-agent-brain; then bad "the brain still runs"; else ok "nothing runs"; fi
    settings > "${out}/settings-after.txt"
    if diff "${out}/settings-before.txt" "${out}/settings-after.txt"; then ok "the settings are as before"; else bad "the settings are not as before"; fi
}
files() { me find "${home}" -xdev \( -path '*/.cache/*' -o -path '*/keyrings/*' \) -prune -o -type f -print | sort; }

settings | tee "${out}/settings-before.txt"
me gtk-launch org.gnome.Ptyxis; sleep 6    # so that its own files are there before
files > "${out}/files-before.txt"
install_it setup-first
settings
remove_it
files > "${out}/files-after.txt"
echo "  files that are new since before:"; comm -13 "${out}/files-before.txt" "${out}/files-after.txt" | sed 's/^/    /'
me rm -f /tmp/setup.log
install_it setup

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
if me grep -q "in open dialog" "$(looks | tail -n 1)"; then bad "Claude still saw the save panel"; else ok "Claude saw that the panel was gone"; fi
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
say "how much memory it takes"
me systemctl --user show miracle-agent-brain -p MemoryCurrent,MemoryPeak,CPUUsageNSec
say "miracle check"
me env XDG_SESSION_DESKTOP=miracleos MIRACLE_CLAUDE=http://127.0.0.1:8090/v1 "${home}/miracle-agent/miracle" check || bad "check"
me "${home}/miracle-agent/miracle" report > "${out}/report.txt"; wc "${out}/report.txt"
podman cp mac:/tmp/said "${out}/said" > /dev/null 2>&1
remove_it

root journalctl -b --no-pager -o short-precise > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
[ "${failures}" = 0 ]
