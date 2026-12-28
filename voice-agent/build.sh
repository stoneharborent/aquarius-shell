#!/usr/bin/env bash
# =============================================================================
# build.sh: the voice agent's program, from Freefall's source and our changes
# =============================================================================
#     build.sh SOURCE_FOLDER [cargo build arguments]
#
# Fetches Freefall at the version in freefall.pin, checks every byte of it, puts
# our changes on top, and builds the part that sees and presses. SOURCE_FOLDER
# holds the changed source afterwards; the brain (Python) is in it too, with
# its tests:
#
#     cd SOURCE_FOLDER && PYTHONPATH=src:tests python3 -m pytest tests/test_miracle_*.py
# =============================================================================
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source="${1:?where should the source go?}"; shift
# shellcheck source=voice-agent/freefall.pin
. "${here}/freefall.pin"

[ ! -e "${source}" ] || { echo "${source} is already there." >&2; exit 1; }
mkdir -p "${source}"
curl -fsSL --retry 4 "https://codeload.github.com/walidboulanouar/freefall/tar.gz/${FREEFALL_COMMIT}" \
    | tar -xz --strip-components=1 -C "${source}"
git -C "${source}" init -q
git -C "${source}" add -Af . 2> /dev/null
tree="$(git -C "${source}" write-tree)"
if [ "${tree}" != "${FREEFALL_TREE}" ]; then
    echo "This is not the Freefall we know: ${tree} instead of ${FREEFALL_TREE}." >&2
    exit 1
fi
for patch in "${here}"/patches/*.patch; do
    [ ! -s "${patch}" ] || git -C "${source}" apply --index "${patch}"
done
cp -r "${here}/client/miracle" "${source}/clients/linux/src/miracle"
cp -r "${here}/brain/miracle" "${source}/src/freefall/miracle"
cp "${here}"/brain/tests/*.py "${source}/tests/"
cd "${source}/clients"
cargo build --release --locked -p freefall-linux "$@"
