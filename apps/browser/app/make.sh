#!/usr/bin/env bash
# =============================================================================
# make.sh: the folder our own browser starts from
# =============================================================================
#     make.sh FOLDER_OF_FIREFOX NEW_FOLDER FOLDER_OF_OUR_MODULES
#
# Our browser is Firefox with a start-up file of ours. The normal Firefox stays as it
# is: the new folder has links to everything in the first one. Firefox looks for its
# files beside the program that was started, so that small starter is the one thing
# that is copied. It has to be made again for every new Firefox, and an image does that.
# =============================================================================
set -euo pipefail
from="$(cd "${1:?where is Firefox?}" && pwd)"
to="${2:?where does the new folder go?}"
modules="${3:?where are our modules?}"
here="$(cd "$(dirname "$0")" && pwd)"

rm -rf "${to}"
install -d "${to}/defaults/pref" "${to}/distribution"
for file in "${from}"/*; do
    case "${file##*/}" in
        # The page Firefox opens first and the favorites it brings along are the system's.
        firefox | firefox-bin | defaults | distribution) ;;
        *) ln -s "${file}" "${to}/" ;;
    esac
done
ln -s "${from}"/defaults/pref/* "${to}/defaults/pref/"
install -m 755 "${from}/firefox" "${to}/firefox"
install -m 644 "${here}/miracle.js" "${to}/defaults/pref/"
install -m 644 "${here}/miracle.cfg" "${to}/"
install -m 644 "${here}/policies.json" "${to}/distribution/"
ln -s "${modules}" "${to}/miracle"
python3 -I "${here}/words.py" "${from}" "${to}/words"
# What our own part looks like right now, in a few letters. The launcher compares them.
(cd "${here}/.." && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum) | sha256sum | cut -c 1-16 > "${to}/stamp"
