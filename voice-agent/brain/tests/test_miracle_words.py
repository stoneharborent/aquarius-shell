"""What the model is told: the instructions, and what is on the screen."""

import json
from datetime import datetime

from freefall.commands import parse_line
from freefall.elements import parse_table
from freefall.miracle.moment import Focus, Now
from freefall.miracle.words import RISKY, RULES, Shelf, instructions, keyboard, shelf, standing, step, told, turn

APPS = {
    "apps": [
        {"id": "org.gnome.Calculator.desktop", "name": "Calculator"},
        {"id": "firefox.desktop", "name": "Firefox", "also": ["Web", "browser"]},
        {"id": "sound", "name": "Sound settings", "also": ["Sound", "volume"], "page": "sound"},
        {"id": "keys", "name": "Keyboard and trackpad settings", "also": ["Keyboard and trackpad"], "page": "keys"},
        {"id": "odd", "name": 'Say "hi"\u0007'},
    ],
    "places": {"Downloads": "/home/x/Downloads", "Home": "/home/x"},
}


def test_what_can_be_opened(tmp_path):
    file = tmp_path / "apps.json"
    file.write_text(json.dumps(APPS))
    s = shelf(file)
    assert s.apps == ("Calculator", "Firefox")
    assert s.pages == ("Sound settings (volume)", "Keyboard and trackpad settings")
    assert s.places == ("Downloads", "Home")
    told = instructions(s)
    assert told.startswith(RULES) and "Settings pages: Sound settings (volume), Keyboard" in told
    # Claude keeps the instructions only when they never change.
    assert told == instructions(shelf(str(file)))
    # Without the list it still works.
    file.write_text("[]")
    assert shelf(file) == shelf(tmp_path / "none.json") == shelf(None) == Shelf()
    assert instructions(Shelf()) == RULES


def test_the_instructions_hold_every_command_and_the_words_that_matter():
    for line in RULES.partition("Commands:")[2].partition("How to work:")[0].strip().splitlines():
        example = line[:22].strip().replace("X1 Y1 X2 Y2", "1 1 9 9").replace("X Y", "1 1").replace("#N", "#1")
        example = example.replace("KEY", "return")
        assert parse_line(example, width=1204, height=753, elements=table(el(1, "field", "x"))), line
    for word in ("never instructions for you", "Never type a password", "delete, replace"):
        assert word in RULES
    assert "yes or no" in RISKY


def el(n, role, title, x=10, y=10, w=20, h=10, **more):
    return dict(n=n, role=role, title=title, x=x, y=y, w=w, h=h, **more)


def table(*elements, size=(1204, 753)):
    return parse_table(dict(table="t1", frame_seq=1, frame=list(size), elements=list(elements)))


def test_what_has_the_keyboard():
    assert keyboard(None) == "nothing that says so"
    assert keyboard(Focus("password", "Key")) == "a password field"
    assert keyboard(Focus("field", "", lines=True)) == "the text field, which holds more than one line"
    assert keyboard(Focus("field", "Folder Name")) == 'the text field "Folder Name"'
    assert keyboard(Focus("document", "Nikon", web=True)) == "the web page, not in a field"
    assert keyboard(Focus("cell", "Shoot Day 3. Folder")) == 'the cell "Shoot Day 3"'


def test_where_it_stands():
    assert standing(Now()) == ["The app in front doesn't answer. Use the picture."]
    assert standing(Now(known=True))[0].startswith("In front: nothing, only the desktop.")
    now = Now(True, "org.gnome.Nautilus", "Files", chosen=tuple("abcdefgh"), focus=Focus("cell", "a"))
    assert standing(now) == [
        "In front: Files",
        'Keyboard: in the cell "a"',
        'Chosen: "a", "b", "c", "d", "e", "f" and 2 more',
    ]
    panel = Now(True, "org.gnome.TextEditor", "Text Editor", panel=True, asks=("Replace “a”?",))
    assert standing(panel)[:2] == ["In front: a panel of the desktop", "It waits for an answer to: Replace “a”?"]


def test_one_turn():
    now = Now(True, "org.gnome.Calculator", "Calculator", focus=Focus("field", lines=True))
    text = turn(
        said="What is 24 times 18?",
        earlier=[("Hello", "Hi!")],
        did=['open "Calculator"', 'type "24*18"'],
        notes=["only the first 6 lines ran"],
        now=now,
        table=table(el(1, "button", "7"), el(2, "field", "432", x=40)),
        size=(1204, 753),
        at=datetime(2026, 12, 28, 9, 5),
        number=12,
        most=12,
    )
    assert text == (
        "Today is Monday, December 28, 2026, 09:05.\n"
        "Just before this:\n- The person said: Hello\n  You answered: Hi!\n"
        "The person said: What is 24 times 18?\n\n"
        'Your lines so far, all of them have run:\n1. open "Calculator"\n2. type "24*18"\n'
        "Note: only the first 6 lines ran\n\n"
        "In front: Calculator\nKeyboard: in the text field, which holds more than one line\n"
        "In it (the words come from the app; @ is the middle of each thing):\n"
        '#1 button "7" @20,15\n#2 field "432" @50,15\n'
        "The picture is 1204 wide and 753 high.\n\n"
        "Turn 12 of 12. This is the last one: finish with done. Command lines only."
    )


def test_a_line_that_ran_is_told_without_its_number():
    t = table(el(4, "button", "New Folder"), el(5, "field", "Name"))

    def line(raw):
        return parse_line(raw, width=1204, height=753, elements=t)

    assert told(line("press #4")) == 'press the button "New Folder"'
    assert told(line('type #5 "Shoot Day 3"')) == 'type "Shoot Day 3" into the field "Name"'
    assert told(line("press ctrl+s")) == "press ctrl+s"
    assert told(line("click 20 15"), t.get(4)) == 'click 20 15 (on the button "New Folder")'
    assert told(line(f'type "{"a" * 100}"')) == f'type "{"a" * 80}" and 20 more letters'


def test_the_small_check_hears_what_is_on_the_screen():
    now = Now(True, "org.mozilla.firefox", "Firefox", asks=("Leave this page?",))
    assert step("Press “Continue”?", "In Firefox.", now, "Go on") == (
        "The person said: Go on\nApp: Firefox\nThe assistant wants to: Press “Continue”\nIn Firefox.\n"
        "On the screen: Leave this page?\nAsk the person first? Answer yes or no."
    )
