#!/usr/bin/env bash
# late.sh IMAGE PROGRAM OUTPUT_FOLDER: a browser that was open before anybody listened
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
image="$1" program="$2" out="$3"
mkdir -p "${out}" /tmp/tools && cp "${program}" /tmp/tools/agent
cp "${here}"/*.py "${here}"/*.html "${here}"/../agent/* /tmp/tools/ && chmod -R a+rX /tmp/tools
start "${image}" /tmp/tools || exit 1
log_in || exit 1
hold
start_page
me python3 -I /tools/apps.py | me tee /tmp/apps.json > "${out}/apps.json"
try() {
    local name="$1"; shift
    say "${name}"
    me mkdir -p "/tmp/keep/${name}"
    me timeout 90 /tools/agent miracle try --apps /tmp/apps.json --ask /tools/ask.js --keep "/tmp/keep/${name}" "$@" | tee "${out}/${name}.log" | grep -v '"event"'
    podman cp "mac:/tmp/keep/${name}" "${out}/${name}" > /dev/null 2>&1
}
status() { me gdbus call --session -d org.a11y.Bus -o /org/a11y/bus -m org.freedesktop.DBus.Properties.GetAll org.a11y.Status; }
say "the browser first, as somebody who reads the steps in it"
status
me systemd-run --user --quiet --collect --scope --slice=app.slice gio open "http://127.0.0.1:8000/page.html" &
sleep 15
me rpm -q firefox
say "another window in front of it, as Terminal is during the setup"
me gtk-launch org.gnome.Calculator; sleep 5
me python3 -I /tools/poke.py key Control 1 > /dev/null 2>&1 || true
say "now somebody listens"
me gsettings set org.gnome.desktop.interface toolkit-accessibility true
sleep 2
status
try first-request 'open "Calculator"' 'wait 2000' 'see' 'now'
status
try new-page 'open "http://127.0.0.1:8000/page.html?second"' 'see' 'now'
try calculator-again 'open "Calculator"' 'see'
try same-window 'open "web"' 'see' 'now'
exit 0
