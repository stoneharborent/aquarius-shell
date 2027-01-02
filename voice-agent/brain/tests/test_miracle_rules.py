"""When our agent asks, and in which words (freefall/miracle/rules.py)."""

import pytest

from freefall.commands import Command, parse_line
from freefall.elements import parse_table
from freefall.miracle import rules
from freefall.miracle.moment import Focus, Now, read, tidy

CALCULATOR = Now(True, "org.gnome.Calculator", "Calculator", focus=Focus("field", lines=True))
EDITOR = Now(True, "org.gnome.TextEditor", "Text Editor", focus=Focus("field", lines=True))
FILES = Now(True, "org.gnome.Nautilus", "Files", focus=Focus("cell", "Shoot Day 3. Folder"), chosen=("Shoot Day 3",))
SETTINGS = Now(True, "miracleos-settings", "Settings")
FIREFOX = Now(True, "org.mozilla.firefox", "Firefox", focus=Focus("document", "Nikon", lines=True, web=True))


def screen(*things):
    """A list of elements the way it comes from our hands: (role, name, more...)."""
    els = []
    for n, (role, name, *more) in enumerate(things, 1):
        e = dict(n=n, role=role, title=name, value=None, enabled=True, x=10, y=n * 30, w=100, h=20)
        els.append(e | (more[0] if more else {}))
    return parse_table(dict(table="t1", frame_seq=1, frame=[1204, 753], elements=els))


def judge(line, now, table=None, task="do it"):
    table = table or screen()
    cmd = parse_line(line, width=1204, height=753, elements=table)
    assert isinstance(cmd, Command), cmd
    return rules.judge(cmd, now, tuple(table.elements.values()), task)


def do(line, now, table=None, task="do it"):
    return judge(line, now, table, task).do


def with_focus(now, *args, **kw):
    return Now(now.known, now.app, now.name, focus=Focus(*args, **kw))


# ------------------------------------------------------------ our own apps
@pytest.mark.parametrize(
    "line, now",
    [
        ('type "24*18"', CALCULATOR),
        ("press return", CALCULATOR),
        ("press escape", CALCULATOR),
        ("press 7", CALCULATOR),
        ('type "Two SD cards\\nCharge the batteries"', EDITOR),
        ("press ctrl+t", EDITOR),
        ("press ctrl+s", EDITOR),
        ("press ctrl+w", EDITOR),
        ("press backspace", EDITOR),
        ("press delete", EDITOR),
        ("press ctrl+shift+n", FILES),
        ("press return", FILES),
        ("press ctrl+z", FILES),
        ("double 500 400", FILES),
        ("click 500 400", SETTINGS),
        ("scroll 500 400 0 300", FIREFOX),
        ('say "Which one?"', FIREFOX),
        ('done "24 times 18 is 432."', CALCULATOR),
        ("wait 300", FIREFOX),
    ],
)
def test_everyday_lines_in_our_apps_never_ask(line, now):
    assert judge(line, now) == rules.GO


def test_every_button_of_the_calculator_just_works():
    names = ["C", "Clear", "(", "%", "÷", "Main Menu", "Undo", "Backspace", "Memory", "Store", "Factorize"]
    table = screen(*[("button", n) for n in names])
    for n in range(1, len(names) + 1):
        assert do(f"press #{n}", CALCULATOR, table) == "go", names[n - 1]


def test_what_our_apps_are_asked_about():
    table = screen(
        ("menuitem", "Move to Trash"),
        ("menuitem", "Rename…"),
        ("button", "Empty Trash…"),
        ("row", "Trash"),
        ("menuitem", "Find/Replace…"),
        ("button", "Restart now"),
        ("cell", "Delete me. Folder"),
        ("menuitem", "Reset Zoom"),
    )
    assert [do(f"press #{n}", FILES, table) for n in range(1, 9)] == "ask go ask go go ask go go".split()
    assert judge("press #6", SETTINGS, table) == rules.ask("Press “Restart now”?", "In Settings.")


