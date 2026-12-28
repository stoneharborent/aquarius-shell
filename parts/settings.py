"""The two settings that the talk key needs, and how they were before.

    settings.py on | off | status

`before.json` beside the program remembers what was there, and `off` puts it
back. Shortcuts that were added since then stay.
"""
import json
import pathlib
import sys

from gi.repository import Gio

HERE = pathlib.Path(__file__).resolve().parent.parent
BEFORE = HERE / "before.json"
KEYS = "org.gnome.settings-daemon.plugins.media-keys"
PATH = "/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/miracle-agent/"
OURS = {"name": "Talk to Miracle", "command": str(HERE / "miracle"), "binding": "<Control><Super>m"}

keys = Gio.Settings.new(KEYS)
looks = Gio.Settings.new("org.gnome.desktop.interface")


def shortcut(path):
    return Gio.Settings.new_with_path(KEYS + ".custom-keybinding", path)


def own(settings, key):
    """What the person has set, or None while the default counts."""
    value = settings.get_user_value(key)
    return None if value is None else value.unpack()


def on():
    paths = keys.get_strv("custom-keybindings")
    for other in paths:
        taken = shortcut(other)
        if other != PATH and taken.get_string("binding").lower() == OURS["binding"].lower():
            sys.exit(f"Control-Command-M already does something here: {taken.get_string('name')}")
    # A second time it would only remember us.
    if not BEFORE.exists():
        BEFORE.write_text(json.dumps({
            "custom-keybindings": own(keys, "custom-keybindings"),
            "toolkit-accessibility": own(looks, "toolkit-accessibility"),
        }))
    mine = shortcut(PATH)
    for key, value in OURS.items():
        mine.set_string(key, value)
    if PATH not in paths:
        keys.set_strv("custom-keybindings", [*paths, PATH])
    looks.set_boolean("toolkit-accessibility", True)


def off():
    try:
        before = json.loads(BEFORE.read_text())
    except (OSError, ValueError):
        before = {}
    left = [path for path in keys.get_strv("custom-keybindings") if path != PATH]
    default = keys.get_default_value("custom-keybindings").unpack()
    if before.get("custom-keybindings") is None and left == default:
        keys.reset("custom-keybindings")
    else:
        keys.set_strv("custom-keybindings", left)
    mine = shortcut(PATH)
    for key in OURS:
        mine.reset(key)
    if before.get("toolkit-accessibility") is None:
        looks.reset("toolkit-accessibility")
    else:
        looks.set_boolean("toolkit-accessibility", before["toolkit-accessibility"])
    BEFORE.unlink(missing_ok=True)
    print("The shortcut is gone, and your settings are as they were.")


def status():
    mine = shortcut(PATH)
    set_up = PATH in keys.get_strv("custom-keybindings") and all(mine.get_string(k) == v for k, v in OURS.items())
    print("yes Control-Command-M talks to me" if set_up else "NO Control-Command-M doesn't talk to me")
    tells = looks.get_boolean("toolkit-accessibility")
    print("yes your apps tell me about their buttons" if tells else "NO your apps don't tell me about their buttons")


if __name__ == "__main__":
    {"on": on, "off": off, "status": status}[sys.argv[1]]()
    # Written before this ends, not some time after.
    Gio.Settings.sync()
