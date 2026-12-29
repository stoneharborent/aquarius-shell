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
podman run -d --name mac --privileged --systemd=always --pids-limit=-1 \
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

if [ "${ONLY}" = browser ]; then
    # podman's own resolv.conf lies over the one of systemd-resolved, which nobody tells who knows the names.
    server="$(root mac sed -n 's/^nameserver //p' /etc/resolv.conf | grep -v '^127\.' | head -n 1)"
    echo "  the name server: ${server:-none, so 1.1.1.1}"
    root -i mac bash -s "${server:-1.1.1.1}" <<'IN'
mkdir -p /etc/systemd/resolved.conf.d
printf '[Resolve]\nDNS=%s\nDomains=~.\n' "$1" > /etc/systemd/resolved.conf.d/pretend.conf
systemctl restart systemd-resolved; sleep 2
for host in duckduckgo.com www.youtube.com; do getent hosts "${host}" || echo "  nobody knows ${host}"; done
IN
    root -d mac bash -c 'resolvectl monitor --json=short 2> /tmp/names.err | while read -r line; do echo "$(date +%s.%N) ${line}"; done > /tmp/names.txt'
    # A pretend box with a certificate that this computer trusts.
    box="$(mktemp -d)"
    printf '[req]\ndistinguished_name=who\nx509_extensions=what\n[who]\n[what]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\n' > "${box}/ca.cnf"
    openssl req -x509 -newkey rsa:2048 -nodes -days 3 -config "${box}/ca.cnf" -subj "/CN=A pretend box" -keyout "${box}/ca.key" -out "${box}/ca.pem" 2> /dev/null
    openssl req -newkey rsa:2048 -nodes -subj "/CN=neo.tail1234.ts.net" -keyout "${box}/box.key" -out "${box}/box.csr" 2> /dev/null
    echo "subjectAltName=DNS:neo.tail1234.ts.net" > "${box}/names"
    openssl x509 -req -in "${box}/box.csr" -CA "${box}/ca.pem" -CAkey "${box}/ca.key" -CAcreateserial -days 3 -extfile "${box}/names" -out "${box}/box.pem" 2> /dev/null
    podman cp "${box}" mac:/var/pretend-box; podman cp "${box}/ca.pem" mac:/etc/pki/ca-trust/source/anchors/pretend-box.pem
    root mac sh -c 'update-ca-trust; echo "127.0.0.1 neo.tail1234.ts.net" >> /etc/hosts'
    root -d mac sh -c 'python3 /harness/more/box.py /var/pretend-box > /tmp/box.log 2>&1'; sleep 1
    root mac curl -s -m 10 -w ' (the pretend box says %{http_code})\n' https://neo.tail1234.ts.net:8443/alive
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
    go() { hand chord Control l + type "$1" + key Return; sleep "${2:-3}"; }
    units() { me systemctl --user list-units 'app-miracleos*browser*' --no-legend --plain | awk '{print $1}'; }
    weigh() { units | while read -r unit; do
        echo "  $1: $(me systemctl --user show -P MemoryCurrent "${unit}" | awk '{printf "%.0f MB", $1 / 1048576}'), $(me systemctl --user show -P TasksCurrent "${unit}") of $(me systemctl --user show -P TasksMax "${unit}") processes and threads"; done; }
    me busctl --user set-property org.a11y.Bus /org/a11y/bus org.a11y.Status IsEnabled b true
    setting miracleos set org.gnome.desktop.interface toolkit-accessibility true
    root -d mac runuser -u tester -- python3 /harness/more/site.py; sleep 2
    # As on a MacBook Neo.
    me gdctl set --logical-monitor --primary --monitor Meta-0 --scale 2; sleep 8
    me python3 /harness/more/hands.py stay & sleep 3
    root mac sh -c 'date +%s.%N > /tmp/began'
    ask xdg-open ${at}/index.html; sleep 24; shot a00-first
    link() { me timeout 90 python3 /harness/more/link.py "$@" 2>&1; sleep 1; }
    # With the pretend mouse, because a page only lets a person add something.
    tap() {
        local at; at="$(me timeout 90 python3 /harness/more/link.py at "$1")" || { bad "not in the page: $1"; return; }
        echo "  the mouse goes to ${at}"; # shellcheck disable=SC2086
        hand click ${at}
    }
    write() { me env AQ_HOLD=0.05 timeout 120 python3 /harness/more/hands.py "$@"; }
    go() { write chord Control l + type "$1" + key Return; sleep "${2:-3}"; }
    doing() {
        echo "  who is busy ($1):"
        root mac top -H -b -d 3 -n 2 -w 160 | awk '/^top/ {n++} n == 2' | sed -n '3,24p' | cut -c1-130 | sed 's/^/    /'
    }
    # What the first thread of every process of the browser is doing, with the names of its functions.
    stacks() {
        root -i mac bash -s <<'IN' > "${OUT}/$1.txt" 2>&1
for pid in $(pgrep -f '^/usr/lib(64)?/(miracleos-browser|firefox)/firefox'); do
    echo "=== ${pid}  $(cut -d' ' -f3 "/proc/${pid}/stat")  $(cat "/proc/${pid}/comm")  $(tr '\0' ' ' < "/proc/${pid}/cmdline" | rev | cut -c1-60 | rev)"
    timeout 40 eu-stack -1 -p "${pid}" -n 70 2>&1 | cut -c1-170 | head -n 72
done
IN
        wc -l "${OUT}/$1.txt"
    }
    # The threads of the browser's first process that draw, by their names.
    drawing() {
        root -i mac bash -s -- "$2" <<'IN' > "${OUT}/$1.txt" 2>&1
pid="$(pgrep -o -f "$1")"; echo "the first process: ${pid}"
timeout 90 eu-stack -p "${pid}" -n 40 2>&1 | cut -c1-170 > /tmp/all-stacks
for task in /proc/"${pid}"/task/*; do echo "${task##*/} $(cat "${task}/comm")"; done > /tmp/names
awk 'NR == FNR {id = $1; $1 = ""; name[id] = $0; next} /^TID/ {split($2, a, ":"); print "TID " a[1] name[a[1]]; next} {print}' /tmp/names /tmp/all-stacks
IN
        wc -l "${OUT}/$1.txt"
    }
    OURS='^/usr/lib(64)?/miracleos-browser/firefox' ITSELF='^/usr/lib(64)?/firefox/firefox'
    say "Files alone, and who is busy then"
    root mac dnf install -y -q strace 2>&1 | tail -n 3
    busy() {
        echo "  who is busy ($1):"
        root mac top -H -b -d 3 -n 2 -w 160 | awk '/^top/ {n++} n == 2' | sed -n '7,13p' | cut -c1-130 | sed 's/^/    /'
    }
    me mkdir -p "${home}/Pictures/Mood board"
    root mac sh -c 'ls -la /run/mount; wc -l /proc/self/mountinfo; rpm -q glib2 libmount gjs gvfs'
    busy "without Files"
    ask miracleos-files "${home}/Pictures/Mood board"; sleep 6
    busy "Files is open"; shot k1-files
    root -i mac bash -s <<'IN' > "${OUT}/k-helper.txt" 2>&1
