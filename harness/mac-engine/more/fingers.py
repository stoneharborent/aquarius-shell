#!/usr/bin/env python3
# fingers.py X Y DX [MS] [HOLD_MS]: two fingers on a trackpad go DX points to the side, and stay there for HOLD_MS
import os
import sys
import time

from gi.repository import Gio, GLib

NAME = "org.gnome.Mutter.RemoteDesktop"
FINISH, FINGER = 1, 4
bus = Gio.bus_get_sync(Gio.BusType.SESSION)
session = bus.call_sync(NAME, "/org/gnome/Mutter/RemoteDesktop", NAME, "CreateSession", None, None, 0, 10000, None).unpack()[0]


def do(method, signature=None, *values):
    bus.call_sync(NAME, session, NAME + ".Session", method, GLib.Variant(signature, values) if signature else None, None, 0, 10000, None)


x, y, far = map(float, sys.argv[1:4])
long, hold = (float(sys.argv[at]) if len(sys.argv) > at else usual for at, usual in ((4, 400), (5, 0)))
width, height = (float(n) for n in os.environ["AQ_POINTS"].split("x"))
do("Start")
time.sleep(0.4)
do("NotifyPointerMotionRelative", "(dd)", 20000.0, 20000.0)
time.sleep(0.05)
do("NotifyPointerMotionRelative", "(dd)", x - width, y - height)
time.sleep(0.3)
steps = max(2, int(long / 16))
for _ in range(steps):
    do("NotifyPointerAxis", "(ddu)", -far / steps, 0.0, FINGER)
    time.sleep(long / steps / 1000)
time.sleep(hold / 1000)
do("NotifyPointerAxis", "(ddu)", 0.0, 0.0, FINGER | FINISH)
time.sleep(0.3)
