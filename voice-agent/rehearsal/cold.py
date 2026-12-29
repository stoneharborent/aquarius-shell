"""cold.py: when Browse's window is there, and whether it is in front.

    cold.py watch            every change in the list of windows, with the time, until it is stopped
    cold.py start SECONDS    starts Browse the way the agent does, but without the agent, and waits for its window
    cold.py state            the list of windows now
"""
import json, subprocess, sys, time
from gi.repository import Gio, GLib

bus = Gio.bus_get_sync(Gio.BusType.SESSION)
OURS = "miracleos-browser"


def windows():
    said = bus.call_sync("org.gnome.Shell", "/io/github/stoneharborent/Miracle/Pictures", "io.github.stoneharborent.Miracle.Pictures",
                         "Windows", None, None, Gio.DBusCallFlags.NONE, 20000, None).unpack()[0]
    return [(w["app"], w["title"], w["id"], w["width"], w["height"]) for w in json.loads(said)]


def now():
    return time.strftime("%H:%M:%S") + f"{time.time() % 1:.3f}"[1:]


what = sys.argv[1]
if what == "state":
    for w in windows():
        print("   ", w)
elif what == "watch":
    last = None
    while True:
        try:
            have = windows()
        except GLib.Error as e:
            have = [("?", e.message, 0, 0, 0)]
        if have != last:
            print(now(), " | ".join(f"{a} {t!r} {i} {w}x{h}" for a, t, i, w, h in have), flush=True)
            last = have
        time.sleep(0.05)
else:
    began = time.monotonic()
    subprocess.Popen(["systemd-run", "--user", "--quiet", "--collect", "--scope", "--slice=app.slice", "gtk-launch", OURS],
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    seen = None
    while time.monotonic() - began < float(sys.argv[2]):
        have = windows()
        if seen is None and any(w[0] == OURS for w in have):
            seen = time.monotonic() - began
        if have and have[0][0] == OURS:
            print(f"ok    alone  ({(time.monotonic() - began) * 1000:.0f} ms, listed after {seen * 1000:.0f} ms)")
            sys.exit(0)
        time.sleep(0.05)
    print(f"FAIL  alone  listed after {seen}, in front is {windows()[:1]}")
    sys.exit(1)
