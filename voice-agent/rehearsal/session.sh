# shellcheck shell=bash
# =============================================================================
# session.sh: the real MiracleOS image, started in a container and logged in
# =============================================================================
# Source it, then call `start IMAGE FOLDER...`. Each FOLDER is there inside as
# /its-last-part. Afterwards `me CMD` runs something as the person in the
# session, `root CMD` as the system. harness/mac-engine/installed.sh does the
# same for the desktop itself and says why each line is there.
#
# The screen is as large as the Neo's in points, with one dot for each. Without
# a graphics chip the computer paints every dot by itself, and with the Neo's
# four for each point a panel over a window takes seconds. For the real ones set
# screen=2408x1506 scale=2 first.
#
# With desktop=FOLDER, a copy of this repository, that desktop takes the place of
# the one in the image, in the way in which the image gets it.
# =============================================================================
failures=0
say() { echo ""; echo "== $*"; }
ok()  { echo "  OK    $*"; }
bad() { echo "  FAIL  $*"; failures=$((failures + 1)); }
root() { podman exec -i mac "$@"; }
# What every app needs on a computer without a graphics chip, whoever starts it. Qt takes a window for hidden when the
# engine needs longer than a tenth of a second for its picture, and paints all of it again as soon as it is seen. There each
# picture takes that long. So an app without the last one never stops painting, and the engine has no quiet moment any more.
slow=(LIBGL_ALWAYS_SOFTWARE=1 GSK_RENDERER=cairo QT_WAYLAND_FRAME_CALLBACK_TIMEOUT=0)
me() {
    podman exec -i --user tester -w "${home}" "${slow[@]/#/--env=}" -e HOME="${home}" -e LANG=en_US.UTF-8 -e WAYLAND_DISPLAY=wayland-0 \
        -e XDG_RUNTIME_DIR="/run/user/${id}" -e DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/${id}/bus" \
        -e DCONF_PROFILE=miracleos -e XDG_SESSION_TYPE=wayland -e XDG_CURRENT_DESKTOP="${names:-}" mac "$@"
}
wait_for() { local n="$1"; shift; for _ in $(seq "${n}"); do "$@" > /dev/null 2>&1 && return 0; sleep 1; done; return 1; }

# A new Firefox greets with pages of its own, and the first words that are typed
# get lost in them. A person clicks that away once. Our own browser has no such
# pages, and with this file it would leave its own rules aside.
no_greeting() {
    root python3 -I - <<'PY'
import json, pathlib
file = pathlib.Path("/etc/firefox/policies/policies.json")
have = json.loads(file.read_text()) if file.exists() else {}
have.setdefault("policies", {}).update(
    OverrideFirstRunPage="", OverridePostUpdatePage="", SkipTermsOfUse=True, DisableTelemetry=True,
    DontCheckDefaultBrowser=True, NoDefaultBookmarks=True, UserMessaging={"SkipOnboarding": True},
    Preferences={"browser.aboutwelcome.enabled": {"Value": False, "Status": "locked"}},
)
file.parent.mkdir(parents=True, exist_ok=True)
file.write_text(json.dumps(have))
PY
}

start() {
    local image="$1" folder; shift
    local folders=(); for folder in "$@"; do folders+=(-v "$(realpath "${folder}"):/$(basename "${folder}")"); done
    if [ -n "${desktop:-}" ]; then folders+=(-v "$(realpath "${desktop}"):/desktop:ro"); fi
    # Its tag moves on with every new version.
    echo "The image is $(podman image inspect --format '{{.Digest}}, made {{.Created}}' "${image}")."
    podman rm -f mac > /dev/null 2>&1
    # A desktop with some apps has more threads than podman allows by itself.
    podman run -d --name mac --privileged --pids-limit=-1 --systemd=always "${folders[@]}" "${image}" /sbin/init > /dev/null || return 1
    trap 'podman rm -f mac > /dev/null 2>&1' EXIT
    for _ in $(seq 60); do
        case "$(root systemctl is-system-running 2> /dev/null)" in running|degraded) break;; esac; sleep 2
    done
    if [ -n "${desktop:-}" ]; then
        # The installer wants to find this file as GNOME brings it, and the desktop in the image has changed it.
        root sed -i 's|^Exec=.*|Exec=/usr/bin/gjs -m /usr/share/gnome-shell/org.gnome.Shell.Notifications|' \
            /usr/share/dbus-1/services/org.gnome.Shell.Notifications.service
        root bash /desktop/session/miracleos/install.sh /desktop || return 1
    fi
    printf '%s\n' "${slow[@]}" | root sh -c 'mkdir -p /etc/environment.d && cat > /etc/environment.d/90-pretend.conf'
    # shellcheck disable=SC2154  # whoever sources this may set it
    root env screen="${screen:-1204x753}" bash -s <<'IN'
