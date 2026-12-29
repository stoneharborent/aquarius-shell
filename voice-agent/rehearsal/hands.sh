#!/usr/bin/env bash
# =============================================================================
# hands.sh: the agent's eyes and hands in the real image, without a model
# =============================================================================
#     hands.sh IMAGE PROGRAM OUTPUT_FOLDER
#
# Goes through the apps of the ten test sentences with written orders
# (`miracle try`): opens them, presses, clicks, types, asks. Everything a model
# could order runs through the same code here, only that a list decides.
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
image="$1" program="$2" out="$3"
mkdir -p "${out}" /tmp/tools && cp "${program}" /tmp/tools/agent
cp "${here}/poke.py" "${here}/page.html" "${here}/../agent/ask.js" "${here}/../agent/apps.py" /tmp/tools/ && chmod -R a+rX /tmp/tools
start "${image}" /tmp/tools || exit 1
# Our own windows and the browser only tell about themselves when somebody listens.
me gsettings set org.gnome.desktop.interface toolkit-accessibility true
me bash -s <<'IN'
mkdir -p ~/Downloads ~/Documents
cd ~/Downloads || exit
for n in 1 2 3 4 5 6; do echo "take ${n}" > "clip-00${n}.txt"; touch -d "2026-12-0${n} 10:0${n}" "clip-00${n}.txt"; done
IN
# A second project, for the step "projects".
me tee "${home}/.config/miracleos/desktop.json" > /dev/null <<'JSON'
{"project":"short-film","projects":{"short-film":{"name":"Short film","apps":["miracleos-files"]},"novel":{"name":"Novel","apps":[]}}}
JSON
log_in || exit 1
hold
start_page

me python3 -I /tools/apps.py | me tee /tmp/apps.json > "${out}/apps.json"
python3 - "${out}/apps.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
for a in d["apps"]:
    print(f"  {a['name']}: {a['id']}" + (f"  windows {a['classes']}" if a["classes"] != [a["id"]] else "") + (f"  also {a['also']}" if a["also"] else ""))
print("  folders:", d.get("folders"), "links:", d.get("links"), "places:", d["places"])
PY

try() {    # try NAME ORDER...: a list of orders, and every picture the brain would get
    local name="$1" took; shift
    say "${name}"
    me mkdir -p "/tmp/keep/${name}"
    if ! me timeout 150 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js --keep "/tmp/keep/${name}" "$@" \
        | tee "${out}/${name}.log" | grep --line-buffered -v '"event":"\(picture\|did\)"'; then bad "${name}"; whole_screen "${out}/${name}-screen"; fi
    took="$(sed -n 's/.*"event":"picture","look":\([0-9]*\),"ms":\([0-9]*\).*/\1 \2/p' "${out}/${name}.log")"
    echo "  pictures took $(cut -d' ' -f2 <<< "${took}" | sort -n | tr '\n' ' ')ms, the looks in that $(cut -d' ' -f1 <<< "${took}" | sort -n | tr '\n' ' ')ms"
    podman cp "mac:/tmp/keep/${name}" "${out}/${name}" > /dev/null 2>&1
}
is_there() { if me test -e "$1"; then ok "$2"; else bad "$2"; fi; }

try calculator 'open "Calculator"' 'press [2]' 'press [4]' 'press [×]' 'press [1]' 'press [8]' 'press [=]' 'has 432' \
    'click [C]' 'click [7]' 'has field: 7' 'type "*6"' 'press enter' 'has 42' 'now' 'press [Main Menu]' 'has Preferences' 'press escape' 'lacks Preferences'

try text 'open "Text Editor"' 'type "buy two SD cards and charge the Komodo batteries"' 'has Komodo' 'press ctrl+s' 'press ctrl+a' 'type "shoot list"' \
    'now' 'see' 'press [Save]' 'lacks What is it called?' 'see'
