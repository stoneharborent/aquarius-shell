#!/usr/bin/env bash
# =============================================================================
# update.sh: the new package over the one that somebody has already
# =============================================================================
#     update.sh IMAGE PROGRAM OUTPUT_FOLDER PACKAGE_FOLDER
#
# Whoever pastes the line from the steps again gets the new version, isn't asked
# anything a second time, and nothing of the old one is left in the way. The old
# one is the newest on the branch voice-agent-package that isn't this one.
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/talking.sh
. "${here}/talking.sh"

older() {    # older VERSION: gets one that isn't that one, and says which it is
    local all one; all="$(mktemp -d)"
    git clone -q --depth=20 --branch voice-agent-package https://github.com/stoneharborent/aquarius-shell "${all}" || return 1
    for one in 1348367da6a7a9fbc94cf3a44ce4a3fd73c05584; do
        [ "$(git -C "${all}" show "${one}:parts/version")" = "$1" ] && continue
        git -C "${all}" archive --format=tar.gz --prefix=aquarius-shell-0000000/ -o /tmp/tools/older.tar.gz "${one}" || return 1
        git -C "${all}" show "${one}:parts/version"
        return 0
    done
    return 1
}
version() { me cat "${home}/miracle-agent/parts/version"; }

begin "$1" "$3" "$4" || exit 1
now="$(cat "$4/parts/version")"
was="$(older "${now}")" || { bad "there is no older one"; exit 1; }
echo "  from ${was}"; echo "  to   ${now}"

say "the old one, with a key for Claude"
fetch_it older
sees "Number: " 60 && types 2
sees "You make one at" && types sk-ant-this-one-is-pretend
ready older
if [ "$(version)" = "${was}" ]; then ok "it is the old one"; else bad "it is $(version)"; fi
talk "What is 24 times 18?"; expect "24 times 18 is 432."; by claude

say "the same line again, and it brings the new one"
fetch_it package
ready newer
if said "Number: "; then bad "it asks again who does the thinking"; else ok "it asks nothing"; fi
if [ "$(version)" = "${now}" ]; then ok "it is the new one"; else bad "it is $(version)"; fi
# What it wrote itself isn't from a package: what was said, who thinks, and how the settings were.
if me sh -c 'cd ~/miracle-agent && tar -tzf /tools/package.tar.gz | cut -d/ -f2- | sort > /tmp/new.txt
    find . -type f -not -name "*.pyc" -printf "%P\n" | sort | comm -23 - /tmp/new.txt | grep -vx "diary.jsonl\|thinks.json\|before.json"' > "${out}/left.txt"; then
    echo "  only in the old one:"; sed 's/^/    /' "${out}/left.txt"
fi
talk "Write: buy two SD cards and charge the Komodo batteries"; expect "It's in a new page."; by claude
talk "Make a new folder called Shoot Day 3"; expect "The folder Shoot Day 3 is in your Home folder."
is_there "${home}/Shoot Day 3" "the folder is there"
me "${agent}" report > "${out}/report.txt"
if grep -qF "${now}" "${out}/report.txt"; then ok "the report names the new one"; else bad "the report doesn't name the new one"; fi

remove_it
root journalctl -b --no-pager -o short-precise > "${out}/journal.txt"
echo ""
echo "${failures} problem(s)"
[ "${failures}" = 0 ]