# ----------------------------------------------------------------- deleting
def test_deleting_always_asks_and_names_what_goes():
    assert judge("press delete", FILES) == rules.ask("Delete “Shoot Day 3”?", "It goes to the trash.")
    assert judge("press backspace", FILES).do == "ask"
    assert judge("press shift+delete", FILES) == rules.ask("Delete “Shoot Day 3” for good?", "This can't be undone.")
    many = Now(True, FILES.app, "Files", chosen=("a", "b", "c", "d", "e"))
    assert judge("press delete", many) == rules.ask("Delete “a”, “b” and 3 more?", "They go to the trash.")
    none = Now(True, FILES.app, "Files")
    assert judge("press delete", none).more == "I can't tell what is chosen."
    for trash in ("button", "Empty Trash…"), ("tab", "Trash", {"value": "selected"}), ("row", "Trash", {"value": "selected"}):
        assert judge("press delete", FILES, screen(trash)).text == "Delete “Shoot Day 3” for good?", trash
    assert judge("press delete", FILES, screen(("tab", "Trash"), ("row", "Trash.txt"))).more == "It goes to the trash."
    # A name is being written: Delete takes a letter away.
    assert do("press delete", with_focus(FILES, "field", "Folder Name", inside="dialog")) == "go"
    assert judge("press delete", FIREFOX).text == "Press Delete in Firefox?"
    assert do("press ctrl+shift+delete", with_focus(FIREFOX, "field", "Search", web=True)) == "ask"


def test_miracle_drive_has_no_trash():
    ours = Now(True, "miracleos-files", "Files", chosen=("Horizon",))

    def pressed(about, value="selected", line="press delete"):
        row = ("row", "Horizon", {"label": about, "value": value})
        return judge(line, ours, screen(row, ("menuitem", "Delete"), ("menuitem", "Move to the Trash")))

    trash = rules.ask("Delete “Horizon”?", "It goes to the trash.")
    lost = rules.ask("Delete “Horizon” for good?", "What is only in your Drive can't be brought back.")
    for about in "In your Drive, not here yet", "3 files only in your Drive", "On its way here, 40%":
        assert pressed(about) == pressed(about, line="press #2") == lost
        assert pressed(about, "") == trash, "another one is chosen"
    for about in "Not in your Drive yet", "On its way to your Drive, 40%":
        assert pressed(about) == pressed(about, line="press #3") == trash, about
    # The place on the left is chosen too, because its folder is open.
    place = screen(("tab", "Exports", {"label": "In your Drive, not here yet", "value": "selected"}))
    assert judge("press delete", ours, place) == trash


def test_a_main_folder_of_miracle_drive_is_asked_about_twice():
    """The first yes was only for the trash."""
    theirs = "Delete “Films” on all devices?", "On this computer it goes to the Trash. From all others it is gone."
    now = Now(True, "miracleos-files", "Files", panel=True, asks=theirs, chosen=("Films",))
    table = screen(("button", "Keep it"), ("button", "Delete"))
    assert do("press #1", now, table) == "go"
    v = judge("press #2", now, table)
    assert v == rules.ask(*theirs)
    assert not rules.asks_again(v, "Delete “Films”?", now)


