# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
"""Which projects of our Editor have a clip in them.

    edits.py DATABASE NAME...    the names of these projects, the newest first

NAME is the clip's file name, in every way it can be written down. The Editor keeps
its projects in a small database, and gjs can't read one. This only ever reads it.
"""
import json
import sqlite3
import sys
from urllib.parse import quote

database = sqlite3.connect(f"file:{quote(sys.argv[1])}?mode=ro", uri=True, timeout=2)
row = database.execute("SELECT v FROM kv WHERE k = 'projects'").fetchone()
projects = [one for one in json.loads(row[0]) if not one.get("deletedAt")] if row else []
for one in sorted(projects, key=lambda one: one.get("updatedAt", 0), reverse=True)[:60]:
    if any(database.execute("SELECT 1 FROM kv WHERE k = ? AND instr(v, ?)", (f"project:{one['id']}", name)).fetchone() for name in sys.argv[2:]):
        print(one["name"])