me find "${home}" -name 'shoot list*' -not -path '*/.*' 2> /dev/null | sort -u | while read -r f; do echo "  ${f}: $(me cat "${f}")"; done
try text-again 'press ctrl+t' 'type "naïve café – “quoted”"' 'has naïve café' 'press ctrl+s' 'has What is it called?' 'press ctrl+a' 'type "shoot list"' \
    'press [Save]' 'has Replace' 'now' 'press escape' 'lacks Replace' 'now' 'press [Save]' 'has Replace' 'press return' 'lacks What is it called?' 'see'
me find "${home}" -name 'shoot list*' -not -path '*/.*' 2> /dev/null | sort -u | while read -r f; do echo "  ${f}: $(me cat "${f}")"; done

# GNOME's Files, or our own one where the desktop has it.
if grep -q '"miracleos-files"' "${out}/apps.json"; then
    answer Return Escape
    try files 'open "Home"' 'press ctrl+shift+n' 'type "Shoot Day 3"' 'press return' 'has row:Shoot Day 3' 'click [row:Shoot Day 3]' 'now' \
        'ask Move the folder “Shoot Day 3” to the trash?' 'press delete' 'lacks row:Shoot Day 3' 'now' 'press ctrl+z' 'has row:Shoot Day 3' \
        'fails no: ask And everything else too?'
    is_there "${home}/Shoot Day 3" "the folder is back"
    # This question is one of Files itself, and it covers the screen.
    try for-good 'press [row:Shoot Day 3]' 'press shift+delete' 'has for good?' 'now' 'see' 'press [Keep it]' 'lacks for good?' 'now' \
        'press shift+delete' 'now' 'press escape' 'lacks for good?' 'press shift+delete' 'has for good?' 'press [button:Delete]' 'lacks row:Shoot Day 3' 'see'
    # Both times when they are asked about it.
    if [ "$(grep -c '"asks":\["Delete “Shoot Day 3” for good?","This can.t be undone."\]' "${out}/for-good.log")" = 2 ]; then
        ok "its question is seen"; else bad "its question isn't seen"; fi
    if me test -e "${home}/Shoot Day 3"; then bad "the folder is still there"; else ok "the folder is gone"; fi
    try downloads 'open "Downloads"' 'has clip-001' 'press [List]' 'see' 'press [Changed]' 'see' 'press [button:Downloads]' 'has menuitem:Order' 'press [Order]' \
        'has Newest first' 'see' 'press [Newest first]' 'lacks Newest first' 'see'
    in_files="has tab:List"
else
    answer Return Escape
    try files 'open "Files"' 'press ctrl+shift+n' 'has Folder Name' 'type "Shoot Day 3"' 'press [Create]' 'has Shoot Day 3. Folder' \
        'click [Shoot Day 3. Folder]' 'has “Shoot Day 3” selected' 'now' 'ask Move the folder “Shoot Day 3” to the trash?' 'press delete' \
        'lacks Shoot Day 3. Folder' 'now' 'press ctrl+z' 'has Shoot Day 3. Folder' 'fails no: ask And everything else too?'
    try downloads 'open "Downloads"' 'has clip-001' 'press [View Options]' 'press [Last Modified]' 'now' 'see'
    in_files="has View Options"
fi
# A panel that nobody has answered stands beside the other apps.
try aside 'open "Text Editor"' 'press ctrl+t' 'type "left open"' 'press ctrl+s' 'has What is it called?' 'open "Files"' "${in_files}" 'now' \
    'open "Text Editor"' 'press [button: Cancel]' 'lacks What is it called?'

try settings 'open "Sound settings"' 'has Volume' 'click [slider: Volume]' 'now' 'see' 'open "Color and look settings"' 'has Coral' 'press [Coral]' 'see' \
    'press [Screen]' 'has Bigger' 'see' 'open "Settings"' 'in Settings'

try web 'open "web"' 'press ctrl+l' 'type "127.0.0.1:8000/page.html"' 'now' 'press enter' 'has C 3.21' 'see' 'type [Email address] a@b.example' 'now' \
    'press [Tell me about new versions]' 'fails secure_field: type [password:] secret' 'scroll [document: Pretend camera firmware] 0 4000' 'has Better sound' 'scroll [document: Pretend camera firmware] 0 -4000' 'press [Send]' 'now' 'see'
