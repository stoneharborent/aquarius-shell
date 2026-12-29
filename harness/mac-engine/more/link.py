#!/usr/bin/env python3
# link.py NAME: presses what is called that INSIDE the page that shows in our browser. NAME* is the beginning of it.
# link.py ?: writes down what can be pressed in the page, and what its headings are.
import sys
import time

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi

SHOWS = Atspi.StateType.SHOWING
WEB = (Atspi.Role.DOCUMENT_WEB, Atspi.Role.DOCUMENT_FRAME)
count = 0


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


wish = sys.argv[1]
for tries in range(6):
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
                            print("   ", role, repr(name[:90]))
                    elif (name.startswith(wish[:-1]) if wish.endswith("*") else name == wish) and one.get_n_actions() > 0:
                        print("  pressed in the page:", role, repr(name[:90]), one.do_action(0))
                        sys.exit(0)
                except gi.repository.GLib.Error as problem:
                    print("  (one part answered with", problem.message[:80], ")")
            if wish == "?":
                print("  page:", repr(page.get_name()), count, "parts")
    if wish == "?":
        sys.exit(0)
    time.sleep(1.5)
sys.exit(f"  nothing in the page is called {wish}")
