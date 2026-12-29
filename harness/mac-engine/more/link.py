#!/usr/bin/env python3
# link.py NAME: presses what is called that INSIDE the page that shows in our browser. NAME* is the beginning of it, A|B is
# one of the two, and "field" is the first field somebody can type in.
# link.py at NAME: writes down where it is, in points of the screen, after it has been scrolled into view. Then the pretend
# mouse can press it, and for the page that is a real person. "picture" is the first one that is larger than a button.
# In a window that is only a half, say AQ_SCALE=1 AQ_TOP=37 AQ_LEFT=-10: it counts from the window's shadow then.
# link.py ?: writes down what can be pressed in the page, and what its headings are.
import os
import sys
import time

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi

SHOWS = Atspi.StateType.SHOWING
WEB = (Atspi.Role.DOCUMENT_WEB, Atspi.Role.DOCUMENT_FRAME)
FIELDS = ("entry", "autocomplete", "search box", "combo box", "editable combo box", "password text")
count = 0


def say(*words):
    print(*words, file=sys.stderr)


def children(one):
    for at in range(min(one.get_child_count(), 400)):
        child = one.get_child_at_index(at)
        if child:
            yield child


def pages(one, deep=0):
    if one.get_role() in WEB:
        yield one
    elif deep < 30:
        for child in children(one):
            if child.get_state_set().contains(SHOWS):
                yield from pages(child, deep + 1)


def parts(one, deep=0):
    global count
    count += 1
    if count > 6000 or deep > 60:
        return
    yield one
    for child in children(one):
        yield from parts(child, deep + 1)


def is_it(name, role, wish):
    if wish == "field":
        return role in FIELDS
    if wish == "picture":
        return role in ("image", "graphic", "icon")
    return name.startswith(wish[:-1]) if wish.endswith("*") else name == wish


def box(one):
    r = one.get_extents(Atspi.CoordType.WINDOW)
    return r.x, r.y, r.width, r.height


where = sys.argv[1] == "at"
wish = sys.argv[2 if where else 1]
for tries in range(8):
    desk = Atspi.get_desktop(0)
    for app in children(desk):
        if app.get_name() not in ("Browse", "Firefox", "Mozilla Firefox"):
            continue
        for page in pages(app):
            count = 0
            for one in parts(page):
                try:
                    name, role = one.get_name() or "", one.get_role_name()
                    if wish == "?":
                        if name and (one.get_n_actions() > 0 or role == "heading") and role not in ("panel", "section", "static"):
                            say("   ", role, repr(name[:90]))
                    elif wish == "picture" and is_it(name, role, wish) and min(box(one)[2:]) < 200:
                        continue
                    elif any(is_it(name, role, part) for part in wish.split("|")) and (wish == "picture" or one.get_n_actions() > 0):
                        if where:
                            try:
                                one.scroll_to(Atspi.ScrollType.ANYWHERE)
                            except gi.repository.GLib.Error as problem:
                                say("  (can't scroll:", problem.message[:80], ")")
                            time.sleep(1.2)
                            x, y, width, height = box(one)
                            px, py, pwidth, pheight = box(page)
                            # The window fills the screen below the bar: 1204 points, 221 of them for the column.
                            scale = int(os.environ.get("AQ_SCALE", "2" if pwidth > 1300 else "1"))
                            say("  found in the page:", role, repr(name[:90]), (x, y, width, height), "the page:", (px, py, pwidth, pheight))
                            print(round((x + width / 2) / scale) + int(os.environ.get("AQ_LEFT", "0")), round((y + height / 2) / scale) + int(os.environ.get("AQ_TOP", "48")))
                        else:
                            say("  pressed in the page:", role, repr(name[:90]), one.do_action(0))
                        sys.exit(0)
                except gi.repository.GLib.Error as problem:
                    say("  (one part answered with", problem.message[:80], ")")
            if wish == "?":
                say("  page:", repr(page.get_name()), count, "parts")
    if wish == "?":
        sys.exit(0)
    time.sleep(1.5)
sys.exit(f"  nothing in the page is called {wish}")
