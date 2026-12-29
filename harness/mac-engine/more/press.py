#!/usr/bin/env python3
# press.py NAME: presses what is called that in our browser, the way a screen reader does. NAME* is the beginning of it.
# press.py ? [WORD]: writes down what everything in its windows is called.
import sys
import time

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi

SHOWS = Atspi.StateType.SHOWING


def parts(one, deep=0):
    yield one, deep
    if one.get_role() == Atspi.Role.DOCUMENT_WEB:
        return
    for at in range(min(one.get_child_count(), 200)):
        child = one.get_child_at_index(at)
        if child and child.get_state_set().contains(SHOWS):
            yield from parts(child, deep + 1)


def browser():
    desk = Atspi.get_desktop(0)
    apps = [desk.get_child_at_index(at) for at in range(desk.get_child_count())]
    print("  apps:", [app.get_name() for app in apps if app])
    return [app for app in apps if app and app.get_name() in ("Browse", "Firefox", "Mozilla Firefox")]


for tries in range(8):
    found = browser()
    if found:
        break
    time.sleep(1)
else:
    sys.exit("  it isn't there")
for app in found:
    windows = [app.get_child_at_index(at) for at in range(app.get_child_count())]
    for window in filter(None, windows):
        if sys.argv[1] == "?":
            print("  window:", window.get_role_name(), repr(window.get_name()))
        for one, deep in parts(window):
            name = one.get_name() or ""
            if sys.argv[1] == "?":
                if one.get_n_actions() > 0 and one.get_role_name() not in ("panel", "section"):
                    print("   ", one.get_role_name(), repr(name))
            elif (name.startswith(sys.argv[1][:-1]) if sys.argv[1].endswith("*") else name == sys.argv[1]) and one.get_n_actions() > 0:
                print("  pressed:", one.get_role_name(), repr(name), one.do_action(0))
                sys.exit(0)
if sys.argv[1] != "?":
    sys.exit(f"  nothing is called {sys.argv[1]}")
