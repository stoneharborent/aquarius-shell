"""front.py: brings the newest window of an app to the front.

    front.py org.gnome.Ptyxis

A person clicks on its icon for that. An app that nobody has clicked on may open
a window, but only behind the one that is in use.

This says the few words of Wayland that it takes by itself: the image has no
library for that.
"""
import os
import socket
import struct
import sys

SEAT, WINDOWS = "wl_seat", "zwlr_foreign_toplevel_manager_v1"
line = socket.socket(socket.AF_UNIX)
line.settimeout(5)
line.connect(os.path.join(os.environ["XDG_RUNTIME_DIR"], os.environ["WAYLAND_DISPLAY"]))
heard, newest = b"", 1  # 1 is the desktop itself


def new():
    global newest
    newest += 1
    return newest


def number(value):
    return struct.pack("<I", value)


def text(words):
    raw = words.encode() + b"\0"
    return number(len(raw)) + raw + b"\0" * (-len(raw) % 4)


def read(body, at=0):
    """The text at that place."""
    size, = struct.unpack_from("<I", body, at)
    return body[at + 4:at + 3 + size].decode()


def tell(thing, what, *parts):
    body = b"".join(parts)
    line.sendall(struct.pack("<IHH", thing, what, 8 + len(body)) + body)


def answers():
    """Everything that it has to say by now, as (thing, what, body)."""
    global heard
    done = new()
    tell(1, 0, number(done))
    while True:
        while len(heard) < 8 or len(heard) < struct.unpack_from("<IHH", heard)[2]:
            heard += line.recv(65536)
        thing, what, size = struct.unpack_from("<IHH", heard)
        body, heard = heard[8:size], heard[size:]
        if thing == done:
            return
        yield thing, what, body


list_of_all = new()
tell(1, 1, number(list_of_all))
mine = {}
for thing, what, body in answers():
    if thing == list_of_all and what == 0 and (name := read(body, 4)) in (SEAT, WINDOWS):
        mine[name] = new()
        tell(list_of_all, 0, body[:4], text(name), number(1), number(mine[name]))
apps, titles = {}, {}
for thing, what, body in answers():
    if thing in apps and what in (0, 1):
        (titles, apps)[what][thing] = read(body)
    elif thing == mine[WINDOWS] and what == 0:
        apps[struct.unpack("<I", body)[0]] = ""
wanted = [window for window, app in apps.items() if app == sys.argv[1]]
if not wanted:
    sys.exit(f"No window of {sys.argv[1]}, only of {', '.join(sorted(set(apps.values()))) or 'nobody'}")
tell(wanted[-1], 4, number(mine[SEAT]))
list(answers())
print(f"In front: {titles.get(wanted[-1])}")
