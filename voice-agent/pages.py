#!/usr/bin/env python3
"""Can a Mac load these programs and libraries?

    pages.py FOLDER

Linux on a Mac hands out memory in pieces of 16 KB, and everywhere else, on
GitHub's machines too, in pieces of 4 KB. A file that was linked for the small
ones works in every rehearsal and not on a Mac.
"""
import pathlib
import struct
import sys

PAGE = 16 * 1024
LOAD, ARM = 1, 183


def fits(file):
    """None when it is no program, otherwise whether its parts begin where they may."""
    data = file.read_bytes()
    if data[:6] != b"\x7fELF\x02\x01":
        return None
    machine, = struct.unpack_from("<H", data, 18)
    start, = struct.unpack_from("<Q", data, 32)
    size, count = struct.unpack_from("<HH", data, 54)
    parts = [struct.unpack_from("<IIQQQQQQ", data, start + n * size) for n in range(count)]
    return machine == ARM and all(
        align % PAGE == 0 and (address - offset) % align == 0
        for kind, _, offset, address, _, _, _, align in parts if kind == LOAD)


def main(folder):
    seen = {f: fits(f) for f in sorted(pathlib.Path(folder).rglob("*")) if f.is_file()}
    wrong = [f for f, good in seen.items() if good is False]
    for f in wrong:
        print(f"A Mac can't load {f}", file=sys.stderr)
    print(f"{sum(map(bool, seen.values()))} programs and libraries fit a Mac's memory")
    return int(bool(wrong) or not any(seen.values()))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
