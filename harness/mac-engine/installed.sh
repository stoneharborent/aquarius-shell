#!/usr/bin/env bash
# =============================================================================
# installed.sh: log in to the MiracleOS desktop the way a person does
# =============================================================================
#     installed.sh IMAGE OUTPUT_FOLDER            everything below
#     installed.sh IMAGE OUTPUT_FOLDER unplugged  only what a screen can do to it
#     installed.sh IMAGE OUTPUT_FOLDER sizes      only Smaller, Normal and Bigger
#     installed.sh IMAGE OUTPUT_FOLDER start      only the first moments, in slow motion
#
# The other checks start our desktop by hand. This one starts the whole operating
# system in a container, with systemd, and logs somebody in twice: to MiracleOS,
# and afterwards to GNOME. It is about everything around the desktop: that it
# starts, comes back after a fall, hears its keys, keeps its settings to itself,
# and leaves GNOME as it was.
#
# Only the login screen itself is missing. Trying that takes a whole pretend Mac,
# which aquarius-os has.
# =============================================================================
set -uo pipefail
IMAGE="${1:?which image?}"
OUT="$(cd "${2:?which folder should the results go in?}" && pwd)"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ONLY="${3:-}"
failures=0
say() { echo ""; echo "== $*"; }
ok()  { echo "  OK    $*"; }
bad() { echo "  FAIL  $*"; failures=$((failures + 1)); }

podman rm -f mac > /dev/null 2>&1
podman run -d --name mac --privileged --systemd=always \
    -v "${HERE}:/harness:ro" -v "${OUT}:/results" "${IMAGE}" /sbin/init > /dev/null || exit 1
trap 'podman rm -f mac > /dev/null 2>&1' EXIT
root() { podman exec "$@"; }
for _ in $(seq 60); do
    case "$(root mac systemctl is-system-running 2> /dev/null)" in running|degraded) break;; esac; sleep 2