id tester > /dev/null 2>&1 || useradd --create-home tester
mkdir -p /etc/systemd/user/org.gnome.Shell@.service.d
cat > /etc/systemd/user/org.gnome.Shell@.service.d/pretend.conf <<'UNIT'
[Service]
ExecStart=
ExecStart=/usr/bin/gnome-shell --mode=%i --headless --virtual-monitor SCREEN
TimeoutStartSec=120
UNIT
sed -i "s/SCREEN/${screen}/" /etc/systemd/user/org.gnome.Shell@.service.d/pretend.conf
cat > /etc/systemd/system/pretend-login@.service <<'UNIT'
[Service]
User=tester
PAMName=login
WorkingDirectory=~
Environment=XDG_SESSION_TYPE=wayland XDG_SESSION_CLASS=user XDG_SESSION_DESKTOP=%i DESKTOP_SESSION=%i
ExecStart=/usr/bin/bash /etc/pretend-login %i
UNIT
cat > /etc/pretend-login <<'SH'
file=/usr/share/wayland-sessions/$1.desktop
names="$(sed -n 's/^DesktopNames=//p' "${file}")"
XDG_CURRENT_DESKTOP="$(echo "${names%;}" | tr ';' ':')"
export XDG_CURRENT_DESKTOP
exec bash -lc "exec $(sed -n 's/^Exec=//p' "${file}" | head -1)"
SH
printf 'polkit.addRule(function(action, subject) { if (subject.user == "tester") return polkit.Result.YES; });\n' > /etc/polkit-1/rules.d/00-pretend.rules
systemctl daemon-reload
systemctl start --no-block gdm
systemctl start "user@$(id -u tester).service"
IN
    # The container's own way to look up names is not the one that the system asks.
    root sh -c 'mkdir -p /etc/systemd/resolved.conf.d
        sed -n "s/^nameserver /DNS=/p" /etc/resolv.conf | grep -v "=127\." | head -1 | sed "1i [Resolve]" > /etc/systemd/resolved.conf.d/pretend.conf
        systemctl restart systemd-resolved'
    id="$(root id -u tester)"
    home="$(root getent passwd tester | cut -d: -f6)"
    # Nobody touches anything for minutes here, and it would lock.
    me gsettings set org.gnome.desktop.session idle-delay 0
    # The web is our own browser, or Firefox in a test version from before it.
    # shellcheck disable=SC2034  # for whoever sources this
    if root test -x /usr/bin/miracleos-browser; then
        browser=miracleos-browser web=miracleos-browser
    else
        browser=firefox web=org.mozilla.firefox; no_greeting
    fi
    # The questions of the first start were answered.
    me mkdir -p "${home}/.config/miracleos"
    me tee "${home}/.config/miracleos/desktop.json" > /dev/null \
        <<< '{"project":"short-film","projects":{"short-film":{"name":"Short film","apps":["org.gnome.Nautilus"]}}}'
}

log_in() {
    root systemctl start pretend-login@miracleos
    if ! wait_for 120 me systemctl --user --quiet is-active miracleos-desktop.service; then
        bad "the desktop never started"; root journalctl -b --no-pager | tail -120; return 1
    fi
    sleep 20
    me gdctl set --logical-monitor --primary --monitor Meta-0 --scale "${scale:-1}"
    sleep 5
    names="$(me systemctl --user show-environment | sed -n 's/^XDG_CURRENT_DESKTOP=//p')"
    ok "logged in to MiracleOS (${names})"
}

# A keyboard and a mouse that stay plugged in, see poke.py. It needs /tools.
hold() { (me python3 -I /tools/poke.py hold > /dev/null 2>&1 &); sleep 2; }

# answer KEY...: a pretend person who answers each question with one key. If there
# is a function `asked`, it is called while the question can be seen.
answer() {
    (for key in "$@"; do
        wait_for 90 me pgrep -f 'gjs.*/ask[.]js'
        sleep 1.5; ! declare -F asked || asked
        me python3 -I /tools/poke.py key "${key}"
        for _ in $(seq 20); do me pgrep -f 'gjs.*/ask[.]js' || break; sleep 0.5; done
    done > /dev/null 2>&1 &)
}

# whole_screen FILE: what a person would look at first when something goes wrong. The
# windows are in FILE.txt, the one in front first, and FILE.png is the whole screen.
whole_screen() {
    local door=io.github.stoneharborent.Miracle.Pictures there; there="/tmp/$(basename "$1").png"
    me gdbus call --session -d org.gnome.Shell -o /io/github/stoneharborent/Miracle/Pictures -m "${door}.Windows" > "$1.txt" 2>&1
    me gdbus call --session -d org.gnome.Shell -o /io/github/stoneharborent/Miracle/Pictures -m "${door}.Take" "${there}" 0 "[0, 0, 1204, 753]" >> "$1.txt" 2>&1
    podman cp "mac:${there}" "$1.png" > /dev/null 2>&1
}

# A page to look at, for a computer without internet.
start_page() { (me python3 -m http.server --bind 127.0.0.1 --directory /tools 8000 > /dev/null 2>&1 &); }