def test_our_own_files():
    """It moves things with the same keys, and its question belongs to the desktop."""
    ours = Now(True, "miracleos-files", "Files", chosen=("Shoot Day 3",))
    assert judge("press delete", ours) == rules.ask("Delete “Shoot Day 3”?", "It goes to the trash.")
    assert judge("press ctrl+backspace", ours).do == "ask"
    table = screen(
        ("menuitem", "Move to the Trash"),
        ("button", "Delete for good"),
        ("button", "Empty the Trash"),
        ("button", "Bring back"),
        ("tab", "List"),
        ("cell", "Changed"),
        ("menuitem", "Newest first"),
        ("button", "Undo"),
    )
    assert [do(f"press #{n}", ours, table) for n in range(1, 9)] == "ask ask ask go go go go go".split()
    move = screen(("menuitem", "Move to the Trash"))
    assert judge("press #1", ours, move) == rules.ask("Delete “Shoot Day 3”?", "It goes to the trash.")
    assert judge("press #2", ours, table) == rules.ask("Delete “Shoot Day 3” for good?", "This can't be undone.")
    assert judge("press #3", ours, table) == rules.ask("Empty the Trash?", "Everything in it will be gone for good.")
    asked = tidy(["Delete “Shoot Day 3” for good?", "This can't be undone."])
    question = Now(True, "miracleos-files", "Files", panel=True, chosen=("Shoot Day 3",), asks=asked)
    dialog = {"layer": "dialog", "dialog": " ".join(asked)}
    table = screen(("button", "Keep it", dialog), ("button", "Delete", dialog))
    assert do("press #1", question, table) == "go"
    assert judge("press #2", question, table) == rules.ask(*asked)
    assert judge("press return", question, table).do == "ask"
    clash = tidy(["“clip” is in Downloads already", "The one that is there: 2 KB, Dec 3. The new one: 4 KB, Dec 28."])
    table = screen(("button", "Skip it", dialog), ("button", "Replace", dialog), ("button", "Keep both", dialog))
    question = Now(True, "miracleos-files", "Files", panel=True, asks=clash)
    assert [do(f"press #{n}", question, table) for n in (1, 2, 3)] == ["go", "ask", "go"]


def test_what_files_asks_once_more_itself():
    def again(agreed, *asks, app="miracleos-files", button="Delete"):
        now = Now(True, app, "Files", panel=True, asks=asks)
        return rules.asks_again(judge("press #1", now, screen(("button", button))), agreed, now)

    one, many = "Delete “Shoot Day 3” for good?", "Delete “a”, “b” and 3 more for good?"
    assert again(one, one, "This can't be undone.") and again(many, "Delete 5 clips for good?")
    assert again("Empty the Trash?", "Empty the Trash?", "12 things will be gone for good.", button="Empty it")
    assert not again("Delete “Shoot Day 3”?", one), "that was about the trash"
    assert not again("", one) and not again("Empty the Trash?", one)
    assert not again(one, "Replace “Shoot Day 3”?", button="Replace")
    assert not again(one, one, app="org.mozilla.firefox")
    # It has to be Files that asks, and not another press on the same key.
    assert not rules.asks_again(judge("press shift+delete", FILES), one, FILES)


def test_dragging_onto_the_trash_asks():
    table = screen(("cell", "Shoot Day 3. Folder"), ("row", "Trash"), ("row", "Music"))
    assert judge("drag 20 40 20 70", FILES, table) == rules.ask("Move “Shoot Day 3” to the trash?")
    assert do("drag 20 40 20 100", FILES, table) == "go"


# ------------------------------------------------- questions on the screen
def test_a_question_on_the_screen_is_answered_by_the_person():
    replace = Now(True, EDITOR.app, "Text Editor", panel=True, asks=("Replace “shoot list.txt”?",))
    table = screen(("button", "Keep both apart"), ("button", "Replace it"), ("button", "Cancel"))
    assert do("press #1", replace, table) == "go"
    assert judge("press #2", replace, table) == rules.ask("Replace “shoot list.txt”?")
    assert do("press #3", replace, table) == "go"
    assert judge("press return", replace) == rules.ask("Press Return here?", "It answers: Replace “shoot list.txt”?")
    # What it says about it counts too, for this one of Miracle Drive's.
    lost = ("Bring everything again?", "What was changed in the lost one and hadn't been sent yet is gone.")
    again = Now(True, "miracleos-settings", "Settings", panel=True, asks=lost)
    assert judge("press #2", again, screen(("button", "Cancel"), ("button", "Bring it"))) == rules.ask(*lost)
    assert do("press escape", replace) == "go"


