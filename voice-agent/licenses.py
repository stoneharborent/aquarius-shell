"""The licenses of everything that is compiled into a program, as one text.

    cargo metadata --format-version 1 --locked --filter-platform TRIPLE | python3 -I licenses.py PROGRAM

A text that several parts share is there once, with the names of all of them.
"""
import json
import pathlib
import sys

NAMES = ("license", "licence", "copying", "notice", "unlicense", "copyright")


def parts(data, program):
    """What ends up in the program itself: nothing that only builds or tests it."""
    nodes = {node["id"]: node for node in data["resolve"]["nodes"]}
    todo = [one["id"] for one in data["packages"] if one["name"] == program]
    found = set()
    while todo:
        here = todo.pop()
        if here not in found:
            found.add(here)
            todo += [d["pkg"] for d in nodes[here]["deps"] if any(kind["kind"] is None for kind in d["dep_kinds"])]
    # Without a source it is ours or Freefall's, and lies there as source code.
    return sorted((one for one in data["packages"] if one["id"] in found and one["source"]), key=lambda one: one["name"])


def main():
    texts, missing = {}, []
    for one in parts(json.load(sys.stdin), sys.argv[1]):
        name = f"{one['name']} {one['version']} ({one['license']}) {one['repository'] or ''}".strip()
        folder = pathlib.Path(one["manifest_path"]).parent
        files = [file for file in sorted(folder.iterdir()) if file.is_file() and file.name.lower().startswith(NAMES)]
        if not files:
            missing.append(name)
        for file in files:
            texts.setdefault(file.read_text(encoding="utf-8", errors="replace").strip(), []).append(name)
    for text, names in texts.items():
        print("=" * 80, *dict.fromkeys(names), "=" * 80, text, "", sep="\n")
    if missing:
        print("=" * 80, "These come without a text of their own. Their license is named here:", *missing, sep="\n")


if __name__ == "__main__":
    main()
