#!/usr/bin/env bash
# =============================================================================
# package.sh: everything that the first test needs, in one folder
# =============================================================================
#     package.sh SOURCE_FOLDER PROGRAM OUT [PYTHON [MACHINE]]
#
# SOURCE_FOLDER and PROGRAM are what build.sh made. OUT becomes the folder that
# ends up as ~/miracle-agent on a Mac: the talk key, the program with the eyes
# and hands, the brain with the few libraries that it needs, and the licenses of
# all of them. Nothing else has to be fetched or installed there.
#
# PYTHON and MACHINE are for trying it out on another computer, like 3.14 x86_64.
# =============================================================================
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source="${1:?the folder that build.sh made}"
program="${2:?the program that build.sh made}"
out="${3:?where should the package go?}"
python="${4:-3.15}"
machine="${5:-aarch64}"

[ ! -e "${out}" ] || { echo "${out} is already there." >&2; exit 1; }
parts="${out}/parts"
mkdir -p "${parts}/brain" "${parts}/licenses"

install -m 755 "${here}/agent/miracle" "${out}/miracle"
install -m 644 "${here}/agent/README.txt" "${out}/README.txt"
install -m 644 "${here}"/agent/{agent,apps,brain,press,settings}.py "${here}/agent/ask.js" "${parts}/"
install -m 755 "${program}" "${parts}/hands"

python3 -m pip install --quiet --disable-pip-version-check --root-user-action=ignore --no-compile --no-deps \
    --require-hashes --only-binary=:all: --target "${parts}/brain" --implementation cp --python-version "${python}" \
    --platform "manylinux_2_28_${machine}" -r "${here}/wheels.txt"
rm -rf "${parts}/brain/bin"
cp -r "${source}/src/freefall" "${parts}/brain/freefall"
find "${parts}/brain" -name __pycache__ -type d -prune -exec rm -rf {} +

install -m 644 "${here}/../LICENSE" "${parts}/licenses/miracle.txt"
install -m 644 "${here}/LICENSE.freefall" "${parts}/licenses/freefall.txt"
for info in "${parts}"/brain/*.dist-info; do
    name="$(basename "${info}" .dist-info)"
    find "${info}" -type f \( -iname 'licen*' -o -iname 'copying*' -o -iname 'notice*' \) -exec cat {} + > "${parts}/licenses/${name}.txt"
    [ -s "${parts}/licenses/${name}.txt" ] || { echo "No license found for ${name}." >&2; exit 1; }
done
(cd "${source}/clients" && cargo metadata --quiet --format-version 1 --locked --filter-platform "${machine}-unknown-linux-gnu") \
    | python3 -I "${here}/licenses.py" freefall-linux > "${parts}/licenses/rust-parts.txt"
rust="$(rustc --print sysroot)/share/doc/rust/COPYRIGHT-library.html"
[ ! -e "${rust}" ] || install -m 644 "${rust}" "${parts}/licenses/rust-library.html"

[ "${machine}" != aarch64 ] || python3 -I "${here}/pages.py" "${out}"

echo "github.com/stoneharborent/aquarius-shell $(git -C "${here}" rev-parse --short=12 HEAD), $(date -u +%F)" > "${parts}/version"
du -sh "${out}"