pid="$(pgrep -f 'files/worker.js' | head -n 1)"; echo "the helper: ${pid}"
for task in /proc/"${pid}"/task/*; do echo "${task##*/} $(cat "${task}/comm") $(awk '{print $14 "+" $15}' "${task}/stat") $(cat "${task}/wchan" 2> /dev/null)"; done
busiest="$(for task in /proc/"${pid}"/task/*; do echo "$(awk '{print $14 + $15}' "${task}/stat") ${task##*/}"; done | sort -rn | head -n 1 | cut -d' ' -f2)"
echo "--- what it has open"; ls -l "/proc/${pid}/fd" | cut -d' ' -f9-
for one in /proc/"${pid}"/fd/*; do case "$(readlink "${one}")" in *eventpoll*|*inotify*|*fanotify*) echo "--- ${one}"; cat "/proc/${pid}/fdinfo/${one##*/}";; esac; done
echo "--- what thread ${busiest} asks the kernel for"; timeout 2 strace -y -tt -p "${busiest}" 2>&1 | head -n 90 | cut -c1-400
echo "--- how often"; timeout 3 strace -c -p "${busiest}" 2>&1 | head -n 20
echo "--- where it is, three times"
for turn in 1 2 3; do timeout 40 eu-stack -p "${pid}" -n 30 2>&1 | awk -v tid="${busiest}" '/^TID/ {on = index($0, "TID " tid ":") == 1} on' | cut -c1-170; done
IN
    sed -n '1,400p' "${OUT}/k-helper.txt" | cut -c1-240 | head -n 150 | sed 's/^/    /'
    say "Which part of it"
    root -i mac sh -c 'cat > /tmp/one.js' <<'JS'