try link 'open "http://127.0.0.1:8000/page.html?older"' 'has C 3.21'
# It leaves a private window alone, and works in another one.
try private 'press ctrl+shift+p' 'in a private window' 'fails private_app: press ctrl+l' 'now' 'see' 'open "web"' 'has field:' \
    'press ctrl+shift+p' 'in a private window' 'open "http://127.0.0.1:8000/page.html?newer"' 'has C 3.21'

# Real pages have hundreds of things on them. Only to look at: a site may be slow
# today, or take this computer for a robot.
before="${failures}"
try search 'open "https://duckduckgo.com/?q=Nikon%20ZR%20firmware"' 'wait 6000' 'now' 'see'
try maker 'open "https://downloadcenter.nikonimglib.com/en/index.html"' 'wait 6000' 'now' 'see'
failures="${before}"

try switching 'open "Calculator"' 'in Calculator' 'open "Files"' 'in Files' 'open "Text Editor"' 'in Text Editor' 'open "Calculator"' 'in Calculator' \
    'fails open_not_found: open "Photoshop"'

# A page for a browser that somebody has put away.
away() { for _ in $(seq "$1"); do me python3 -I /tools/poke.py key Super h > /dev/null; sleep 1; done; }
try page-before 'open "web"' 'has field:'
away 1; try page-away 'open "http://127.0.0.1:8000/page.html?away"' 'has C 3.21'

# The same apps in two projects, and some of their windows put away. Each has to stay in its own. A desktop
# from before test version 8 can't go to a project when it is asked, and says so.
if [ -z "$(me miracleos-desktop project short-film none 2>&1)" ]; then
    project() { me miracleos-desktop project "$1" none; sleep 4; }
    asks() { me miracleos-desktop status | tail -n 1 | python3 -I -c "import json, sys; s = json.load(sys.stdin); print(*($1))"; }
    windows() { asks "p['windows'] for p in s['projects'] if p['key'] == '$1'"; }    # windows KEY: how many are in this project
    front() { asks "a['id'] for a in s['apps'] if a['front']"; }    # the app in front, if its window belongs to the project that is open
    try projects 'open "Calculator"' 'click [C]' 'click [7]' 'has field: 7' 'open "Characters"' 'in Characters' 'open "Text Editor"' 'press ctrl+t' \
        'type "the short film"' 'open "Files"'
    first="$(windows short-film)"
    away 2; try projects-away 'now' 'open "Text Editor"' 'has the short film' 'open "Files"' "${in_files}"
    project novel
    try projects-second 'open "Calculator"' 'lacks field: 7' 'click [8]' 'has field: 8' 'open "Text Editor"' 'lacks the short film' 'type "the novel"' \
        'open "Files"' "${in_files}" 'open "http://127.0.0.1:8000/page.html?novel"' 'has C 3.21'
    whole_screen "${out}/projects-second-screen"
    second="$(windows novel)"
    if [ "$(windows short-film)" = "${first}" ] && [ "${second}" = 4 ]; then ok "each window is in its own project"
    else bad "windows in the first project: ${first}, then $(windows short-film). In the second: ${second} of 4"; fi
    # Some apps only have one window, and then it has to come over. From test version 10 on the desktop
    # fetches it, and then it belongs to this project.
    try projects-one 'open "Characters"' 'in Characters'
    if [[ "$(me miracleos-desktop open no.such.App)" = "There is no app"* ]]; then
        if [ "$(windows short-film) $(windows novel)" = "$((first - 1)) 5" ]; then ok "the only window belongs here now"
        else bad "after fetching it $(windows short-film) and $(windows novel), before ${first} and ${second}"; fi
    fi
    first="$(windows short-film)" second="$(windows novel)"
    project short-film
    try projects-back 'open "Calculator"' 'has field: 7' 'open "Text Editor"' 'has the short film' 'open "Files"' "${in_files}"
    # Now both projects have some that are put away, and only the desktop knows whose they are. Before its
    # first click it can't bring one up, and a person has clicked there long ago.
    me python3 -I /tools/poke.py click 900 24 > /dev/null
    away "${first}"
    try projects-whose 'now' 'open "Calculator"' 'has field: 7' 'open "Text Editor"' 'has the short film' 'open "Files"' "${in_files}"
    if [ "$(windows short-film) $(windows novel)" = "${first} ${second}" ]; then ok "and stays there"
    else bad "now $(windows short-film) and $(windows novel), before ${first} and ${second}"; fi
    # The page has the name that is in the title of both windows already.
    try projects-page 'open "http://127.0.0.1:8000/page.html?away"' 'has C 3.21'
    if [ "$(front)" = miracleos-browser ]; then ok "and its page comes in the browser of this project"
    else bad "in front of this project: $(front)"; whole_screen "${out}/projects-page-screen"; fi