done
# A fall leaves its last moments in /tmp, inside. Only now: systemd sets this as it starts.
sysctl -q -w kernel.core_pattern=/tmp/core.%e.%p
id="$(root mac id -u tester)"
home="$(root mac getent passwd tester | cut -d: -f6)"
type_in() { podman exec -i --user tester -w "${home}" -e HOME="${home}" mac "$@"; }
me() {              # as the person, in the session
    podman exec --user tester -w "${home}" -e HOME="${home}" -e LANG=en_US.UTF-8 -e WAYLAND_DISPLAY=wayland-0 -e AQ_POINTS=1204x753 -e AQ_HOLD=2 \
        -e XDG_RUNTIME_DIR="/run/user/${id}" -e DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/${id}/bus" mac "$@"
}
setting() { me env DCONF_PROFILE="$1" gsettings "${@:2}"; }
running() { me systemctl --user --quiet is-active "$1"; }
owner()  { me busctl --user status "$1" 2> /dev/null | sed -n 's/^Comm=//p'; }
wait_for() { local n="$1"; shift; for _ in $(seq "${n}"); do "$@" > /dev/null 2>&1 && return 0; sleep 1; done; return 1; }
is()     { # is "what" 'python about s'
    local now; now="$(me miracleos-desktop status 2>&1 | tail -n 1)"
    if python3 -c 'import json, sys; s = json.loads(sys.argv[1]); sys.exit(not eval(sys.argv[2]))' "${now}" "$2" 2> /dev/null
    then ok "$1"; else bad "$1. The desktop says: ${now:0:600}"; fi
}
shot()   { if me grim -c "/tmp/$1.png" && podman cp "mac:/tmp/$1.png" "${OUT}/"; then ok "picture: $1.png"; else bad "no picture: $1"; fi; }
same()   { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1. It is: $2, not: $3"; fi; }

# There is no graphics card and no screen in here, and nobody at the login screen.
root -i -e ONLY="${ONLY}" mac bash -s <<'IN'
mkdir -p /etc/systemd/user/org.gnome.Shell@.service.d /etc/environment.d
cat > /etc/systemd/user/org.gnome.Shell@.service.d/pretend.conf <<'UNIT'
[Service]
ExecStart=
ExecStart=/usr/bin/gnome-shell --mode=%i --headless --virtual-monitor 2408x1506,4816x3012,4012x2508,3612x2260,3212x2008,2768x1732,1928x1204
TimeoutStartSec=120
UNIT
mkdir -p /etc/systemd/user/miracleos-desktop.service.d
printf '[Service]\nLimitCORE=infinity\n' > /etc/systemd/user/miracleos-desktop.service.d/pretend.conf
cat > /etc/environment.d/90-pretend.conf <<'ENV'
LIBGL_ALWAYS_SOFTWARE=1
GSK_RENDERER=cairo
QT_WAYLAND_FRAME_CALLBACK_TIMEOUT=0
ENV
cat > /etc/systemd/system/pretend-login@.service <<'UNIT'
[Service]
User=tester
PAMName=login
WorkingDirectory=~
Environment=XDG_SESSION_TYPE=wayland XDG_SESSION_CLASS=user XDG_SESSION_DESKTOP=%i DESKTOP_SESSION=%i
ExecStart=/usr/bin/bash /etc/pretend-login %i
UNIT
# The same two lines the login screen reads.
cat > /etc/pretend-login <<'SH'
file=/usr/share/wayland-sessions/$1.desktop
names="$(sed -n 's/^DesktopNames=//p' "${file}")"
XDG_CURRENT_DESKTOP="$(echo "${names%;}" | tr ';' ':')"
export XDG_CURRENT_DESKTOP
exec bash -lc "exec $(sed -n 's/^Exec=//p' "${file}" | head -1)"
SH
# Whoever sits at a computer may do small things without a password. Nobody sits here.
printf 'polkit.addRule(function(action, subject) { if (subject.user == "tester") return polkit.Result.YES; });\n' > /etc/polkit-1/rules.d/00-pretend.rules
if [ "${ONLY}" = unplugged ]; then sed -i 's/ --virtual-monitor .*//' /etc/systemd/user/org.gnome.Shell@.service.d/pretend.conf; fi
# Without a graphics card GNOME moves nothing, unless it is told to.
if [ "${ONLY}" = start ]; then
    sed -i 's/ --virtual-monitor .*/ --force-animations --virtual-monitor 1204x752/' /etc/systemd/user/org.gnome.Shell@.service.d/pretend.conf
    echo GNOME_SHELL_SLOWDOWN_FACTOR=8 >> /etc/environment.d/90-pretend.conf
fi
systemctl daemon-reload
# GNOME only locks when there is a login screen. Without a graphics card this one
# never shows anything.
systemctl start --no-block gdm
systemctl start "user@$(id -u tester).service"
IN

# -----------------------------------------------------------------------------
# From the login screen to the desktop. Until our desktop is there, every picture has to
# be one plain color, from edge to edge, that gets darker: no old wallpaper, no box.
if [ "${ONLY}" = start ]; then
    say "The first moments"
    root -d mac systemctl start pretend-login@miracleos
    me timeout 60 bash -c 'mkdir -p /tmp/first; n=0
        until [ -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ]; do sleep 0.05; done
        for _ in $(seq 150); do n=$((n + 1)); grim -t ppm -s 0.25 "/tmp/first/$(printf %03d "${n}").ppm" 2> /dev/null; done'
    podman cp mac:/tmp/first "${OUT}/first"
    if python3 - "${OUT}/first" <<'PY'
import pathlib, sys
seen, before = [], []
for file in sorted(pathlib.Path(sys.argv[1]).glob("*.ppm")):
    data = file.read_bytes()
    if not data:
        continue
    _, size, _, dots = data.split(b"\n", 3)
    wide, high = map(int, size.split())
    # The middle, a corner, and between the two.
    now = tuple(tuple(dots[3 * (y * high // 100 * wide + x * wide // 100):][:3]) for x, y in ((50, 50), (2, 97), (20, 30)))
    if not seen or seen[-1][1] != now:
        seen.append((file.stem, now))
for number, now in seen[:60]:
    print("   ", number, *now)
# The very first ones are empty: the engine hasn't drawn anything yet.
while seen and max(map(max, seen[0][1])) == 0:
    seen.pop(0)
plain = [i for i, (_, now) in enumerate(seen) if max(abs(a - b) for one in now for a, b in zip(one, now[0])) <= 2]
black = [i for i in plain if max(seen[i][1][0]) <= 2]
if not black:
    sys.exit("it never was black")
if black[0] < 2:
    sys.exit("nothing of the fading was seen")
odd = [seen[i][0] for i in range(black[0]) if i not in plain]
if odd:
    sys.exit(f"not one plain color: {odd}")
PY
    then ok "it fades to black from edge to edge, and then the desktop is there"; else bad "something else shows before the desktop"; fi
    if command -v ffmpeg > /dev/null; then ffmpeg -v error -y -i "${OUT}/first/%03d.ppm" -vf tile=10x15 -frames:v 1 "${OUT}/first.png" || true; fi
    root mac journalctl -b --no-pager > "${OUT}/journal-start.txt"
    grep -E 'aquarius-engine|JS ERROR' "${OUT}/journal-start.txt" | head -20
    echo ""; echo "${failures} problem(s)"
    [ "${failures}" -eq 0 ]; exit
fi

say "What somebody had set in GNOME before"
setting user set org.gnome.desktop.interface cursor-size 33
setting user set org.gnome.desktop.peripherals.keyboard repeat false
setting user set org.gnome.desktop.interface cursor-blink false
# Nobody touches anything for minutes here, and it would lock.
setting miracleos set org.gnome.desktop.session idle-delay 0
extensions="$(setting user get org.gnome.shell disabled-extensions)"

if [ "${ONLY}" = browser ]; then
    type_in bash -c 'mkdir -p ~/.config/miracleos && cat > ~/.config/miracleos/desktop.json' <<'JSON'
{ "project": "short-film", "projects": {
    "short-film": { "name": "Short film", "apps": ["miracleos-browser", "miracleos-files", "org.gnome.Settings"] },
    "novel": { "name": "Novel", "apps": ["miracleos-browser"] } } }
JSON
fi

say "Logging in to MiracleOS"
root mac systemctl start pretend-login@miracleos
if wait_for 120 running miracleos-desktop.service; then ok "the desktop is running"; else
    bad "the desktop never started"
    root mac journalctl -b --no-pager > "${OUT}/journal.txt"; me systemctl --user --failed --no-pager; tail -120 "${OUT}/journal.txt"; exit 1
fi
sleep 25
falls() { me systemctl --user show -P NRestarts miracleos-desktop.service; }
last_moments() {    # what the desktop was doing when it fell
    local core
    for core in $(root mac sh -c 'ls /tmp/core.* 2> /dev/null | head -n 3'); do
        echo "  what it was doing, in ${core}:"
        root mac sh -c "eu-stack --core=${core} 2>&1 | head -n 60" | cut -c1-220 | sed 's/^/    /'
    done
}

# --- a throwaway branch: only our own browser ------------------------------------------------
if [ "${ONLY}" = browser ]; then
    at=http://127.0.0.1:8125
    ask() { me systemd-run --user --quiet --pipe --wait --collect timeout 60 "$@"; }
    hand() { me env AQ_HOLD=0.3 timeout 30 python3 /harness/more/hands.py "$@"; sleep 0.8; }
    press() { me timeout 40 python3 /harness/more/press.py "$@"; sleep 1.2; }
    desk() { me miracleos-desktop status | tail -n 1 | cut -c1-700 | sed 's/^/  /'; }
    go() { hand chord Control l + type "$1" + key Return; sleep 3; }
    # Where the window of an app is: "x y width height".
    place() { me busctl --user call --json=short org.gnome.Shell /io/github/stoneharborent/Miracle/Pictures io.github.stoneharborent.Miracle.Pictures Windows | python3 -c 'import json, sys
for one in json.loads(json.load(sys.stdin)["data"][0]):
    if one["app"] == sys.argv[1]:
        print(one["x"], one["y"], one["width"], one["height"]); break' "$1"; }
    where() { read -r x y w h < <(place "$1"; echo 0 0 0 0); echo "  $2: $1 at ${x} ${y}, ${w} by ${h}"; }
    front() { me miracleos-desktop project short-film "$1"; sleep 2.5; }
    me busctl --user set-property org.a11y.Bus /org/a11y/bus org.a11y.Status IsEnabled b true
    setting miracleos set org.gnome.desktop.interface toolkit-accessibility true
    root -d mac runuser -u tester -- python3 /harness/more/site.py; sleep 2
    # As on a MacBook Neo.
    me gdctl set --logical-monitor --primary --monitor Meta-0 --scale 2; sleep 8
    me python3 /harness/more/hands.py stay & sleep 3
    shot c00-desktop
    say "In a project"
    ask xdg-open ${at}/index.html; sleep 24; shot c01-first; where miracleos-browser first
    ask xdg-open ${at}/permit.html; sleep 4; shot c02-two; desk
    say "What opens over it"
    press "About this site"; shot c03-lock; hand key Escape
    press "Short film"; shot c04-menu; hand key Escape
    hand rightclick $((x + 700)) $((y + 460)); shot c05-page-menu; hand key Escape
    hand chord Control l + type cal; sleep 1; shot c06-suggestions; hand key Escape + key Escape
    hand chord Control f + type permit; shot c07-find; hand key Escape
    hand chord Control l + key Tab + key Tab + key Tab; shot c08-tab
    go ${at}/choose.html; hand key space; sleep 1; shot c09-choose; hand key Escape
    say "Small windows"
    go ${at}/order.html; hand key Return; sleep 3; shot c10-small; hand chord Control w
    go ${at}/place.html; hand key Return; sleep 1; shot c11-asks; hand key Escape
    say "A download, while somebody is in Files"
    go ${at}/fetch.html; hand key Return; sleep 1; shot c12-comes
    ask xdg-open "${home}/Videos"
    for n in 1 2 3 4 5 6 7; do sleep 1.5; shot "c13-message-${n}"; done
    say "Two halves, and the file goes from one to the other"
    where miracleos-files "before"
    hand chord Super Right; sleep 1; where miracleos-files "right half"
    front miracleos-browser; where miracleos-browser "before"
    hand chord Super Left; sleep 1; where miracleos-browser "left half"; shot c14-halves
    me env AQ_BEFORE_DROP=1.5 AQ_HOLD=1 timeout 30 python3 /harness/more/hands.py drag $((x + 29)) $((y + h - 75)) 860 420; sleep 3; shot c15-pulled
    me sh -c 'ls -l ~/Videos ~/Downloads' | sed 's/^/  /'
    say "How large it is"
    hand doubleclick $((x + w - 8)) $((y + 26)); sleep 1; where miracleos-browser "a double click on its head"; shot c16-whole
    hand doubleclick $((x + 214)) $((y + 26)); sleep 1; where miracleos-browser "and another"; shot c17-again
    press "Fill the screen"; where miracleos-browser "the square"; press "Fill the screen"; where miracleos-browser "and again"; shot c18-square
    hand chord Super Down; sleep 1; where miracleos-browser "Super Down"
    hand chord Super Left; sleep 1; where miracleos-browser "Super Left"
    hand chord Super Down; sleep 1; where miracleos-browser "Super Down"; shot c19-own
    hand drag $((x + w + 4)) $((y + 300)) $((x + w - 196)) $((y + 300)); sleep 1; where miracleos-browser "its right edge pulled 200 to the left"
    hand drag $((x + 214)) $((y + 26)) $((x + 264)) $((y + 66)); sleep 1; where miracleos-browser "its head pulled by 50 and 40"; shot c20-moved
    front miracleos-files; where miracleos-files "the same with Files"
    hand chord Super Down; sleep 1; where miracleos-files "Super Down"
    hand chord Super Left; sleep 1; where miracleos-files "Super Left"
    hand chord Super Down; sleep 1; where miracleos-files "Super Down"; shot c20-files
    say "The other pages"
    front miracleos-browser; hand chord Super Up; sleep 1; where miracleos-browser "Super Up"
    go ${at}/permit.pdf; shot c21-pdf
    go nowhere.invalid; shot c22-nowhere
    hand chord Control ,; shot c23-settings; hand key Escape
    hand chord Control h; shot c24-history; hand key Escape
    hand chord Control p; sleep 4; shot c25-print; hand key Escape
    say "Private"
    ask miracleos-browser --private-window ${at}/index.html; sleep 6; shot c26-private; desk
    hand chord Control w; sleep 1; shot c27-private-over
    say "Another project"
    me miracleos-desktop project novel miracleos-browser; sleep 6; shot c28-novel
    front miracleos-browser; shot c29-back; desk
    say "By daylight, and to another project from the menu of the browser"
    hand chord Control Shift w; sleep 1
    me python3 -c 'import json, os
path = os.path.expanduser("~/.config/miracleos/desktop.json")
kept = json.load(open(path)) | {"look": "light"}
json.dump(kept, open(path, "w"))'
    sleep 5; shot d00-day; desk
    press "Short film"; shot d01-menu; press "Novel"; sleep 4; shot d02-other-project; desk
    go ${at}/permit.html; shot d03-page; press "About this site"; shot d04-lock; hand key Escape
    hand chord Control ,; shot d05-settings; hand key Escape
    hand chord Control h; shot d06-history; hand key Escape
    hand chord Control j; shot d07-downloads; hand key Escape
    hand chord Control t; shot d08-start; hand key Escape
    go nowhere.invalid; shot d09-nowhere
    front miracleos-files; shot d10-files
    say "Films, and real websites"
    front miracleos-browser
    go ${at}/films.html; sleep 6; shot e00-films
    go "tide table monterey"; sleep 8; shot e01-search
    go en.wikipedia.org/wiki/Cinematography; sleep 6; shot e02-wikipedia
    go "https://www.youtube.com/watch?v=aqz-KE-bpKQ"; sleep 16; shot e03-youtube; sleep 5; shot e04-youtube-later
    hand key f; sleep 4; shot e05-whole-screen; hand key Escape; sleep 1; shot e06-back
    go https://vimeo.com/1084537; sleep 12; shot e07-vimeo
    go https://studio.youtube.com; sleep 9; shot e08-studio
    go https://www.blackmagicdesign.com/products/davinciresolve; sleep 9; shot e09-resolve
    desk
    me systemctl --user list-units 'app-miracleos*browser*' --no-legend --plain | awk '{print $1}' | while read -r unit; do
        echo "  ${unit}: $(me systemctl --user show -P MemoryCurrent "${unit}" | awk '{printf "%.0f MB", $1 / 1048576}')"; done
    me free -m | sed 's/^/  /'
    say "What it said"
    root mac journalctl -b --no-pager > "${OUT}/journal.txt"
    me journalctl --user -b -t miracleos-browser --no-pager -o cat | sort | uniq -c | sort -rn | head -n 40 | cut -c1-300
    echo ""; echo "${failures} problem(s)"
    [ "${failures}" -eq 0 ]; exit
fi

# On a MacBook, another size of screen can mean no screen at all for a moment. So can
# a cable that is pulled out.
if [ "${ONLY}" = unplugged ]; then
    say "No screen for a moment"
    plug()   { me systemd-run --user --quiet --collect --unit=screen python3 /harness/screen.py "$1" "$2"; }
    screens() { me gdctl show 2> /dev/null | grep -c 'Monitor '; }
    same "it starts without a screen" "$(falls) $(screens)" "0 0"
    plug 2408 1506; sleep 12; me gdctl show | sed 's/^/  /'
    same "a screen comes" "$(falls) $(screens)" "0 1"
    shot 0-plugged
    now=screen; number=0
    come() {
        number=$((number + 1)); size=(3212 2008); [ $((number % 2)) = 1 ] || size=(2408 1506)
        me systemd-run --user --quiet --collect --unit="screen-${number}" python3 /harness/screen.py "${size[@]}"
    }
    go() { me systemctl --user stop "${now}"; now="screen-${number}"; }
    # Another one in place of the last, the way a MacBook does it.
    swap() {
        come; for _ in $(seq 40); do [ "$(screens)" -lt 2 ] || break; sleep 0.1; done
        sleep "$1"; go; sleep 1.5
    }
    for turn in $(seq 14); do swap "0.$((turn * 7 % 10))"; done
    sleep 5; same "one screen in place of the other" "$(falls) $(screens)" "0 1"
    me miracleos-desktop settings screen; sleep 3
    for turn in $(seq 8); do swap "0.$((turn * 3 % 10))"; done
    sleep 5; same "and with Settings open" "$(falls) $(screens)" "0 1"
    # None at all, the way a cable does it.
    without() { me systemctl --user stop "${now}"; sleep "$1"; come; now="screen-${number}"; sleep 4; }
    without 0.1; without 0.6
    same "no screen for a blink" "$(falls) $(screens)" "0 1"
    without 6; same "no screen for a while" "$(falls) $(screens)" "0 1"
    if running miracleos-desktop.service; then ok "and it is still there"; else bad "it gave up"; fi
    shot 0-again
    me journalctl --user -b --no-pager -o cat -u miracleos-desktop.service | grep -v 'INFO: \(Launch\|Shell\|Saving\)' | tail -n 60 | cut -c1-220 | sed 's/^/  /'
    last_moments
    root mac journalctl -b --no-pager > "${OUT}/journal-unplugged.txt"
    echo ""; echo "${failures} problem(s)"
    [ "${failures}" -eq 0 ]; exit
fi

# The three sizes in Settings, the way somebody picks them: the engine asks whether to
# keep it, and goes back after 20 seconds if nobody says yes. The screen offers the same
# numbers of dots as a real MacBook Neo, also the one that its screen chip can't show.
sizes() {
    local size number=0
    say "Smaller, Normal and Bigger"
    pick() { me bash -c 'export MIRACLE_SIZES=all; { echo "{\"size\": \"$1\"}"; sleep 2; } | gjs -m /usr/share/aquarius-shell/miracle/keeper.js' pick "$1" | grep -E '"wrong"' | cut -c1-300 | sed 's/^/  /'; }
    dots() { me gdctl show | grep -oE '[0-9]{4}x[0-9]{4}' | head -n 1; }
    for size in smaller:3212x2008 normal:2408x1506 bigger:1928x1204 normal:2408x1506 smaller:3212x2008; do
        number=$((number + 1)); pick "${size%:*}"
        same "${number}: ${size%:*}" "$(dots)" "${size#*:}"
        if [ "${number}" -le 3 ]; then shot "size-${size%:*}"; fi
        me python3 /harness/hands.py key Return; sleep 2
    done
    pick normal; sleep 21
    same "it stays when somebody says yes, and goes back when nobody does" "$(dots)" 3212x2008
    pick normal; me python3 /harness/hands.py key Return; sleep 2
    same "without a fall" "$(falls)" 0
}
if [ "${ONLY}" = sizes ]; then
    me gdctl set --logical-monitor --primary --monitor Meta-0 --scale 2; sleep 3
    me bash -c 'mkdir -p ~/.config/miracleos && cat > ~/.config/miracleos/desktop.json <<< "{ \"project\": \"short-film\", \"projects\": { \"short-film\": { \"name\": \"Short film\", \"apps\": [\"org.gnome.Nautilus\"] } } }"'
    sleep 5; sizes
    root mac journalctl -b --no-pager > "${OUT}/journal-sizes.txt"
    grep -iE 'gnome-shell.*(warn|error|fail)|JS ERROR|settings,' "${OUT}/journal-sizes.txt" | cut -c1-220 | sort | uniq -c | sort -rn | head -30
    echo ""; echo "${failures} problem(s)"
    [ "${failures}" -eq 0 ]; exit
fi

me gdctl set --logical-monitor --primary --monitor Meta-0 --scale 2
sleep 20
is "somebody new is asked" 's["first"]["at"] == "language" and s["first"]["keyboard"] != ""'
shot 1-first-start
me journalctl --user -b --no-pager -o cat -u miracleos-desktop.service | tail -n 25 | sed 's/^/  /'
fallen="$(me systemctl --user show -P NRestarts miracleos-desktop.service)"
same "it didn't fall on the way" "${fallen}" 0
me systemctl --user show-environment > "${OUT}/environment.txt"
same "apps know which desktop this is" "$(sed -n 's/^XDG_CURRENT_DESKTOP=//p' "${OUT}/environment.txt")" MiracleOS:GNOME
if running org.gnome.Shell@aquarius.service; then ok "the engine draws nothing itself"; else bad "the engine is in another mode"; fi
same "our desktop hears the notifications" "$(owner org.freedesktop.Notifications)" quickshell
same "our desktop opens and saves files" "$(me busctl --user call org.freedesktop.DBus /org/freedesktop/DBus org.freedesktop.DBus NameHasOwner s org.freedesktop.impl.portal.desktop.miracleos)" "b true"
# Asked from where the desktop itself runs, which has fewer rights than a terminal.
may() { me systemd-run --user --quiet --pipe --wait --collect busctl call org.freedesktop.login1 /org/freedesktop/login1 org.freedesktop.login1.Manager "$1"; }
same "the desktop may restart the computer without a password" "$(may CanReboot)" 's "yes"'
same "and shut it down" "$(may CanPowerOff)" 's "yes"'
me gnome-extensions list --enabled | tee "${OUT}/extensions.txt" | sed 's/^/  /'
if grep -qE 'dash-to-dock|caffeine|gsconnect|appindicator' "${OUT}/extensions.txt"; then bad "GNOME's bar additions are on"; else ok "GNOME's bar additions are off"; fi

# On a MacBook, Smaller and Bigger in Settings give the screen another number of dots.
# Everything on it is measured again, while it is being drawn.
say "Another size of screen"
screen() { me gdctl set --logical-monitor --primary --monitor Meta-0 --mode "$1" --scale 2; sleep "$2"; }
me gdctl show --modes | sed 's/^/  /'
screen 3212x2008@60.000 15
same "it stands while the screen gets smaller letters" "$(falls)" 0
shot 1-smaller
me miracleos-desktop settings screen; sleep 10
screen 2408x1506@60.000 15
same "and with Settings open" "$(falls)" 0
for _ in 1 2 3; do screen 3212x2008@60.000 2; screen 2408x1506@60.000 2; done
sleep 15
same "and when somebody can't make up their mind" "$(falls)" 0
# The same, while things come and go on the screen: that is when Qt walks over every
# item with its new size, and must not meet one that has just been thrown away.
note() { me notify-send -t 1500 -i /usr/share/icons/hicolor/scalable/apps/org.gnome.Settings.svg "Probe $1" "It goes away by itself"; }
scale() { me gdctl set --logical-monitor --primary --monitor Meta-0 --mode "$1" --scale "$2"; }
for turn in 1 2 3 4; do
    for n in 1 2 3 4 5; do note "${n}"; sleep 0.4; done
    scale 2408x1506@60.000 1; sleep 1.5; scale 3212x2008@60.000 2; sleep 4
    me miracleos-desktop toggle quick; scale 2408x1506@60.000 1; sleep 1.5
    me miracleos-desktop toggle search; scale 2408x1506@60.000 2; sleep 2
    me miracleos-desktop toggle search
    echo "  turn ${turn}: $(falls) falls"
done
sleep 10
same "and while things come and go on it" "$(falls)" 0
# The other half: starting on a screen that has just changed.
early=0
for size in 3212x2008 2408x1506 3212x2008 2408x1506; do
    scale "${size}@60.000" 1
    me systemctl --user reset-failed miracleos-desktop.service; me systemctl --user restart miracleos-desktop.service
    sleep 0.7; scale "${size}@60.000" 2; sleep 8
    early=$((early + $(falls)))
done
same "and when it starts right then" "${early}" 0
last_moments
me systemctl --user reset-failed miracleos-desktop.service
running miracleos-desktop.service || { me systemctl --user start miracleos-desktop.service; sleep 15; }
me miracleos-desktop toggle search; sleep 6; shot 1-search
me journalctl --user -b --no-pager -o cat -u miracleos-desktop.service | tail -n 40 | sed 's/^/  /'

# From here on there is a project, and Qt paints in the plain way, which is faster.
type_in bash -c 'mkdir -p ~/.config/miracleos && cat > ~/.config/miracleos/desktop.json' <<'JSON'
{ "project": "short-film", "projects": { "short-film": { "name": "Short film", "apps": ["org.gnome.Nautilus", "org.gnome.Settings"] } } }
JSON
me systemctl --user set-environment QT_QUICK_BACKEND=software
me systemctl --user restart miracleos-desktop.service; sleep 15
is "the project is there" 's["project"] == "Short film" and s["first"] == {}'
shot 2-desktop
sizes

say "The keys"
press() { me python3 /harness/hands.py chord "$@"; sleep 2; }
press Super space;    is "Command-Space opens the search" 's["panel"] == "search"'; shot 3-search
press Super space;    is "and closes it" 's["panel"] == ""'
press Print;          is "Print opens the bar for pictures" 's["panel"] == "shot"'
press Print;          is "and closes it" 's["panel"] == ""'
press Shift Print;    is "Shift-Print too" 's["panel"] == "shot"'
press Shift Print
setting miracleos set org.gnome.desktop.input-sources sources "[('xkb', 'de')]"; sleep 2
me gjs -m /harness/layout.js > "${OUT}/layout.txt" 2>&1 &
press Super space; press Super space; wait $!
same "a German keyboard is a German keyboard" "$(tail -n 1 "${OUT}/layout.txt" | cut -d, -f1)" "German"
setting miracleos reset org.gnome.desktop.input-sources sources

say "An app"
me systemd-run --user --quiet --unit=files nautilus --new-window; sleep 12
is "it stands in the bar" 'any(app["id"] == "org.gnome.nautilus" and app["windows"] == 1 for app in s["apps"])'
me gjs -m /harness/want.js open > "${OUT}/want.txt" 2>&1 & sleep 12
is "an app that wants a file asks our desktop" 's["files"].get("title") == "Add clips to scene 4"'
shot 4-a-file
me python3 /harness/hands.py key Escape; sleep 2
is "and it can be put away" 's["files"] == {}'
me pkill -f want.js
# As long as GNOME's Files runs, everything that asks for "the files app" gets that one.
me systemctl --user stop files.service; sleep 2

say "Files"
ask() { me systemd-run --user --quiet --pipe --wait --collect "$@"; }        # as another app would
show_in_folder() { ask busctl --user call org.freedesktop.FileManager1 /org/freedesktop/FileManager1 org.freedesktop.FileManager1 ShowItems ass 1 "file://${home}/Videos/Reel/Tower.mov" ""; sleep 8; }
opens_in() { ask gio mime "$1" | sed -n '1s/.*: //p'; }
files() {            # files "what" 'python about f'
    local now; now="$(me qs --no-color -p /usr/share/aquarius-shell/files.qml ipc call files status 2>&1 | tail -n 1)"
    if python3 -c 'import json, sys; f = json.loads(sys.argv[1]); sys.exit(not eval(sys.argv[2]))' "${now}" "$2" 2> /dev/null
    then ok "$1"; else bad "$1. Files says: ${now:0:600}"; fi
}
lives() { root mac cat "/proc/$(me pgrep -f "$1" | head -n 1)/cgroup" | sed 's|.*/||'; }
me bash -c 'mkdir -p ~/Videos/Reel && touch ~/Videos/Reel/Hands.mov ~/Videos/Reel/Tower.mov'
same "folders open in our own" "$(opens_in inode/directory)" miracleos-files.desktop
ask xdg-open "${home}/Videos"; sleep 8
files "another app opens one" 'f["windows"] == 1 and f["names"] == ["Reel"]'
show_in_folder
files "another app shows a file in its folder" 'f["windows"] == 2 and f["chosen"] == ["Tower.mov"]'
is "both stand in the bar" 'any(app["id"] == "miracleos-files" and app["windows"] == 2 for app in s["apps"])'
shot 4-files
us='(qs|quickshell) .*files[.]qml'
case "$(lives "${us}")" in
    app-miracleos*files*.scope) ok "it doesn't end together with the app that asked for it";;
    *) bad "it ends together with whoever asked for it: $(lives "${us}")";;
esac
me pkill -f files.qml; sleep 2
# The second one in the bar. It stays open, because further down the desktop falls. What
# an app from there belongs to also decides what goes with it when there is no memory left.
me python3 /harness/hands.py click 253 24; sleep 8
case "$(lives gnome-control-center)" in
    app-*.scope) ok "an app from the bar doesn't belong to the desktop";;
    *) bad "an app from the bar belongs to: $(lives gnome-control-center)";;
esac

say "The browser"
same "links open in our own" "$(opens_in x-scheme-handler/https)" miracleos-browser.desktop
# A sign-in that nobody can read is something to complain about. So this also shows whether the journal
# hears of it.
me bash -c 'mkdir -p ~/.local/state/aquarius-sync && echo "not a sign-in" > ~/.local/state/aquarius-sync/session.json'
me systemd-run --user --quiet --collect --unit=site bash -c 'cd "$(mktemp -d)" && echo "<title>Call sheet</title><h1>Call sheet</h1>" > index.html && exec python3 -m http.server 8123 --bind 127.0.0.1'
sleep 2; ask xdg-open http://127.0.0.1:8123/; sleep 25; shot 4-browser
is "a link from another app opens there" 'any(app["id"] == "miracleos-browser" and app["windows"] == 1 and app["front"] for app in s["apps"])'
if [ "$(me bash -c 'cat ~/.local/share/miracleos/browser/miracle.sqlite* | grep -ac "Call sheet"')" -gt 0 ]; then ok "and our part of it knows the page"; else bad "our part of it doesn't know the page"; fi
case "$(lives /usr/lib/miracleos-browser/firefox)" in
    app-miracleos*browser*.scope) ok "it doesn't end together with the app that asked for it";;
    *) bad "it ends together with whoever asked for it: $(lives /usr/lib/miracleos-browser/firefox)";;
