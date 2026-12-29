# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle-browser.sh: our own browser, beside the desktop
# =============================================================================
# Read in by miracle.sh, which has the helpers. The checks in tests/ run with any
# Firefox, and here it is the one that a Mac gets. They only have a pretend desktop, so
# after them somebody uses the browser on the real one, in two projects.
# =============================================================================
say "The Firefox of the Mac version"
firefox=/usr/lib64/firefox
if [ -x "${firefox}/firefox" ]; then ok "$("${firefox}/firefox" --version 2> /dev/null)"; else bad "this image has none"; fi
if node "${SHELL_DIR}/tests/browser-firefox-tests.mjs" "${firefox}/firefox"; then ok "pages, favorites, history and settings go to and fro"; else bad "something got lost on the way"; fi
if node "${SHELL_DIR}/tests/browser-app-tests.mjs" "${firefox}"; then ok "it is our browser, and keeps its promises"; else bad "it breaks a promise"; fi
if node "${SHELL_DIR}/tests/browser-projects-tests.mjs" "${firefox}"; then ok "it goes along with the projects"; else bad "it doesn't go along with the projects"; fi
if node "${SHELL_DIR}/tests/browser-shown-tests.mjs" "${firefox}"; then ok "a window has everything to show"; else bad "a window shows something wrong"; fi
if node "${SHELL_DIR}/tests/browser-window-tests.mjs" "${firefox}"; then ok "its window does what somebody presses and clicks"; else bad "something in its window doesn't work"; fi

# In a real session the environment says that this is MiracleOS, and without that the browser
# knows of no projects. check.sh says GNOME.
export XDG_CURRENT_DESKTOP=MiracleOS:GNOME
# In the image it is installed. Here it is made from the same files.
export MIRACLE_BROWSER=/tmp/our-browser
"${SHELL_DIR}/apps/browser/app/make.sh" "${firefox}" "${MIRACLE_BROWSER}" "${SHELL_DIR}/apps/browser"
mkdir -p /tmp/site
for page in Script Casting Words; do printf '<!doctype html><title>%s</title><h1>%s</h1>' "${page}" "${page}" > "/tmp/site/${page}.html"; done
python3 -m http.server 8123 --bind 127.0.0.1 --directory /tmp/site > "${OUT}/site.log" 2>&1 & site=$!
# The first project is from the time before our browser.
cat > "${HOME}/.config/miracleos/desktop.json" <<'JSON'
{
  "project": "short-film",
  "projects": {
    "short-film": { "name": "Short film", "apps": ["aquarius-editor", "aquarius-writer", "org.mozilla.firefox", "miracleos-files"] },
    "novel": { "name": "Novel", "apps": ["aquarius-writer", "miracleos-browser"] }
  }
}
JSON

# What it has written down: { group: [pages] }. That is what the phone gets, too. The browser
# lets nobody else read that file, but a copy will do.
pages() {
    rm -rf /tmp/kept; mkdir /tmp/kept
    cp "${XDG_DATA_HOME:-${HOME}/.local/share}"/miracleos/browser/miracle.sqlite* /tmp/kept/
    python3 - <<'PY'
import json, sqlite3
rows = sqlite3.connect("/tmp/kept/miracle.sqlite").execute("SELECT record FROM records WHERE type IN ('Tab', 'TabGroup')")
records = [record for record in (json.loads(row[0]) for row in rows) if not record.get("deletedAt")]
names = {record["id"]: record["fields"]["name"] for record in records if record["type"] == "TabGroup"}
groups = {}
for record in sorted((r for r in records if r["type"] == "Tab"), key=lambda r: int(r["fields"]["order"])):
    groups.setdefault(names.get(record["fields"]["groupID"], "?"), []).append(record["fields"]["title"])
print(json.dumps(groups, sort_keys=True))
PY
}
# has "what it should be" '{"group": ["page"]}': it waits a little, because it writes things down
# a moment later
has() {
    local now
    for _ in $(seq 15); do now="$(pages 2>&1)"; [ "${now}" = "$2" ] && break; sleep 1; done
    if [ "${now}" = "$2" ]; then ok "$1"; else bad "$1. It has: ${now}"; fi
}
link() { miracleos-browser "http://127.0.0.1:8123/$1.html" >> "${OUT}/browser.log" 2>&1 & sleep 5; }

# A keyboard that stays plugged in, as in miracle-apps.sh: a browser hears nothing of a key
# that came before it knew there is one.
python3 "${HERE}/hands.py" stay & stays=$!

say "In a project"
start_at 2026-12-26T18:40; settle
opens 21-browser press 307 24
sleep 4; settle; shot 21-browser-open
is "its icon stands where Firefox was and opens it, and the engine knows it by its own name" 'apps["miracleos-browser"]["windows"] == 1 and apps["miracleos-browser"]["front"] and len(apps) == 4'
link Script
is "a link from another app opens in that window" 's["projects"][0]["windows"] == 1'
has "and belongs to the project" '{"Short film": ["Script"]}'

say "In another project"
press 100 24; sleep 3; settle; shot 21-browser-wall
press 600 220; sleep 4; settle
is "its window is not there" 's["project"] == "Novel" and s["hidden"] == 1 and [p["windows"] for p in s["projects"]] == [1, 0]'
link Words
is "a link opens one of its own there" 's["project"] == "Novel" and s["hidden"] == 1 and [p["windows"] for p in s["projects"]] == [1, 1] and apps["miracleos-browser"]["front"]'
has "with the page of this project" '{"Novel": ["Words"], "Short film": ["Script"]}'
settle; shot 21-browser-novel
link Casting
is "and the next one opens in that window" '[p["windows"] for p in s["projects"]] == [1, 1]'
has "beside the first" '{"Novel": ["Words", "Casting"], "Short film": ["Script"]}'