fi

# The person goes to another app in the middle of it.
try before-away 'open "Calculator"' 'in Calculator'
(sleep 6; me /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js 'open "Text Editor"') > /dev/null 2>&1 &
try away 'in Calculator' 'fails the session is over: wait 9000' > "${out}/away.txt"
cat "${out}/away.txt"
if grep -q 'You went to Text Editor' "${out}/away.txt"; then ok "it stopped"; else bad "it went on"; fi

# Miracle Drive, where the desktop knows it. Somebody is signed in who is only pretended, and most of the files aren't here.
if me test -e /desktop/harness/mac-engine/pretend-drive.mjs; then
    cp "$(command -v node)" /tmp/tools/
    pretend_drive() {    # pretend_drive NAME FOLDER [new]: its log is NAME.log, and with "new" nobody has signed in yet
        local name="$1"; shift
        root pkill -f pretend-drive.mjs; sleep 1
        (me /tools/node /desktop/harness/mac-engine/pretend-drive.mjs "$@" > "${out}/${name}.log" 2>&1 &)
        sleep 2
        me python3 -I /tools/apps.py | me tee /tmp/apps.json > "${out}/apps-drive.json"
    }
    pretend_drive pretend-drive "${home}/Miracle Drive"
    answer Return
    try drive 'open "Miracle Drive settings"' 'in Settings' 'wait 2000' 'now' 'see' 'open "Miracle Drive"' 'has row:Exports' 'press [row:Exports]' \
        'press return' 'has row:Horizon' 'see' 'press [row:Horizon]' 'ask Delete “Horizon” for good?' 'press delete' 'has for good?' 'now' 'see' \
        'press [button:Delete]' 'lacks row:Horizon' 'see'
    if grep -q '^POST /delete ' "${out}/pretend-drive.log"; then ok "it is gone from the Drive"; else bad "the Drive wasn't told"; fi
    # Its main folders belong to all devices, and there Files asks something else.
    answer Return
    try everywhere 'open "Miracle Drive"' 'has row:Films' 'press [row:Films]' 'ask Delete “Films”?' 'press delete' 'has on all devices?' 'now' 'see' \
        'press [Keep it]' 'lacks on all devices?' 'has row:Films'
    if grep -q '"asks":\["Delete “Films” on all devices?"' "${out}/everywhere.log"; then ok "its question is seen"; else bad "its question isn't seen"; fi
    # The email can be typed for somebody, but never a password. In the pictures it has to be black.
    pretend_drive pretend-drive-new "${home}/Another Miracle Drive" new
    try sign-in 'open "Miracle Drive settings"' 'in Settings' 'has Your email' 'type [Your email] you@example.com' 'has you@example.com' \
        'fails secure_field: type [password:] a-good-password' 'now' 'see' 'press [Create an account]' 'has password:' 'see' \
        'open "Files"' 'press [Sign in]' 'has Your email' 'fails secure_field: type [password:] a-good-password' 'see'
fi

root journalctl -b --no-pager > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
[ "${failures}" = 0 ]
