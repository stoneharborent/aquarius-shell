#!/usr/bin/env python3
"""hands.py — a pretend mouse and keyboard, for a desktop nobody sits at.

GNOME has a doorway for remote desktops, and anything it is told there arrives
exactly as if a real mouse had moved. So a click made here tests the same path
a person's click takes, which calling into our shell directly would not.

    hands.py click X Y          left click, in the desktop's own points
    hands.py doubleclick X Y
    hands.py rightclick X Y
    hands.py move X Y
    hands.py drag X Y X2 Y2     press, go there in steps, let go. AQ_BEFORE_DROP is how
                                long it stays there, AQ_KEY a key that is held from
                                halfway on
    hands.py key NAME           Escape, Return, Tab, ...
    hands.py type "some text"
    hands.py cmdtab             hold Alt, press Tab twice, let go
    hands.py chord Super space  hold all but the last, press that one, let go
    hands.py key F2 + type "a name" + key Return
                                one after the other with the same hands, because a
                                window notices when they are unplugged in between
    hands.py stay               plugged in and still until it is ended, beside all the
                                others. Real ones are always there. An app that is busy
                                doesn't notice at once that there are new ones, and
                                never hears of a click that came before that
"""
import os
import signal
import sys
import time

from gi.repository import Gio, GLib

KEYS = {"Escape": 0xff1b, "Return": 0xff0d, "Tab": 0xff09, "Alt": 0xffe9, "Super": 0xffeb,
        "Shift": 0xffe1, "Control": 0xffe3, "Left": 0xff51, "Up": 0xff52, "Right": 0xff53,
        "Down": 0xff54, "space": 0x20, "Print": 0xff61, "Delete": 0xffff, "End": 0xff57, "F2": 0xffbf, "F11": 0xffc8}
NAME = "org.gnome.Mutter.RemoteDesktop"
bus = Gio.bus_get_sync(Gio.BusType.SESSION)


def call(path, interface, method, args=None):
    return bus.call_sync(NAME, path, interface, method, args, None,
                         Gio.DBusCallFlags.NONE, 10000, None)


session = call("/org/gnome/Mutter/RemoteDesktop", NAME, "CreateSession").unpack()[0]


def do(method, signature=None, *values):
    args = GLib.Variant(signature, values) if signature else None
    call(session, NAME + ".Session", method, args)
    time.sleep(0.05)


def move(x, y):
    # There is no "go to" without a video stream, so go to a corner first and
    # count back from it. The bottom right one, because GNOME opens its overview
    # when the mouse touches the top left.
    width, height = (float(n) for n in os.environ["AQ_POINTS"].split("x"))
    do("NotifyPointerMotionRelative", "(dd)", 20000.0, 20000.0)
    if width > 2 * height:
        # The engine stops a jump at the edge of the screen it began on. Only a
        # small step over the edge gets to the next one.
        do("NotifyPointerMotionRelative", "(dd)", 100.0, 0.0)
        do("NotifyPointerMotionRelative", "(dd)", 20000.0, 20000.0)
    do("NotifyPointerMotionRelative", "(dd)", float(x) - width, float(y) - height)
    time.sleep(0.3)


def click(button):
    do("NotifyPointerButton", "(ib)", button, True)
    do("NotifyPointerButton", "(ib)", button, False)


def key(symbol, down):
    do("NotifyKeyboardKeysym", "(ub)", symbol, down)


def tap(symbol):
    key(symbol, True)
    key(symbol, False)


def named(name):        # "Return", or a letter
    return KEYS[name] if name in KEYS else ord(name)


def act(what, *rest):
    if what in ("click", "doubleclick", "rightclick", "move"):
        move(*rest[:2])
        if what != "move":
            click(0x111 if what == "rightclick" else 0x110)
        if what == "doubleclick":
            click(0x110)
    elif what == "drag":
        x, y, x2, y2 = (float(n) for n in rest)
        move(x, y)
        do("NotifyPointerButton", "(ib)", 0x110, True)
        held = KEYS.get(os.environ.get("AQ_KEY"))
        for step in range(12):
            if held and step == 6:
                key(held, True)
            do("NotifyPointerMotionRelative", "(dd)", (x2 - x) / 12, (y2 - y) / 12)
            time.sleep(0.04)
        time.sleep(float(os.environ.get("AQ_BEFORE_DROP", "0.5")))
        # No hand is ever quite still.
        do("NotifyPointerMotionRelative", "(dd)", 1.0, 0.0)
        do("NotifyPointerButton", "(ib)", 0x110, False)
        if held:
            time.sleep(0.5)
            key(held, False)
    elif what == "key":
        tap(KEYS[rest[0]])
    elif what == "type":
        for letter in rest[0]:
            tap(ord(letter))
    elif what == "cmdtab":
        key(KEYS["Alt"], True)
        tap(KEYS["Tab"])
        tap(KEYS["Tab"])
        key(KEYS["Alt"], False)
    elif what == "chord":
        for held in rest[:-1]:
            key(KEYS[held], True)
        tap(named(rest[-1]))
        for held in reversed(rest[:-1]):
            key(KEYS[held], False)
    elif what == "wheel":
        move(*rest[:2])
        for _ in range(int(rest[2])):
            do("NotifyPointerAxisDiscrete", "(ui)", 0, 1)
    elif what == "stay":
        signal.pause()
    else:
        sys.exit(f"hands.py does not know how to {what}")


do("Start")
# GNOME makes the pretend keyboard and mouse at their first touch, and that
# first touch gets lost. So spend it on something that does nothing.
time.sleep(0.3)
tap(KEYS["Shift"])
do("NotifyPointerMotionRelative", "(dd)", 1.0, 1.0)
time.sleep(0.7)
words = sys.argv[1:]
while "+" in words:
    act(*words[:words.index("+")])
    words = words[words.index("+") + 1:]
    time.sleep(1)
act(*words)
# AQ_HOLD keeps the pretend mouse and keyboard plugged in for longer. Pulling them
# out is not something that happens to a person right after a click.
time.sleep(float(os.environ.get("AQ_HOLD", "0.5")))
do("Stop")