esac
same "all that it complained about is a sign-in that can't be read" "$(me journalctl --user -b -t miracleos-browser --no-pager -o cat | grep "MiracleOS: " | sort -u)" "MiracleOS: the sign-in can't be read: SyntaxError"
me pkill -f /usr/lib/miracleos-browser/firefox; me systemctl --user stop site; me bash -c 'rm ~/.local/state/aquarius-sync/session.json'; sleep 3

say "Settings stay apart"
same "it knows what was set in GNOME" "$(setting miracleos get org.gnome.desktop.interface cursor-size)" 33
setting miracleos set org.gnome.desktop.interface text-scaling-factor 1.25
same "it remembers its own" "$(setting miracleos get org.gnome.desktop.interface text-scaling-factor)" 1.25
same "GNOME doesn't hear of it" "$(setting user get org.gnome.desktop.interface text-scaling-factor)" 1.0
same "nor of what our session switches off" "$(setting user get org.gnome.shell disabled-extensions)" "${extensions}"
setting miracleos reset org.gnome.desktop.interface text-scaling-factor

say "Locking"
me gdbus call --session --dest org.gnome.ScreenSaver --object-path /org/gnome/ScreenSaver --method org.gnome.ScreenSaver.Lock > /dev/null
sleep 8
same "it locks" "$(me gdbus call --session --dest org.gnome.ScreenSaver --object-path /org/gnome/ScreenSaver --method org.gnome.ScreenSaver.GetActive)" "(true,)"
# The key also wakes the screen, which goes dark when it locks.
press Super space; is "no search over the lock" 's["panel"] == ""'
shot 5-locked
session="$(root mac loginctl list-sessions --no-legend | awk '$3 == "tester" && !/manager/ {print $1; exit}')"
root mac loginctl unlock-session "${session}"; sleep 8
same "it unlocks" "$(me gdbus call --session --dest org.gnome.ScreenSaver --object-path /org/gnome/ScreenSaver --method org.gnome.ScreenSaver.GetActive)" "(false,)"
shot 6-unlocked
press Super space; is "the keys work again" 's["panel"] == "search"'
press Super space

