#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
"""screen.py WIDTH HEIGHT: a pretend screen, plugged in until this is stopped.

The other pretend screen belongs to the engine and can't be pulled out. This one
is what GNOME makes for somebody who looks at a computer from far away: it is
there while they look, and gone when they stop.
"""
import subprocess
import sys

from gi.repository import Gio, GLib

NAME = "org.gnome.Mutter.ScreenCast"
bus = Gio.bus_get_sync(Gio.BusType.SESSION)
loop = GLib.MainLoop()


def call(path, interface, method, args=None):
    return bus.call_sync(NAME, path, interface, method, args, None, Gio.DBusCallFlags.NONE, 10000, None)


def look(_bus, _sender, _path, _interface, _signal, args):
    width, height = sys.argv[1:3]
    subprocess.Popen(["gst-launch-1.0", "-q", "pipewiresrc", f"path={args.unpack()[0]}", "!",
                      f"video/x-raw,width={width},height={height},max-framerate=60/1", "!", "fakesink"])


session = call("/org/gnome/Mutter/ScreenCast", NAME, "CreateSession", GLib.Variant("(a{sv})", ({},))).unpack()[0]
stream = call(session, NAME + ".Session", "RecordVirtual",
              GLib.Variant("(a{sv})", ({"is-platform": GLib.Variant("b", True)},))).unpack()[0]
bus.signal_subscribe(NAME, NAME + ".Stream", "PipeWireStreamAdded", stream, None, Gio.DBusSignalFlags.NONE, look)
call(session, NAME + ".Session", "Start")
loop.run()
