#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
# =============================================================================
# words.py: Firefox's words, with ours in their places
# =============================================================================
#     words.py FOLDER_OF_FIREFOX NEW_FOLDER
#
# In apps/browser/name/ there is only what we say differently, message by message. Firefox
# can't take one word from us and the next one from its own file: as soon as a few files
# are split like that, it loses words. So every file that we touch is written out here as a
# whole.
#
# A message that this Firefox doesn't have, or that has other parts in it by now, stays as
# Firefox has it. Then a line here tells which one it is.
# =============================================================================
import io
import re
import struct
import sys
import zipfile
from pathlib import Path

NAME = re.compile(r"-?[A-Za-z][\w-]*(?= *=)")
PIECE = re.compile(r"^(?=-?[A-Za-z][\w-]* *=|#)", re.M)
# Firefox puts a number behind the name of a message, or a higher one, when it changes the sentence.
NUMBER = re.compile(r"-?\d+$")
# What Firefox puts in ("$host"), and where the text goes (".label").
PLACE = re.compile(r"\$[\w-]+|(?<=\s)\.[A-Za-z][\w-]*(?= *=)")
WHERE = "localization/en-US/"


def open_archive(path):
    """Mozilla has the table of contents at the start of its archives, and Python reads it at the end."""
    data = path.read_bytes()
    size, start = struct.unpack("<II", data[-10:-2])
    table, end = data[start:start + size], data[-22:-6] + struct.pack("<I", len(data) - 22) + data[-2:]
    return zipfile.ZipFile(io.BytesIO(data[:-22] + table + end))


def split(text):
    """Every message with its name, and what stands between them without one."""
    return [(name.group() if (name := NAME.match(piece)) else None, piece) for piece in PIECE.split(text)]


def merge(theirs, ours):
    """Their text with our messages in it, and the names of those that don't fit."""
    whole = split(theirs)
    there = {name: piece for name, piece in whole if name}
    numbered = {NUMBER.sub("", name): name for name in there}
    mine, left = {}, []
    for name, piece in split(ours):
        if not name:
            continue
        now = name if name in there else numbered.get(NUMBER.sub("", name))
        if now and set(PLACE.findall(piece)) <= set(PLACE.findall(there[now])):
            mine[now] = now + piece[len(name):]
        else:
            left.append(name)
    return "".join(mine.get(name, piece) for name, piece in whole), left


def main():
    firefox, to = map(Path, sys.argv[1:])
    ours = Path(__file__).resolve().parent.parent / "name"
    archives = [open_archive(firefox / name) for name in ("omni.ja", "browser/omni.ja")]
    for file in sorted(ours.rglob("*.ftl")):
        name = file.relative_to(ours)
        archive = next((one for one in archives if f"{WHERE}{name}" in one.namelist()), None)
        if archive is None:
            print(f"note: this Firefox has no {name}, so our words from there aren't used")
            continue
        whole, left = merge(archive.read(f"{WHERE}{name}").decode(), file.read_text())
        for one in left:
            print(f"note: {one} in {name} is different in this Firefox, so it keeps its own words")
        (to / name).parent.mkdir(parents=True, exist_ok=True)
        (to / name).write_text(whole)


if __name__ == "__main__":
    main()