say "Closed, and opened again"
AQ_HOLD=2 hands chord Control Shift w; sleep 4
is "a window can be closed" '[p["windows"] for p in s["projects"]] == [1, 0]'
miracleos-browser >> "${OUT}/browser.log" 2>&1 & sleep 6
is "and there is one again" 's["project"] == "Novel" and [p["windows"] for p in s["projects"]] == [1, 1]'
has "no page got lost" '{"Novel": ["Words", "Casting"], "Short film": ["Script"]}'
settle; shot 21-browser-again
press 80 24; sleep 3; press 230 220; sleep 4; settle; shot 21-browser-back
is "the other project has its window as it was" 's["project"] == "Short film" and s["hidden"] == 1 and [p["windows"] for p in s["projects"]] == [1, 1] and apps["miracleos-browser"]["front"]'

number="$(pgrep -o -f "${MIRACLE_BROWSER}/firefox")"
effort "the browser open" 10
effort "the same, but the browser itself" 10 "${number}"
for process in $(pgrep -f "${MIRACLE_BROWSER}/firefox"); do cat "/proc/${process}/smaps_rollup" 2> /dev/null; done \
    | awk '/^Pss:/ {all += $2} END {printf "  the browser with three small pages: %.0f MB\n", all / 1024}' | tee "${OUT}/memory-browser.txt"

say "The browser asks for another project"
to_project() { miracleos-desktop project "$1" miracleos-browser; sleep 4; settle; }
to_project novel
is "the whole desktop goes there" 's["project"] == "Novel" and s["hidden"] == 1 and apps["miracleos-browser"]["front"]'
miracleos-files >> "${OUT}/files.log" 2>&1; sleep 4; settle
is "somebody uses Files there" 'apps["miracleos-files"]["front"]'
to_project short-film
is "the way back" 's["project"] == "Short film" and s["hidden"] == 2 and apps["miracleos-browser"]["front"]'
to_project novel
is "and then the browser is in front, not Files" 's["project"] == "Novel" and s["hidden"] == 1 and apps["miracleos-browser"]["front"]'
shot 21-browser-asked

say "A picture out of a page"
# The checks above can only pretend that (apps/browser/pulled.mjs says how it works). Here both windows are
# real, and each has one half of the screen. There is nothing in the page but the picture.
board="${HOME}/Pictures/Mood board"; mkdir -p "${board}"
grim /tmp/site/Still.png
printf '<!doctype html><title>Stills</title><style>body { margin: 0 } img { display: block; width: 100vw; height: 100vh }</style><img src="Still.png">' > /tmp/site/Stills.html
link Stills
AQ_HOLD=2 hands chord Super Left; sleep 2
miracleos-files "${board}" >> "${OUT}/files.log" 2>&1; sleep 4
AQ_HOLD=2 hands chord Super Right; sleep 2; settle
AQ_HOLD=4 AQ_BEFORE_DROP=2 hands drag 340 420 900 480; sleep 3; shot 21-browser-picture
if cmp /tmp/site/Still.png "${board}/Still.png"; then ok "a picture lands in a folder, as the site has sent it"; else bad "the folder has: $(ls -A "${board}")"; fi

say "The computer is started anew"
# Somebody leaves the browser as a half in one project, and it fills the screen in the other. They go back,
# and switch the computer off. After a start only the project that is open has a window of it. Firefox
# counted the rim of that half twice (apps/browser/window/size.mjs).
size() { busctl --user --json=short call org.gnome.Shell /io/github/stoneharborent/Miracle/Pictures io.github.stoneharborent.Miracle.Pictures Windows \
    | python3 -c 'import json, sys; print(*("{width}x{height}".format(**w) for w in json.loads(json.load(sys.stdin)["data"][0]) if w["app"] == "miracleos-browser"))'; }
to_project short-film; AQ_HOLD=2 hands chord Super Left; sleep 2; half="$(size)"
to_project novel; AQ_HOLD=2 hands chord Super Down; sleep 2; AQ_HOLD=2 hands chord Super Up; sleep 2; whole="$(size)"
to_project short-film; sleep 33      # after 30 seconds Firefox writes down how large the last window was
for _ in 1 2; do
    kill "${number}"; sleep 3
    miracleos-browser >> "${OUT}/browser.log" 2>&1 & sleep 12; settle
    number="$(pgrep -o -f "${MIRACLE_BROWSER}/firefox")"
done
now="$(size)"
if [ "${now}" = "${half}" ] && [ "${half}" != "${whole}" ]; then ok "it was a half (${half}), and two starts later it is as large"
else bad "it was a half (${half}, and ${whole} in the other project), and two starts later it is ${now}"; fi
shot 21-browser-anew

kill "${number}" "${site}" "${stays}"; pkill -f files.qml; sleep 3
# The desktop started the first one, so its words are among those of the desktop.
if grep -ah "MiracleOS: " "${OUT}/browser.log" "${OUT}/quickshell.log"; then bad "our part of it complained"; else ok "our part of it had nothing to complain about"; fi
