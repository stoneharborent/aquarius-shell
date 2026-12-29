# shellcheck shell=bash
# =============================================================================
# talking.sh: the finished agent in the real image, and somebody who talks to it
# =============================================================================
# Source it, then call `begin IMAGE OUTPUT_FOLDER PACKAGE_FOLDER`. It has session.sh
# in it. Only three things are pretend: the voice (ears.sh), whoever does the
# thinking (thinkers.py) and the web pages.
# =============================================================================
# shellcheck source=voice-agent/rehearsal/session.sh
. "$(dirname "${BASH_SOURCE[0]}")/session.sh"

begin() {
    local package="$3" from; out="$2"
    from="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    mkdir -p "${out}" /tmp/tools
    cp "${from}"/*.py "${from}"/*.html "${from}/ears.sh" /tmp/tools/
    # As GitHub hands out a branch: everything in one folder with a name of its own.
    tar -czf /tmp/tools/package.tar.gz --transform 's,^\.,aquarius-shell-0000000,' -C "${package}" .
    chmod -R a+rX /tmp/tools
    ls -la /tmp/tools/package.tar.gz
    start "$1" /tmp/tools || return 1

    root install -m 755 /tools/ears.sh /usr/libexec/aquarius/vane-dictate
    root sh -c 'mkdir -p /dev/accel && : > /dev/accel/accel0'
    pretend="MIRACLE_PRETEND=http://127.0.0.1:8090"
    me systemctl --user set-environment "${pretend}"
    start_page
    (me python3 /tools/thinkers.py 8090 --keep /tmp/said --never sevenfiveone > "${out}/thinkers.log" 2>&1 &)
    log_in || return 1
    # On a Mac the password at the login screen opens the keyring.
    root sh -c 'echo tester:pretend | chpasswd
        { echo "auth required pam_unix.so"; grep -h "pam_oo7" /usr/lib/pam.d/gdm-password /etc/pam.d/gdm-password 2> /dev/null | sort -u
          echo "account required pam_permit.so"; } > /etc/pam.d/pretend
        cat /etc/pam.d/pretend'
    root python3 -I /tools/password.py pretend tester pretend
    hold
    agent="${home}/miracle-agent/miracle"
    diary="${home}/miracle-agent/diary.jsonl"
}

# --------------------------------------------------------------------- hands
poke() { me python3 -I /tools/poke.py "$@" > /dev/null; }
press() { poke key Control Super m; }
types() { sleep 1; poke type "$1"; poke key Return; }

# ---------------------------------------------------------------------- eyes
shot() {    # shot NAME [HEIGHT]: the upper part of the screen
    me rm -f /tmp/shot.png
    me gdbus call --session -d org.gnome.Shell -o /io/github/stoneharborent/Miracle/Pictures \
        -m io.github.stoneharborent.Miracle.Pictures.Take /tmp/shot.png 0 "[0, 0, 1204, ${2:-60}]" > /dev/null
    podman cp mac:/tmp/shot.png "${out}/$1.png" > /dev/null 2>&1
}
# shellcheck disable=SC2329  # `answer` in session.sh calls it
asked() { shot "question-$(date +%H%M%S)" 753; }
is_there() { if me test -e "$1"; then ok "$2"; else bad "$2"; fi; }
is_gone()  { if me test -e "$1"; then bad "$2"; else ok "$2"; fi; }

# ------------------------------------------------------------------ Terminal
terminal() {    # terminal COMMAND: in a new window, and what it says goes into a file as well
    me rm -f /tmp/terminal.log
    read_to=0
    me gtk-launch org.gnome.Ptyxis; sleep 5
    # Behind whatever is in use, because nobody has clicked on it.
    me python3 -I /tools/front.py org.gnome.Ptyxis
    types "$1 | tee -i /tmp/terminal.log"    # -i: Control-C is only for the command
}
sees() {    # sees WORDS [SECONDS]: until Terminal says that, after what was seen before
    local at
    for _ in $(seq $((2 * ${2:-20}))); do
        if at="$(me python3 -I -c '
import sys
try: said = open("/tmp/terminal.log").read()
except OSError: said = ""
at = said.find(sys.argv[2], int(sys.argv[1])); print(at + len(sys.argv[2])); sys.exit(at < 0)' "${read_to}" "$1")"; then
            read_to="${at}"; return 0
        fi
        sleep 0.5
    done
    bad "Terminal never says: $1"; me cat /tmp/terminal.log; shot "no-$(date +%H%M%S)" 753
    return 1
}
said() { me grep -qF -- "$1" /tmp/terminal.log; }
in_front() {    # in_front PATTERN [SECONDS]: until that window is, by its app and its title
    local window end=$(($(date +%s) + ${2:-10}))
    while :; do
        window="$(me "${home}/miracle-agent/parts/hands" miracle look |
            python3 -c 'import json, sys; print(*json.load(sys.stdin)["windows"][0][1:3])')"
        # shellcheck disable=SC2053  # it is a pattern
        [[ "${window}" == $1 ]] && { ok "in front is ${window}"; return 0; }
        [ "$(date +%s)" -ge "${end}" ] && break
        sleep 1
    done
    bad "in front is ${window}"
    return 1
}
# The one command, as it is written in the steps. Only the package comes from here.
fetch_it() {    # fetch_it package, or an older one
    local line; line="$(cat "$(dirname "${BASH_SOURCE[0]}")/../fetch.txt")"
    terminal "${line/https:\/\/codeload*COMMIT/http://127.0.0.1:8000/$1.tar.gz}"
}
ready() {    # ready NAME: until the setup is through
    sees "Ready." 60; sleep 1; shot "$1" 753
    me cat /tmp/terminal.log
    if said "  NO  "; then bad "something is missing"; fi
}
secret() { me timeout 20 secret-tool lookup service miracle-agent account "$1"; }

# -------------------------------------------------------------------- talking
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
looks() { me find /tmp/said -name '*.txt' | sort; }    # what was asked, one file for each look
talk() {    # talk SENTENCE: the key, the words, the key
    local before; before="$(pages)"
    say "\"$1\""
    speech "$1"; press; sleep 1; press
    over "${before}"
}
by() {      # by WHO: the last question went there
    local last; last="$(sed -n 's/^[0-9]* \([a-z-]*\) turn.*/\1/p' "${out}/thinkers.log" | tail -n 1)"
    if [ "${last}" = "$1" ]; then ok "it asked: $1"; else bad "it asked ${last} and not $1"; fi
}

# ---------------------------------------------------------------- off again
remove_it() {
    local one
    say "and off again"
    me env "${pretend}" "${agent}" remove --yes
    is_gone "${home}/miracle-agent" "the folder is gone"
    is_gone "/run/user/${id}/miracle-agent" "and what it wrote while it ran"
    for one in claude chatgpt openai google other; do
        if secret "${one}"; then bad "the secret for ${one} is still in the keyring"; fi
    done
    if me systemctl --user --quiet is-active miracle-agent-brain; then bad "the brain still runs"; else ok "nothing runs"; fi
}
