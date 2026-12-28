#!/usr/bin/env bash
# =============================================================================
# pages.sh: does all of it run with the memory of a Mac?
# =============================================================================
#     pages.sh IMAGE PROGRAM OUTPUT_FOLDER PACKAGE_FOLDER
#
# Linux on a Mac hands out memory in pieces of 16 KB. Everywhere else they have
# 4 KB, on GitHub's machines too, so no other rehearsal can tell. For our own files
# pages.py looks at how they were made. But Claude Code comes from Anthropic, and
# it writes programs for itself while it runs: that has to be tried.
#
# So this starts the kernel of the Mac image in a pretend computer. Nothing is on
# it but the agent, Claude Code and the libraries that both take from the image.
# inside.py tries them there, with somebody pretend at the other end. The chip is
# pretend too, and like the one in a Neo it has SME but not SVE: programs have
# stumbled over that.
# =============================================================================
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=voice-agent/rehearsal/session.sh
. "${here}/session.sh"
image="$1" out="$3" package="$(realpath "$4")"
mkdir -p "${out}"
work="$(mktemp -d)" && mac="${work}/mac" && mkdir -p "${mac}/tools" "${work}/home"
console="${out}/console.txt"

say "what the pretend Mac needs"
(apt-get update && apt-get install -y --no-install-recommends qemu-system-arm cpio zstd) > /dev/null || exit 1
qemu-system-aarch64 --version | head -n 1
podman run --rm -i -v "${work}:/work" -v "${package}:/package:ro" -e HOME=/work/home "${image}" bash -s <<'IN' || exit 1
set -euo pipefail
curl -fsSL https://claude.ai/install.sh | bash
mac=/work/mac
install -D -m 755 "$(realpath "${HOME}/.local/bin/claude")" "${mac}/usr/local/bin/claude"
cp -r /package "${mac}/miracle-agent"
install -D -m 755 "$(realpath /usr/bin/python3)" "${mac}/usr/bin/python3"
python="$(python3 -c 'import sysconfig; print(sysconfig.get_path("stdlib"))')"
mkdir -p "${mac}${python}"
tar -c -C "${python}" --exclude=./test --exclude=./idlelib --exclude='./config-*' --exclude=./site-packages . | tar -x -C "${mac}${python}"
for link in bin lib lib64 sbin; do ln -s "$(readlink "/${link}")" "${mac}/${link}"; done
# Every library that one of them asks for, by its real place.
find "${mac}" -type f \( -name '*.so*' -o -perm -100 \) -exec sh -c 'ldd "$@" 2> /dev/null; true' - {} + \
    | sed -n 's/^\t.*=> \(\/[^ ]*\) (.*/\1/p; s/^\t\(\/[^ ]*\) (.*/\1/p' | sort -u | while read -r library; do
    [ "${library#/work/}" = "${library}" ] || continue
    install -D -m 755 "$(realpath "${library}")" "${mac}$(realpath "$(dirname "${library}")")/$(basename "${library}")"
done
for kernel in /usr/lib/modules/*/vmlinuz; do cp "${kernel}" /work/vmlinuz; echo "The kernel is ${kernel}"; done
IN
cp "${here}/thinkers.py" "${mac}/tools/"
install -m 755 "${here}/inside.py" "${mac}/init"
(cd "${mac}" && find . | cpio -o -H newc --quiet) > "${work}/files"
du -sh "${work}/files"
# This kernel comes as a small program that unpacks itself, for a computer with
# firmware. Ours has none, so take the kernel out.
python3 -I - "${work}/vmlinuz" "${work}/kernel" <<'IN' || exit 1
import pathlib, struct, subprocess, sys
packed, kernel = map(pathlib.Path, sys.argv[1:])
data = packed.read_bytes()
if data[4:8] == b"zimg":
    start, size = struct.unpack_from("<II", data, 8)
    how = data[24:56].split(b"\0")[0].decode()
    with_what = {"gzip": "gzip", "zstd22": "zstd", "xzkern": "xz"}.get(how, how)
    data = subprocess.run([with_what, "-dc"], input=data[start:start + size], stdout=subprocess.PIPE, check=True).stdout
kernel.write_bytes(data)
print(f"the kernel has {len(data) >> 20} MB")
IN

say "variants"
cp "${work}/vmlinuz" "${out}/vmlinuz"
chmod -R a+rX "${work}"
one() {    # one NAME CPU APPEND: with this machine's own QEMU
    timeout 270 qemu-system-aarch64 -M virt,acpi=off,gic-version=3 -accel tcg,thread=multi -cpu "$2" -smp 2 -m 3G \
        -nodefaults -display none -monitor none -no-reboot -serial "file:${out}/c-$1.txt" \
        -kernel "${work}/kernel" -initrd "${work}/files" -append "console=ttyAMA0 rdinit=/init panic=-1 $3" < /dev/null > "${out}/q-$1.txt" 2>&1
    echo "$1 ended with $?"
}
new() {    # the same with Fedora's
    timeout 330 podman run --rm -v "${work}:/work:ro" -v "$(realpath "${out}"):/out" registry.fedoraproject.org/fedora:45 bash -c "
        dnf install -y -q qemu-system-aarch64-core > /dev/null 2>&1; qemu-system-aarch64 --version | head -n 1
        timeout 270 qemu-system-aarch64 -M virt,acpi=off,gic-version=3 -accel tcg,thread=multi -cpu $2 -smp 2 -m 3G \
        -nodefaults -display none -monitor none -no-reboot -serial file:/out/c-$1.txt \
        -kernel /work/kernel -initrd /work/files -append 'console=ttyAMA0 rdinit=/init panic=-1 $3'" < /dev/null > "${out}/q-$1.txt" 2>&1
    echo "$1 ended with $?"
}
one old max,sve=off "ignore_loglevel initcall_debug" &
one impdef max,sve=off,pauth-impdef=on "ignore_loglevel initcall_debug" &
new fedora max,sve=off "ignore_loglevel initcall_debug" &
wait
for f in "${out}"/c-*.txt "${out}"/q-*.txt; do echo "=== $f $(wc -l < "$f")"; tail -n 25 "$f" | cut -c1-200; done
rm -rf "${work}"
