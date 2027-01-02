#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
"""sizes.py APP [SECONDS]: how large the windows of an app are, like "602x705".

With SECONDS it waits until the first one comes, looks for that long, and says everything that
was there one after the other. A window that comes and goes, or that only jumps to its size when
it is there already, is over before anybody has taken a picture. "1204x705 | 602x705" is such
a jump, and "602x705 1204x705" are two windows at the same time.
"""
import json
import subprocess
import sys
import time

ASK = ["busctl", "--user", "--json=short", "call", "org.gnome.Shell", "/io/github/stoneharborent/Miracle/Pictures",
       "io.github.stoneharborent.Miracle.Pictures", "Windows"]
PATIENCE = 60                           # seconds, for the first one


def sizes(app):
    windows = json.loads(json.loads(subprocess.run(ASK, check=True, capture_output=True).stdout)["data"][0])
    # One that isn't drawn yet has none.
    return " ".join("{width}x{height}".format(**window) for window in windows if window["app"] == app and window["width"])


app, seconds = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 0
now, seen, until = sizes(app), [], time.monotonic() + PATIENCE
while seconds and not now and time.monotonic() < until:
    time.sleep(0.02)
    now = sizes(app)
until = time.monotonic() + seconds
while True:
    if now and seen[-1:] != [now]:
        seen.append(now)
    if time.monotonic() >= until:
        break
    time.sleep(0.02)
    now = sizes(app)
print(*seen, sep=" | ")
