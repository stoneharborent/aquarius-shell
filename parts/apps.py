"""What the agent can open: the apps, the pages of Settings, the folders.

    python3 -I apps.py            the list as JSON, for the program with the hands

The names are the ones a person reads on this computer. The agent can start
nothing that is not on this list.
"""
import json
import shutil

from gi.repository import Gio, GLib

SETTINGS = "miracleos-settings"
FILES = "miracleos-files"
# GNOME's own ones, which have the same names. Where ours is there, it is the one.
INSTEAD = {SETTINGS: "org.gnome.Settings", FILES: "org.gnome.Nautilus"}
# The pages of our Settings: `miracleos-desktop settings PAGE`.
PAGES = {
    "color": ("Color and look", ["appearance", "accent color", "wallpaper", "dark mode"]),
    "screen": ("Screen", ["display", "brightness"]),
    "sound": ("Sound", ["volume"]),
    "networks": ("Networks", ["wifi", "wi-fi", "network"]),
    "bluetooth": ("Bluetooth", []),
    "notices": ("Notifications", []),
    "projects": ("Projects and apps", ["default apps"]),
    "keys": ("Keyboard and trackpad", ["keyboard", "trackpad"]),
    "easier": ("Easier to use", ["accessibility"]),
    "you": ("You", ["account", "password"]),
    "battery": ("Battery", []),
    "computer": ("This computer", ["updates", "about this computer"]),
}
# Names from other computers, and from other parts of this one.
ALSO = {
    INSTEAD[FILES]: ["file manager", "finder"],
    FILES: ["file manager", "finder"],
    "org.gnome.TextEditor": ["text", "notepad", "textedit"],
    SETTINGS: ["system settings", "preferences"],
}
OPENS = {
    "x-scheme-handler/https": ["web", "browser", "web browser", "internet"],
    "x-scheme-handler/mailto": ["mail", "email"],
}
PLACES = {
    "Desktop": GLib.UserDirectory.DIRECTORY_DESKTOP,
    "Documents": GLib.UserDirectory.DIRECTORY_DOCUMENTS,
    "Downloads": GLib.UserDirectory.DIRECTORY_DOWNLOAD,
    "Music": GLib.UserDirectory.DIRECTORY_MUSIC,
    "Pictures": GLib.UserDirectory.DIRECTORY_PICTURES,
    "Videos": GLib.UserDirectory.DIRECTORY_VIDEOS,
}
# In a unit of its own: an app has to outlive whoever started it.
START = ["systemd-run", "--user", "--quiet", "--collect", "--scope", "--slice=app.slice"]


def plain_id(app):
    return (app.get_id() or "").removesuffix(".desktop")


def classes(app):
    """What the windows of this app can say they belong to."""
    own = app.get_startup_wm_class() if hasattr(app, "get_startup_wm_class") else None
    return list(dict.fromkeys(c for c in (plain_id(app), own) if c))


def everything():
    also = {key: list(words) for key, words in ALSO.items()}
    default = {}
    for kind, words in OPENS.items():
        if app := Gio.AppInfo.get_default_for_type(kind, False):
            default[kind] = app
            also.setdefault(plain_id(app), []).extend(words)
    shown = {plain_id(a): a for a in Gio.AppInfo.get_all() if a.should_show()}
    for ours, other in INSTEAD.items():
        if ours in shown:
            shown.pop(other, None)
    apps = [
        {"id": key, "name": app.get_display_name(), "classes": classes(app),
         "run": [*START, "gtk-launch", key], "also": also.get(key, [])}
        for key, app in sorted(shown.items(), key=lambda one: one[1].get_display_name().casefold())
    ]
    if SETTINGS in shown and shutil.which("miracleos-desktop"):
        apps += [
            {"id": SETTINGS, "name": f"{name} settings", "classes": [SETTINGS], "page": True,
             "run": ["miracleos-desktop", "settings", page], "also": [name, *words]}
            for page, (name, words) in PAGES.items()
        ]
    ways = {}
    folder = Gio.AppInfo.get_default_for_type("inode/directory", False)
    for name, app in (("folders", folder), ("links", default.get("x-scheme-handler/https"))):
        if app:
            ways[name] = {"classes": classes(app), "run": [*START, "gio", "open"]}
    places = {name: GLib.get_user_special_dir(which) for name, which in PLACES.items()}
    places["Home"] = GLib.get_home_dir()
    return {"apps": apps, **ways, "places": {name: path for name, path in places.items() if path}}


if __name__ == "__main__":
    print(json.dumps(everything(), indent=1, ensure_ascii=False))