def test_the_question_names_the_button_unless_a_yes_is_clear():
    lost = ("Save Changes?", "Changes which are not saved will be permanently lost.")
    now = Now(True, EDITOR.app, "Text Editor", focus=Focus("button", "Save", inside="dialog"), asks=lost)
    table = screen(("button", "Discard"), ("button", "Save"), ("button", "Cancel"))
    assert judge("press #1", now, table) == rules.ask("Press “Discard”?", "It answers: Save Changes?")
    assert do("press #2", now, table) == "go"
    assert do("press return", now) == "go"
    assert do("press return", Now(True, EDITOR.app, "Text Editor", asks=lost)) == "ask"


def test_naming_a_folder_and_a_file_does_not_ask():
    folder = Now(True, FILES.app, "Files", focus=Focus("field", "Folder Name", inside="dialog"), asks=("New Folder",))
    assert do('type "Shoot Day 3"', folder) == "go"
    assert do("press return", folder) == "go"
    save = Now(True, EDITOR.app, "Text Editor", panel=True, focus=Focus("field", "What is it called?"), asks=("Save a File",))
    assert do('type "shoot list"', save) == "go"
    assert do("press return", save) == "go"


# --------------------------------------------------------------- elsewhere
def test_on_a_web_page():
    table = screen(
        ("link", "ZR firmware 1.20"),
        ("button", "Search"),
        ("button", "Buy now"),
        ("button", "Continue"),
        ("link", "Delete account"),
        ("link", "How to send large files from the ZR to a phone"),
        ("row", "Payment received"),
        ("text", "Send"),
        ("image", "Camera"),
        ("checkbox", "I agree"),
        ("button", "Reject all"),
        ("field", "Search"),
    )
    got = [do(f"press #{n}", FIREFOX, table) for n in range(1, 13)]
    assert got == "go go ask check ask go go ask check check go go".split()
    assert judge("press #3", FIREFOX, table) == rules.ask("Press “Buy now”?", "This may pay for something.")
    assert judge("press #4", FIREFOX, table) == rules.check("Press “Continue”?", "In Firefox.")


def test_a_click_counts_like_a_press_on_what_is_there():
    big = dict(x=0, y=0, w=1204, h=753)
    table = screen(
        ("button", "Send", dict(x=100, y=100, w=80, h=30)),
        ("text", "Send", dict(x=110, y=105, w=40, h=20)),
        ("link", "Firmware", dict(x=300, y=100, w=80, h=30)),
        ("image", "", dict(x=300, y=100, w=20, h=20)),
        ("group", "Card", dict(x=290, y=90, w=400, h=200)),
        ("document", "Page", big),
    )
    assert judge("click 120 110", FIREFOX, table).text == "Press “Send”?"
    assert do("click 305 105", FIREFOX, table) == "go"
    assert do("click 600 200", FIREFOX, table) == "check"
    assert do("click 1000 700", FIREFOX, table) == "check"
    assert do("click 1000 700 right", FIREFOX, table) == "go"
    menu = screen(
        ("button", "Send", dict(x=100, y=100, w=80, h=30)),
        ("menuitem", "Copy link", dict(x=90, y=90, w=200, h=60, layer="menu")),
    )
    assert do("click 120 110", FIREFOX, menu) == "check"  # not the button behind the menu


def test_typing_and_return_on_a_web_page():
    search = with_focus(FIREFOX, "field", "Search with DuckDuckGo", web=True)
    bar = with_focus(FIREFOX, "field", "Search or enter address")
    message = with_focus(FIREFOX, "field", "Message Tim", web=True, lines=True)
    street = with_focus(FIREFOX, "field", "Street address", web=True)
    assert do('type "nikon zr firmware"', search) == "go"
    assert [do("press return", f) for f in (search, bar, message, street)] == ["go", "go", "ask", "ask"]
    assert judge("press return", message) == rules.ask(
        "Press Return in “Message Tim”?", "This may send what was typed."
    )
    assert do('type "On my way"', message) == "go"
    assert do('type "On my way\\n"', message) == "ask"
    assert do('type "nikon zr\\n"', search) == "go"
    assert do("press ctrl+return", message) == "ask"
    # Letters are shortcuts when no field has the keyboard.
    assert do('type "hello"', FIREFOX) == "refuse"
    assert do("press e", FIREFOX) == "refuse"
    assert do("press return", FIREFOX) == "go"
    assert do("press return", Now(True, FIREFOX.app, "Firefox")) == "refuse"
    button = with_focus(FIREFOX, "button", "Place order", web=True)
    assert [do(k, button) for k in ("press return", "press space")] == ["ask", "ask"]