say "When it falls"
fall() { me pkill -KILL -x quickshell; }
fall; sleep 12
is "it comes back by itself" 's["project"] == "Short film"'
if me pgrep -x zenity > /dev/null; then bad "it asks what to do, though it is back"; else ok "and doesn't ask anything"; fi
if me pgrep -f gnome-control-center > /dev/null; then ok "the apps stay open"; else bad "the open app went with it"; fi
for _ in $(seq 25); do fall; running miracleos-rescue.service && break; me systemctl --user --quiet is-failed miracleos-desktop.service && break; sleep 1; done
sleep 10; shot 7-rescue
if me pgrep -x zenity > /dev/null; then ok "after many falls it asks what to do"; else bad "after many falls nothing asks what to do"; fi
me python3 /harness/hands.py key Return; sleep 15
is "Try again brings it back" 's["project"] == "Short film"'

# What is seen for a moment at logging in and out, held still.
say "Behind the desktop"
me pkill -f gnome-control-center; me systemctl --user stop miracleos-desktop.service; sleep 4
shot 7-behind
lit="$(me grim -t ppm - | python3 -c 'import sys; print(sum(1 for dot in sys.stdin.buffer.read().split(b"\n", 3)[3] if dot))')"
same "it is black, and not GNOME's picture" "${lit}" 0

