"""poke.py: a pretend mouse and keyboard that goes straight to a place.

    poke.py click X Y | right X Y | double X Y      in points
    poke.py key Control s                           hold all but the last
    poke.py keep 2 Control s                        hold them all for two seconds
    poke.py type "some words"
    poke.py hold                                    until it is stopped: be there, like a real keyboard

A session without a screen has no keyboard and no mouse. Without a keyboard no
app says that its window is active, and the first click of a new mouse is lost.
So one `hold` runs through every rehearsal.
"""
import os, signal, sys, time
from gi.repository import Gio, GLib

RD, SC, DC = "org.gnome.Mutter.RemoteDesktop", "org.gnome.Mutter.ScreenCast", "org.gnome.Mutter.DisplayConfig"
KEYS = {"Escape": 0xff1b, "Return": 0xff0d, "Tab": 0xff09, "Alt": 0xffe9, "Super": 0xffeb, "Shift": 0xffe1, "Control": 0xffe3,
        "Left": 0xff51, "Up": 0xff52, "Right": 0xff53, "Down": 0xff54, "Delete": 0xffff, "space": 0x20, "F10": 0xffc7}
bus = Gio.bus_get_sync(Gio.BusType.SESSION)


def call(name, path, interface, method, args=None):
    return bus.call_sync(name, path, interface, method, args, None, Gio.DBusCallFlags.NONE, 10000, None).unpack()


logical = call(DC, "/org/gnome/Mutter/DisplayConfig", DC, "GetCurrentState")[2]
session = call(RD, "/org/gnome/Mutter/RemoteDesktop", RD, "CreateSession")[0]
of = GLib.Variant("(ss)", (RD + ".Session", "SessionId"))
number = call(RD, session, "org.freedesktop.DBus.Properties", "Get", of)[0]
cast = call(SC, "/org/gnome/Mutter/ScreenCast", SC, "CreateSession",
            GLib.Variant("(a{sv})", ({"remote-desktop-session-id": GLib.Variant("s", number)},)))[0]
stream = call(SC, cast, SC + ".Session", "RecordMonitor",
              GLib.Variant("(sa{sv})", (logical[0][5][0][0], {"cursor-mode": GLib.Variant("u", 0)})))[0]
call(RD, session, RD + ".Session", "Start")


def do(method, signature, *values):
    call(RD, session, RD + ".Session", method, GLib.Variant(signature, values))
    time.sleep(0.03)


def tap(symbol):
    do("NotifyKeyboardKeysym", "(ub)", symbol, True)
    do("NotifyKeyboardKeysym", "(ub)", symbol, False)


by = float(os.environ.get("POKE_BY", "1"))
what, rest = sys.argv[1], sys.argv[2:]
time.sleep(0.3)
tap(KEYS["Shift"])
time.sleep(0.5)
if what == "hold":
    do("NotifyPointerMotionRelative", "(dd)", 1, 0)
    signal.sigwait([signal.SIGTERM, signal.SIGINT])
elif what in ("click", "right", "double", "move"):
    x, y = float(rest[0]) * by, float(rest[1]) * by
    do("NotifyPointerMotionAbsolute", "(sdd)", stream, x - 1, y)
    time.sleep(0.3)
    do("NotifyPointerMotionAbsolute", "(sdd)", stream, x, y)
    time.sleep(0.1)
    for _ in range({"move": 0, "double": 2}.get(what, 1)):
        button = 0x111 if what == "right" else 0x110
        do("NotifyPointerButton", "(ib)", button, True)
        do("NotifyPointerButton", "(ib)", button, False)
elif what == "key":
    for one in rest[:-1]:
        do("NotifyKeyboardKeysym", "(ub)", KEYS[one], True)
    tap(KEYS.get(rest[-1]) or ord(rest[-1]))
    for one in reversed(rest[:-1]):
        do("NotifyKeyboardKeysym", "(ub)", KEYS[one], False)
elif what == "keep":
    for one in rest[1:]:
        do("NotifyKeyboardKeysym", "(ub)", KEYS.get(one) or ord(one), True)
    time.sleep(float(rest[0]))
    for one in reversed(rest[1:]):
        do("NotifyKeyboardKeysym", "(ub)", KEYS.get(one) or ord(one), False)
elif what == "type":
    for letter in rest[0]:
        tap(ord(letter))
else:
    sys.exit(__doc__)
time.sleep(0.5)
print(call("org.gnome.Shell", "/io/github/stoneharborent/Miracle/Pictures", "io.github.stoneharborent.Miracle.Pictures", "Under")[0],
      call(SC, stream, "org.freedesktop.DBus.Properties", "Get", GLib.Variant("(ss)", (SC + ".Stream", "Parameters")))[0])
call(RD, session, RD + ".Session", "Stop")