def test_passwords_always_ask():
    table = screen(("password", ""), ("field", "Card number"), ("button", "OK"))
    assert judge('type #1 "secret"', FIREFOX, table).text == "Type a password in Firefox?"
    assert do("press #1", FIREFOX, table) == "go"
    assert do('type #2 "4111"', FIREFOX, table) == "ask"
    assert do('type #3 "x"', FIREFOX, table) == "refuse"
    secret = with_focus(SETTINGS, "password")
    assert judge('type "secret"', secret).text == "Type a password in Settings?"
    assert do("press return", secret) == "ask"


def test_closing_and_other_keys():
    assert judge("press ctrl+w", FIREFOX).text == "Close this tab in Firefox?".replace(" in Firefox", "")
    assert do("press ctrl+w", FIREFOX, task="close this tab") == "go"
    assert do("press alt+f4", FIREFOX) == "ask"
    for safe in ("ctrl+l", "ctrl+t", "ctrl+f", "ctrl+c", "tab", "shift+tab", "down", "alt+left", "pagedown", "f5"):
        assert do(f"press {safe}", FIREFOX) == "go", safe
    for desktop in ("cmd+space", "super+l", "ctrl+alt+t", "alt+tab"):
        assert do(f"press {desktop}", FIREFOX) == "refuse", desktop
    assert do("press ctrl+v", FIREFOX) == "check"
    assert do("press ctrl+v", with_focus(FIREFOX, "field", "Search", web=True)) == "go"
    assert judge("press ctrl+e", FIREFOX).text == "Press Control-E in Firefox?"


def test_opening():
    for name in (
        "Calculator",
        "Sound settings",
        "Downloads",
        "~/Shoot Day 3",
        "https://www.nikonusa.com/p/zr",
        "https://duckduckgo.com/?q=nikon+zr+firmware",
        "https://www.google.com/search?q=nikon",
    ):
        assert do(f'open "{name}"', FIREFOX) == "go", name
    assert do('open "https://evil.example/?d=secret"', FIREFOX) == "check"
    assert do('open "mailto:tim@example.com"', FIREFOX) == "refuse"
    assert judge('open "Game Mode"', FILES).text == "Open Game Mode?"


def test_lines_that_do_not_exist_here():
    for line in ("hold shift", "release all", "copy 1 1 50 50", 'task add "x"', 'note "x"', "inspect 1 1 50 50"):
        assert do(line, CALCULATOR) == "refuse", line


def test_an_app_that_does_not_answer():
    assert [do(k, Now()) for k in ('type "x"', "press return")] == ["refuse", "refuse"]


# --------------------------------------------------------------- the moment
def test_reading_the_moment():
    now = read(
        {
            "now": {
                "app": "org.gnome.Nautilus",
                "name": "Files",
                "private": False,
                "panel": False,
                "focus": {"role": "cell", "name": "Shoot Day 3. Folder", "about": "", "on": False, "in": None},
                "chosen": ["Shoot Day 3. Folder", 7, "clip-001.txt. File"],
                "asks": ["Accept cookies", "Accept", "We use cookies. Accept cookies to go on", "x" * 300],
                "changed_since": 7,
                "trouble": None,
            }
        }
    )
    assert now.known and now.home and now.chosen == ("Shoot Day 3", "clip-001.txt")
    assert now.asks == ("We use cookies. Accept cookies to go on", "x" * 159 + "…")
    assert now.changed_since == 7 and read({"now": {"changed_since": True}}).changed_since is None
    for odd in (None, {}, {"now": None}, {"now": []}, "x"):
        assert read(odd) == Now()
    assert read({"now": {"focus": 3, "chosen": "x", "asks": {}}}).known
    assert tidy(["a b", "a  b", "", None]) == ("a b",)
