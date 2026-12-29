#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
"""Our words in Firefox's files (apps/browser/app/words.py): does everything stay whole after an update?"""
import io
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile

SCRIPT = Path(__file__).resolve().parents[1] / "apps/browser/app/words.py"
sys.path.insert(0, str(SCRIPT.parent))
sys.dont_write_bytecode = True      # nothing is left behind in the browser's folder
import words  # noqa: E402

THEIRS = """# A comment of theirs
menu-open-2 =
    .label = Open Link in New Tab
    .accesskey = T
menu-save =
    .label = Save Link As…

## A new part of the file

-term = Firefox
error-title = { $host } can’t be found
error-body = Look at { $host } and { $port }.
last-one = The last one
"""


def archive(files):
    """A zip like Mozilla's: the table of contents comes first, and every file lies that much further back."""
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as whole:
        for name, text in files.items():
            whole.writestr(name, text)
    data = data.getvalue()
    size, start = struct.unpack("<II", data[-10:-2])
    table, at = bytearray(data[start:start + size]), 0
    while at < size:
        place = slice(at + 42, at + 46)
        table[place] = struct.pack("<I", struct.unpack("<I", table[place])[0] + size)
        at += 46 + sum(struct.unpack("<HHH", table[at + 28:at + 34]))
    return bytes(table) + data[:start] + data[-22:-6] + struct.pack("<I", 0) + data[-2:]


class Words(unittest.TestCase):
    def test_only_our_messages_change(self):
        whole, left = words.merge(THEIRS, "error-title = This site can't be found: { $host }\n")
        self.assertEqual(whole, THEIRS.replace("{ $host } can’t be found", "This site can't be found: { $host }"))
        self.assertEqual(left, [])

    def test_a_number_behind_a_name(self):
        ours = "menu-open =\n    .label = Open in a new page\n    .accesskey = T\n"
        whole, left = words.merge(THEIRS, ours)
        self.assertIn("menu-open-2 =\n    .label = Open in a new page\n", whole)
        self.assertNotIn("Open Link", whole)
        self.assertEqual(left, [])
        # And the other way around, when a higher one took its place.
        whole, left = words.merge(THEIRS.replace("menu-open-2", "menu-open-3"), ours.replace("menu-open", "menu-open-2"))
        self.assertIn("menu-open-3 =\n    .label = Open in a new page\n", whole)

    def test_what_does_not_fit_stays_as_it_is(self):
        # This Firefox puts no "$count" in there, has no place ".title" here, and has nothing of that name.
        whole, left = words.merge(THEIRS, "error-body = { $count } things\nmenu-save =\n    .title = Save it\ngone = Gone\n")
        self.assertEqual(whole, THEIRS)
        self.assertEqual(left, ["error-body", "menu-save", "gone"])

    def test_whole_files_from_a_firefox(self):
        with tempfile.TemporaryDirectory() as root:
            firefox, to = Path(root) / "firefox", Path(root) / "words"
            (firefox / "browser").mkdir(parents=True)
            (firefox / "browser/omni.ja").write_bytes(archive({"localization/en-US/browser/browserContext.ftl": "main-context-menu-copy-link = Copy Link\nother = Theirs\n"}))
            (firefox / "omni.ja").write_bytes(archive({"localization/en-US/toolkit/global/textActions.ftl": "text-action-undo =\n    .label = Undo\n"}))
            said = subprocess.run([sys.executable, "-I", SCRIPT, firefox, to], check=True, capture_output=True, text=True).stdout
            self.assertIn("other = Theirs\n", (to / "browser/browserContext.ftl").read_text())
            self.assertTrue((to / "toolkit/global/textActions.ftl").exists())
            self.assertIn("this Firefox has no toolkit/neterror/netError.ftl", said)


if __name__ == "__main__":
    unittest.main()