say "Logging out"
me gnome-session-quit --logout --no-prompt
if wait_for 60 bash -c '! podman exec mac systemctl is-active --quiet pretend-login@miracleos'; then ok "it logs out"; else bad "it doesn't log out"; root mac systemctl stop pretend-login@miracleos; fi
sleep 5
same "our settings are not left behind" "$(me systemctl --user show-environment | grep DCONF_PROFILE)" ""
if running miracleos-desktop.service; then bad "the desktop is still there"; else ok "the desktop is gone"; fi

say "Logging in to GNOME, as before"
root mac systemctl start pretend-login@gnome
if wait_for 120 running org.gnome.Shell@user.service; then ok "GNOME is running"; else bad "GNOME didn't start"; fi
sleep 25; shot 8-gnome
if setting user get org.gnome.desktop.background picture-uri | grep -q file:; then ok "GNOME keeps its picture"; else bad "GNOME lost its picture"; fi
if me pgrep -x quickshell > /dev/null; then bad "our desktop runs in GNOME"; else ok "our desktop stays out of it"; fi
# On a slow machine it is still busy starting, and doesn't answer the first time.
for _ in $(seq 6); do me gnome-extensions list --enabled > "${OUT}/extensions-gnome.txt" && break; sleep 10; done
if grep -q dash-to-dock "${OUT}/extensions-gnome.txt"; then ok "GNOME has its dock"; else bad "GNOME lost its dock"; fi
me gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications --method org.freedesktop.Notifications.GetServerInformation | sed 's/^/  /'
case "$(owner org.freedesktop.Notifications)" in gjs*|gnome-shell*) ok "GNOME hears its notifications";; *) bad "nobody hears GNOME's notifications: $(owner org.freedesktop.Notifications)";; esac
same "GNOME opens folders in its own Files" "$(opens_in inode/directory)" org.gnome.Nautilus.desktop
case "$(opens_in x-scheme-handler/https)" in miracleos*) bad "GNOME opens links in our browser";; *) ok "and links in $(opens_in x-scheme-handler/https)";; esac
show_in_folder
same "and shows files there" "$(owner org.freedesktop.FileManager1)" nautilus
if me pgrep -f files.qml > /dev/null; then bad "our Files runs in GNOME"; else ok "ours stays out of it"; fi

root mac journalctl -b --no-pager > "${OUT}/journal.txt"
say "What was complained about"
grep -E 'miracleos|quickshell|aquarius-engine|JS ERROR' "${OUT}/journal.txt" | grep -iE 'error|warn|fail|critical' | sed 's/^.*mac [^:]*: //' | sort | uniq -c | sort -rn | head -40
echo ""; echo "${failures} problem(s)"
[ "${failures}" -eq 0 ]