import Gio from "gi://Gio";
import GLib from "gi://GLib";
const [what, path] = ARGV, keep = [], text = file => new TextDecoder().decode(GLib.file_get_contents(file)[1]);
const watch = uri => keep.push(Gio.File.new_for_commandline_arg(uri).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null));
({
    nothing() { Gio.File.new_for_path(path).query_exists(null); },
    drives() { keep.push(Gio.VolumeMonitor.get()); },
    listed() { const all = Gio.VolumeMonitor.get(); keep.push(all, all.get_mounts(), all.get_volumes()); },
    mounts() { keep.push(Gio.UnixMountMonitor ? Gio.UnixMountMonitor.get() : 0); },
    folder() { watch(path); },
    bin() { watch("trash:///"); },
    child() { keep.push(Gio.Subprocess.new(["sleep", "20"], Gio.SubprocessFlags.NONE)); },
    apps() { keep.push(Gio.AppInfoMonitor.get(), Gio.AppInfo.get_all().length); },
})[what]();
const loop = new GLib.MainLoop(null, false);
GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 4, () => {
    const dir = Gio.File.new_for_path("/proc/self/task").enumerate_children("standard::name", 0, null), out = [];
    for (let one; (one = dir.next_file(null));) {
        const stat = text(`/proc/self/task/${one.get_name()}/stat`), rest = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
        const ticks = Number(rest[11]) + Number(rest[12]);
        if (ticks > 20)
            out.push(`${text(`/proc/self/task/${one.get_name()}/comm`).trim()} ${ticks * 10} ms`);
    }
    print(`    ${what}: ${out.join(", ") || "nobody was busy"}`);
    loop.quit();
    return false;
});
loop.run();
JS
    for part in nothing drives listed mounts folder bin child apps; do ask gjs -m /tmp/one.js "${part}" "${home}/Pictures/Mood board" 2>&1 | tail -n 3; done
    busy "after the parts"
    say "A picture out of a real page"
    hand chord Control w; sleep 2
    ask xdg-open "https://commons.wikimedia.org/wiki/Main_Page"; sleep 14; shot h04-wikimedia
    hand chord Super Left; sleep 2
    ask miracleos-files "${home}/Pictures/Mood board"; sleep 5; hand chord Super Right; sleep 3; shot h05-halves
    from="$(me env AQ_SCALE=1 AQ_TOP=37 AQ_LEFT=-10 timeout 90 python3 /harness/more/link.py at picture)"; echo "  the picture is at ${from}"
    # shellcheck disable=SC2086
    [ -n "${from}" ] && me env AQ_HOLD=1 AQ_BEFORE_DROP=1.5 timeout 40 python3 /harness/more/hands.py drag ${from} 900 520; sleep 5; shot h06-in-files
    root mac sh -c "ls -la '${home}/Pictures/Mood board' /run/user/*/pulled-pictures/*; file '${home}/Pictures/Mood board/'*"
    if [ -n "$(root mac ls "${home}/Pictures/Mood board")" ]; then ok "the picture is in the folder"; else bad "the folder is empty"; fi
    busy "at the end"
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
