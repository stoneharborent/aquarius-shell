# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle-screens.sh: two screens, each with a project of its own
# =============================================================================
# Read in by miracle.sh, which has the helpers. The second screen, Meta-1, stands
# to the right of the first, so everything on it begins at 1204.
# =============================================================================
say "Two screens"
cat > "${HOME}/.config/miracleos/desktop.json" <<'JSON'
{
  "project": "short-film",
  "projects": {
    "short-film": { "name": "Short film", "last": 3, "apps": ["aquarius-editor", "aquarius-writer", "org.gnome.Nautilus"] },
    "family-channel": { "name": "Family channel", "last": 2, "wall": "silk", "apps": ["firefox", "org.gnome.Nautilus"] },
    "novel": { "name": "The novel", "last": 1, "wall": "clouds", "apps": ["aquarius-writer"] }
  }
}
JSON
# on "what it should be" 'a question, with the screens by their names as o'
on() { is "$1" "(lambda o: $2)({x['name']: x for x in s['screens']})"; }
# stands "what it should be" TITLE_OR_APP first|second
stands() {
    local x; x="$(busctl --user --json=short call org.gnome.Shell /io/github/stoneharborent/Miracle/Pictures io.github.stoneharborent.Miracle.Pictures Windows \
        | python3 -c 'import json,sys; print(*[w["x"] + w["width"] // 2 for w in json.loads(json.load(sys.stdin)["data"][0]) if sys.argv[1] in w["app"]])' "$2")"
    if [ "$([ "${x:-0}" -lt 1204 ] && echo first || echo second)" = "$3" ] && [ -n "${x}" ]; then ok "$1"; else bad "$1. Its middle is at '${x}'"; fi
}
export MIRACLE_TELL=projects
start_at 2026-12-26T18:40; settle
on "each screen has its own project" 'o["Meta-0"]["project"] == "short-film" and o["Meta-1"]["project"] == "family-channel"'
hands move 600 400; gnome-calculator > /dev/null 2>&1 & sleep 7
hands move 1800 400; sleep 1; nautilus --new-window "${HOME}" > /dev/null 2>&1 & sleep 8; settle
shot 19-two-screens
on "a window belongs to the project of its screen" 'o["Meta-0"]["apps"] == ["org.gnome.calculator"] and o["Meta-1"]["apps"] == ["org.gnome.nautilus"]'
effort "two screens" 10

say "The other screen's project"
press 1300 24; sleep 2; settle; shot 19-wall
is "the wall opens on the screen where it was asked for" 's["panel"] == "wall" and [x["here"] for x in s["screens"]] == [x["name"] == "Meta-1" for x in s["screens"]]'
press 1435 230; sleep 4; settle; shot 19-traded
on "they trade places" 'o["Meta-0"]["project"] == "family-channel" and o["Meta-1"]["project"] == "short-film"'
stands "the calculator went along to the second screen" Calculator second
stands "and Files to the first" Nautilus first
on "and they still belong to the same projects" 'o["Meta-0"]["apps"] == ["org.gnome.nautilus"] and o["Meta-1"]["apps"] == ["org.gnome.calculator"] and o["Meta-1"]["here"]'

say "Taking a window to the other screen"
# By the bar on top of its window, between its buttons.
carry() {           # carry X, where on the screens it should go
    local x y; read -r x y < <(busctl --user --json=short call org.gnome.Shell /io/github/stoneharborent/Miracle/Pictures io.github.stoneharborent.Miracle.Pictures Windows \
        | python3 -c 'import json,sys; w=[w for w in json.loads(json.load(sys.stdin)["data"][0]) if "Calculator" in w["app"]][0]; print(w["x"], w["y"])')
    AQ_HOLD=3 hands drag "$((x + 90))" "$((y + 10))" "$1" "$((y + 30))"; sleep 3; settle
}
carry 300; shot 19-dragged
stands "the calculator is on the first screen now" Calculator first
on "and in the project there" 'sorted(o["Meta-0"]["apps"]) == ["org.gnome.calculator", "org.gnome.nautilus"] and o["Meta-1"]["apps"] == []'

say "Without the second screen, and with it again"
carry 1700
on "and back again" 'o["Meta-0"]["apps"] == ["org.gnome.nautilus"] and o["Meta-1"]["apps"] == ["org.gnome.calculator"]'
export AQ_POINTS=1204x753; screens 1; sleep 6; settle; shot 19-one-screen
is "the first screen keeps its project" '[x["project"] for x in s["screens"]] == ["family-channel"]'
is "what was on the second is out of the way, not gone" 's["hidden"] == 1 and [p["windows"] for p in s["projects"]] == [1, 1, 0]'
export AQ_POINTS=2408x753; screens 2; sleep 6; settle; shot 19-again
on "it comes back as it was" 'o["Meta-1"]["project"] == "short-film" and o["Meta-1"]["apps"] == ["org.gnome.calculator"] and s["hidden"] == 0'
stands "on its own screen" Calculator second
pkill -x gnome-calculato; pkill -x nautilus; sleep 2
echo "  what the projects told:"; grep "projects:" "${OUT}/quickshell.log" | sed 's/^/  /' | tail -80
