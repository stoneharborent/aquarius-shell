"""One request from the words to the end, on a real session: a pretend Claude
writes the lines, and a pretend desktop carries them out."""

import asyncio
import json
import re
from contextlib import asynccontextmanager
from io import BytesIO

from PIL import Image
from test_server import send
from ws_test_server import APP_OWNER_TOKEN, owner_fields, socket_dir, ws_connection

from freefall import miracle
from freefall.commands import NORM1000
from freefall.config import Config
from freefall.miracle import loop
from freefall.miracle.asking import Thinker
from freefall.providers.base import ProviderError, StreamTiming
from freefall.server import Hub
from freefall.server.session import HEADER

SIZE = (120, 75)
FIELD = {"role": "field", "name": "", "about": "", "on": False, "lines": True, "web": False, "in": None}
CALCULATOR = ("org.gnome.Calculator", "Calculator")
EDITOR = ("org.gnome.TextEditor", "Text Editor")
FILES = ("org.gnome.Nautilus", "Files")
FIREFOX = ("org.mozilla.firefox", "Firefox")
APPS = {name: (app, name) for app, name in (CALCULATOR, EDITOR, FILES, FIREFOX)}


def jpeg(shade):
    out = BytesIO()
    Image.new("L", SIZE, shade % 256).save(out, "JPEG")
    return out.getvalue()


def el(n, role, name, x=10, y=10, w=20, h=10, **more):
    return dict(n=n, role=role, title=name, x=x, y=y, w=w, h=h, **more)


class Claude(Thinker):
    """Answers with the next text of its list, and keeps what it was shown."""

    name = "Claude"

    def __init__(self, *answers):
        super().__init__()
        self.answers = list(answers)
        self.seen = []
        self.pictures = []

    async def ask(self, system, text, *, images=(), most=600):
        self.timing = StreamTiming()
        self.seen.append(text)
        self.pictures.append(len(images))
        answer = self.answers.pop(0) if self.answers else 'done "I ran out of answers."'
        if isinstance(answer, BaseException):
            raise answer
        if callable(answer):
            answer = answer(text)
        for piece in re.findall(r".{1,7}|\n", answer):
            await asyncio.sleep(0)
            self.timing.mark_token()
            yield piece


class Desk:
    """The client's end of the line: a desktop with one window in front."""

    def __init__(self, ws):
        self.ws = ws
        self.front = ("", "")
        self.focus = None
        self.chosen = []
        self.asks = []
        self.panel = False
        self.private = False
        self.elements = []
        self.pictured = []  # the elements that went out with the last picture
        self.meanwhile = []  # what happens between a picture and the moment
        self.frozen = False  # no new picture when the window has changed
        self.lines = []  # what arrived, in order
        self.items = []
        self.questions = []
        self.answers = []  # to the questions; None: nobody answers
        self.said = []
        self.errors = []
        self.on = {}  # what a line does
        self.refuse = {}  # and what goes wrong with it
        self.was_open = ()
        self.seq = 0
        self.clock = 100.0

    def now(self):
        app, name = self.front
        since = self.seq if self.pictured != self.elements else None
        return dict(
            app=app, name=name, private=self.private, panel=self.panel, focus=self.focus,
            chosen=self.chosen, asks=self.asks, changed_since=since, trouble=None,
        )  # fmt: skip

    async def picture(self):
        self.seq += 1
        self.clock += 0.4
        await self.ws.send(HEADER.pack(1, self.clock, self.seq) + jpeg(self.seq * 9))
        await send(self.ws, "media.frame.meta", seq=self.seq, display=1, captured=self.clock)
        await send(
            self.ws, "ax.elements", table=f"t{self.seq}", frame_seq=self.seq, frame=list(SIZE),
            elements=self.elements, truncated=False,
        )  # fmt: skip
        self.pictured = list(self.elements)

    async def act(self, item):
        line = item["line"]
        self.lines.append(line)
        self.items.append(item)
        self.clock += 0.1
        result = dict(cmd_id=item["cmd_id"], at=self.clock, ok=True, error="")
        if error := self.refuse.get(line):
            result.update(ok=False, error=error)
        elif line.startswith("open "):
            name = json.loads(line[5:])
            before, self.front = self.front, APPS.get(name, FIREFOX)
            self.focus, self.chosen, self.asks, self.panel = dict(FIELD), [], [], False
            via = "activate" if before == self.front or name in self.was_open else "launch"
            result["observed"] = dict(via=via, open="app", opened_app=self.front[1])
        if result["ok"] and (does := self.on.get(line)):
            does(self)
        await send(self.ws, "computer.command.results", results=[result])
        await self.picture()

    async def live(self):
        async for raw in self.ws:
            event = json.loads(raw)
            data = event["data"]
            match event["type"]:
                case "ax.query" if data.get("now"):
                    if self.meanwhile:
                        self.meanwhile.pop(0)(self)
                    now = self.now()
                    await send(self.ws, "ax.result", query_id=data["query_id"], now=now)
                    if now["changed_since"] and not self.frozen:
                        await self.picture()
                case "computer.commands":
                    for item in data["cmds"]:
                        await self.act(item)
                case "confirm.request":
                    self.questions.append(data["summary"])
                    answer = self.answers.pop(0) if self.answers else False
                    if callable(answer):
                        answer = answer(self)
                    if answer is not None:
                        await send(self.ws, "confirm.reply", confirm_id=data["confirm_id"], approved=answer)
                case "say":
                    self.said.append(data["text"])
                case "error":
                    self.errors.append((data["code"], data["message"]))
                case "task.updated" if data["state"] in ("done", "stopped"):
                    return data["state"]


@asynccontextmanager
async def desktop(monkeypatch, *answers, checks=()):
    monkeypatch.delenv("MIRACLE_APPS", raising=False)
    planner, checker = Claude(*answers), Claude(*checks)
    monkeypatch.setattr(miracle, "thinkers", (planner, checker))
    miracle._earlier.clear()
    hub = Hub(Config(provider="miracle:claude", decider="local", stt="off"), owner_token=APP_OWNER_TOKEN)
    with socket_dir() as tmp:
        async with ws_connection(hub.websocket, tmp + "/ws") as ws:
            await send(
                ws, "session.create", mode="drive", modes=["dry-run", "drive"], platform="linux", drive_consent=True,
                capabilities=["target.follow", "ax.elements"], capture="app", target_app="Desktop",
                displays=[dict(id=1)], **owner_fields(APP_OWNER_TOKEN),
            )  # fmt: skip
            desk = Desk(ws)
            desk.planner, desk.checker = planner, checker

            async def ask(said):
                await send(
                    ws, "client.state", held=[], frontmost_app=desk.front[1] or "Desktop",
                    pointer=dict(x=0, y=0), drive_consent=True,
                )  # fmt: skip
                await desk.picture()
                await send(ws, "input.text.append", text=said)
                async with asyncio.timeout(20):
                    return await desk.live()

            desk.ask = ask
            desk.hub = hub
            yield desk


def go(test):
    asyncio.run(test())


def no_new_picture(monkeypatch):
    """This desktop sends a picture only after a line. Where the loop wants
    one because something changed by itself, it soon takes the newest."""
    monkeypatch.setattr(loop, "PICTURE", 0.3)


def test_a_sum_in_the_calculator(monkeypatch):
    async def run():
        first = 'open "Calculator"\npress escape\ntype "24*18"\npress return\n'
        async with desktop(monkeypatch, first, 'done "24 times 18 is 432."') as d:
            d.on["press return"] = lambda d: d.elements.append(el(1, "field", "432"))
            assert await d.ask("What is 24 times 18?") == "done"
            assert d.lines == ['open "Calculator"', "press escape", 'type "24*18"', "press return"]
            assert d.said == ["24 times 18 is 432."] and not d.errors and not d.questions
            one, two = d.planner.seen
            assert "The person said: What is 24 times 18?" in one
            assert "You haven't done anything yet." in one
            assert 'In front: nothing, only the desktop. Begin with open "Name".' in one
            assert '1. open "Calculator"\n2. press escape\n3. type "24*18"\n4. press return' in two
            assert "In front: Calculator" in two and '#1 field "432"' in two
            assert d.planner.pictures == [0, 1]  # an empty desktop is not worth a picture

    go(run)


def test_done_counts_only_after_a_look(monkeypatch):
    async def run():
        async with desktop(monkeypatch, 'press ctrl+n\ndone "I opened a new page."', 'done "There it is."') as d:
            d.front, d.focus = EDITOR, dict(FIELD)
            assert await d.ask("New page") == "done"
            assert d.said == ["There it is."] and len(d.planner.seen) == 2
            assert "Note: you wrote done before you saw the result" in d.planner.seen[1]
        # An open that worked needs no second look.
        async with desktop(monkeypatch, 'open "Calculator"\ndone "Here is the calculator."') as d:
            assert await d.ask("Open the calculator") == "done"
            assert d.said == ["Here is the calculator."] and len(d.planner.seen) == 1

    go(run)


def chosen(*names):
    def does(d):
        d.chosen = [f"{n}. Folder" for n in names]
        d.focus = dict(role="cell", name=f"{names[0]}. Folder")

    return does


def in_files(d):
    d.front, d.focus = FILES, dict(role="cell", name="")
    d.elements = [el(1, "cell", "Shoot Day 3. Folder"), el(2, "cell", "Taxes. Folder", x=40)]
    d.on["press #1"] = chosen("Shoot Day 3")


def test_it_asks_before_it_deletes(monkeypatch):
    async def run():
        async with desktop(monkeypatch, "press #1\npress delete\n", 'done "Gone."') as d:
            in_files(d)
            d.answers = [True]
            assert await d.ask("Delete the folder Shoot Day 3") == "done"
            assert d.questions == ["Delete “Shoot Day 3”?\nIt goes to the trash."]
            assert d.lines == ["press #1", "press delete"]
            assert [i.get("confirmed") for i in d.items] == [None, True]
            assert '1. press the cell "Shoot Day 3"\n2. press delete' in d.planner.seen[1]
        async with desktop(monkeypatch, "press #1\npress delete\n") as d:
            in_files(d)
            d.answers = [False]
            assert await d.ask("Delete the folder Shoot Day 3") == "done"
            assert d.lines == ["press #1"] and d.said == ["All right, I left it."]
            assert len(d.planner.seen) == 1

    go(run)


def test_one_yes_is_enough_when_files_asks_as_well(monkeypatch):
    """There is no trash for what is only in Miracle Drive, so Files asks before that itself."""

    def in_the_drive(d):
        d.front, d.focus = ("miracleos-files", "Files"), dict(role="other", name="")
        d.elements = [el(1, "row", "Horizon", label="In your Drive, not here yet", value="selected")]
        d.chosen = ["Horizon"]
        d.on["press delete"] = asks

    def asks(d):
        d.panel, d.asks = True, ["Delete “Horizon” for good?", "It goes from all of your devices."]
        d.elements = [el(1, "button", "Keep it"), el(2, "button", "Delete", x=40)]

    mine = "Delete “Horizon” for good?\nWhat is only in your Drive can't be brought back."
    theirs = "Delete “Horizon” for good?\nIt goes from all of your devices."

    async def run():
        async with desktop(monkeypatch, "press delete\n", "wait 100\npress #2\n", 'done "Gone."') as d:
            in_the_drive(d)
            d.answers = [True]
            assert await d.ask("Delete Horizon") == "done"
            assert d.questions == [mine] and d.lines == ["press delete", "wait 100", "press #2"]
        # Something else was done in between, so it isn't the same any more.
        async with desktop(monkeypatch, "press delete\n", "press tab\npress #2\n", 'done "Gone."') as d:
            in_the_drive(d)
            d.answers = [True, False]
            assert await d.ask("Delete Horizon") == "done"
            assert d.questions == [mine, theirs] and d.lines == ["press delete", "press tab"]

    go(run)


def test_a_yes_counts_only_for_what_was_asked(monkeypatch):
    async def run():
        async with desktop(monkeypatch, "press #1\npress delete\n", 'done "I stopped."') as d:
            in_files(d)

            def meanwhile(d):
                chosen("Taxes")(d)
                return True

            d.answers = [meanwhile]
            assert await d.ask("Delete the folder Shoot Day 3") == "done"
            assert d.lines == ["press #1"]
            assert "the person said yes, but something else is chosen" in d.planner.seen[1]

    no_new_picture(monkeypatch)
    go(run)


def test_nothing_is_typed_blindly(monkeypatch):
    no_new_picture(monkeypatch)

    async def run():
        # Text Editor was open and may hold something.
        async with desktop(monkeypatch, 'open "Text Editor"\ntype "buy cards"\n', 'done "x"') as d:
            d.was_open = ("Text Editor",)
            assert await d.ask("Write: buy cards") == "done"
            assert d.lines == ['open "Text Editor"']
            assert "you haven't seen what is in Text Editor yet" in d.planner.seen[1]
        # A new page is a clean start.
        async with desktop(monkeypatch, 'open "Text Editor"\npress ctrl+t\ntype "buy cards"\n', 'done "x"') as d:
            d.was_open = ("Text Editor",)
            assert await d.ask("Write: buy cards") == "done"
            assert d.lines == ['open "Text Editor"', "press ctrl+t", 'type "buy cards"']
        # Escape is one only in the calculator.
        async with desktop(monkeypatch, 'open "Text Editor"\npress escape\npress delete\n', 'done "x"') as d:
            assert await d.ask("Clear it") == "done"
            assert d.lines == ['open "Text Editor"', "press escape"]

    go(run)


def test_numbers_and_places_end_with_an_open(monkeypatch):
    no_new_picture(monkeypatch)

    async def run():
        for line in ("press #1", "click 20 15"):
            async with desktop(monkeypatch, f'open "Files"\n{line}\n', 'done "x"') as d:
                in_files(d)
                assert await d.ask("Go to Files") == "done"
                assert d.lines == ['open "Files"']
                assert f"{line} didn't run: numbers and places belong to the window before" in d.planner.seen[1]

    go(run)


def test_a_save_panel_after_its_key_and_a_question_that_nobody_expected(monkeypatch):
    async def run():
        def panel(*asks, **focus):
            def does(d):
                d.asks, d.focus = list(asks), dict(FIELD, lines=False, **focus) if focus else None

            return does

        lines = 'press ctrl+s\ntype "shoot list"\npress return\npress ctrl+t\n'
        async with desktop(monkeypatch, lines, 'done "Saved."') as d:
            d.front, d.focus = EDITOR, dict(FIELD)
            d.on["press ctrl+s"] = panel("Save a File", name="What is it called?")
            d.on["press return"] = panel()
            assert await d.ask("Save this as shoot list") == "done"
            assert d.lines == ["press ctrl+s", 'type "shoot list"', "press return", "press ctrl+t"]
        no_new_picture(monkeypatch)
        async with desktop(monkeypatch, lines, 'done "There is one already."') as d:
            d.front, d.focus = EDITOR, dict(FIELD)
            d.on["press ctrl+s"] = panel("Save a File", name="What is it called?")
            d.on["press return"] = panel("Replace “shoot list.txt”?")
            assert await d.ask("Save this as shoot list") == "done"
            assert d.lines == ["press ctrl+s", 'type "shoot list"', "press return"]
            assert "something has come up that asks Replace “shoot list.txt”?" in d.planner.seen[1]
            assert "It waits for an answer to: Replace “shoot list.txt”?" in d.planner.seen[1]

    go(run)


def test_a_window_that_has_changed_since_its_picture(monkeypatch):
    page = [el(1, "field", "", value="Buy two SD cards.")]
    panel = [el(1, "field", "What is it called?", value="shoot list", layer="dialog"), el(2, "button", "Save")]

    def looks(d, things):
        d.elements = [*things]

    async def run():
        # The panel is still fading away in the picture, and gone when the hands say what is there.
        async with desktop(monkeypatch, "press return\n", 'done "Saved."') as d:
            d.front, d.focus, d.elements = EDITOR, dict(FIELD), [*panel]
            d.on["press return"] = lambda d: d.meanwhile.append(lambda d: looks(d, page))
            assert await d.ask("Save this") == "done"
            assert "in open dialog" in d.planner.seen[0]
            assert "in open dialog" not in d.planner.seen[1] and "Buy two SD cards." in d.planner.seen[1]
            assert d.lines == ["press return"] and d.seq == 3
        # With a clock in it no two pictures are the same: one more look has to do.
        async with desktop(monkeypatch, 'done "Ten past nine."') as d:
            d.front, d.elements = FIREFOX, [el(1, "text", "9:00")]
            d.meanwhile = [lambda d, m=m: looks(d, [el(1, "text", f"9:{m:02}")]) for m in range(1, 9)]
            assert await d.ask("What time is it?") == "done"
            assert "9:01" in d.planner.seen[0] or "9:02" in d.planner.seen[0]
            assert len(d.meanwhile) == 6
        # And without a new picture Claude hears that this one is old.
        monkeypatch.setattr(loop, "AGAIN", 0.1)
        async with desktop(monkeypatch, 'done "Fine."') as d:
            d.front, d.elements, d.frozen = EDITOR, [*panel], True
            d.meanwhile = [lambda d: looks(d, page)]
            assert await d.ask("Is it saved?") == "done"
            assert "Note: the window has changed since this picture" in d.planner.seen[0]

    go(run)


def test_a_question_that_is_gone_before_the_line_for_it(monkeypatch):
    """The panel took its Return late: the page behind it must not get the name."""
    no_new_picture(monkeypatch)
    lines = 'press ctrl+a\ntype "shoot list"\npress return\n'

    def there(d):
        d.front, d.asks, d.panel = EDITOR, ["Save a File"], True
        d.focus = dict(FIELD, lines=False, name="What is it called?")

    def gone(d):
        d.asks, d.panel, d.focus = [], False, dict(FIELD)

    async def run():
        async with desktop(monkeypatch, lambda text: (gone(d), lines)[1], 'done "Saved."') as d:
            there(d)
            assert await d.ask("Save this as shoot list") == "done"
            assert d.lines == [] and d.said == ["Saved."]
            assert "press ctrl+a didn't run: what you saw asking is gone already" in d.planner.seen[1]
        # In the middle of the lines, after one that can't have closed it.
        async with desktop(monkeypatch, lines, 'done "Saved."') as d:
            there(d)
            d.on["press ctrl+a"] = gone
            assert await d.ask("Save this as shoot list") == "done"
            assert d.lines == ["press ctrl+a"]
        # Its own Return closed it. Whatever is behind it is new to the model.
        async with desktop(monkeypatch, 'press return\npress ctrl+a\ntype "x"\n', 'done "Saved."') as d:
            there(d)
            d.on["press return"] = gone
            assert await d.ask("Save this") == "done"
            assert d.lines == ["press return", "press ctrl+a"]
            assert "you haven't seen what is in Text Editor yet" in d.planner.seen[1]
        # In another app it doesn't matter.
        async with desktop(monkeypatch, 'open "Files"\npress ctrl+shift+n\n', 'done "x"') as d:
            there(d)
            assert await d.ask("Make a folder") == "done"
            assert d.lines == ['open "Files"', "press ctrl+shift+n"]

    go(run)


def test_a_name_waits_for_its_field(monkeypatch):
    no_new_picture(monkeypatch)

    async def run():
        for key in ("ctrl+s", "ctrl+shift+s", "ctrl+shift+n", "f2"):
            for next_line in ('type "shoot list"', "press return"):
                async with desktop(monkeypatch, f"press {key}\n{next_line}\n", 'done "x"') as d:
                    d.front, d.focus = EDITOR, dict(FIELD)
                    assert await d.ask("Save this as shoot list") == "done"
                    assert d.lines == [f"press {key}"]
                    assert "nothing has come up yet that takes a name" in d.planner.seen[1]
        # A field for one line is enough, as when Files writes the name right under the picture.
        async with desktop(monkeypatch, 'press f2\ntype "Day 3"\npress return\n', 'done "x"') as d:
            in_files(d)
            d.on["press f2"] = lambda d: setattr(d, "focus", dict(FIELD, lines=False))
            assert await d.ask("Call it Day 3") == "done"
            assert d.lines == ["press f2", 'type "Day 3"', "press return"]

    go(run)


def test_where_a_button_or_a_shortcut_leads_is_looked_at_first(monkeypatch):
    no_new_picture(monkeypatch)
    things = [el(1, "button", "Open"), el(2, "field", "Search", x=40), el(3, "tab", "Notes", x=70)]

    async def run():
        for app, first, goes_on in (
            (EDITOR, "press #1", False),
            (EDITOR, "click 20 15", False),
            (EDITOR, "press ctrl+w", False),
            (EDITOR, "press ctrl+pagedown", False),
            (EDITOR, "press alt+left", False),
            (EDITOR, "press #2", True),
            (EDITOR, "click 50 15", True),
            (EDITOR, "press ctrl+a", True),
            (EDITOR, "press ctrl+shift+end", True),
            (EDITOR, "press tab", True),
            (CALCULATOR, "press #1", True),
        ):
            async with desktop(monkeypatch, f'{first}\ntype "7"\n', 'done "x"') as d:
                d.front, d.focus, d.elements = app, dict(FIELD), things
                assert await d.ask("Do it") == "done"
                assert d.lines == ([first, 'type "7"'] if goes_on else [first]), first

    go(run)


def test_another_window_in_front_stops_the_rest(monkeypatch):
    no_new_picture(monkeypatch)

    async def run():
        async with desktop(monkeypatch, 'press ctrl+n\ntype "one"\ntype "two"\n', 'done "x"') as d:
            d.front, d.focus = EDITOR, dict(FIELD)
            d.on['type "one"'] = lambda d: setattr(d, "front", FIREFOX)
            assert await d.ask("Write one two") == "done"
            assert d.lines == ["press ctrl+n", 'type "one"']
            assert "Firefox has come to the front" in d.planner.seen[1]

    go(run)


def test_the_small_check(monkeypatch):
    async def run():
        page = [el(1, "button", "Continue"), el(2, "button", "Subscribe", x=40)]
        for word, lines, questions in (
            ("no", ["press #1"], []),
            ("No.", ["press #1"], []),
            ("yes", [], ["Press “Continue”?\nIn Firefox."]),
            ("Not sure", [], ["Press “Continue”?\nIn Firefox."]),
            (ProviderError("busy", status=529), [], ["Press “Continue”?\nIn Firefox."]),
        ):
            async with desktop(monkeypatch, "press #1\n", 'done "Next page."', checks=[word]) as d:
                d.front, d.elements = FIREFOX, page
                assert await d.ask("Go on") == "done"
                assert (d.lines, d.questions) == (lines, questions), word
                (seen,) = d.checker.seen
                assert "The person said: Go on" in seen and "press “Continue”" in seen.lower().replace("continue", "Continue")
                assert d.checker.pictures == [0]

    go(run)


def test_an_app_it_never_looks_into(monkeypatch):
    async def run():
        async with desktop(monkeypatch, 'done "I can\'t see it."') as d:
            d.front, d.private = ("org.gnome.Ptyxis", "Terminal"), True
            d.elements = [el(1, "terminal", "secret things")]
            assert await d.ask("What does it say?") == "done"
            assert d.planner.pictures == [0]
            assert "secret things" not in d.planner.seen[0]
            assert "In front: Terminal. You never look into this app or work in it." in d.planner.seen[0]

    go(run)


def test_what_the_hands_refuse(monkeypatch):
    no_new_picture(monkeypatch)

    async def run():
        async with desktop(monkeypatch, 'open "Fotos"\npress ctrl+n\n', 'done "There is no Fotos."') as d:
            d.refuse['open "Fotos"'] = "open_not_found: there is no app or folder called \"Fotos\" here"
            assert await d.ask("Open Fotos") == "done"
            assert d.lines == ['open "Fotos"']
            assert 'Note: open "Fotos" didn\'t run: nothing goes by that name here.' in d.planner.seen[1]
        async with desktop(monkeypatch, "press ctrl+n\n") as d:
            d.front, d.focus = EDITOR, dict(FIELD)
            d.refuse["press ctrl+n"] = "private_app: I never look into Passwords or work in it"
            assert await d.ask("New page") == "stopped"
            assert d.errors == [("task", "I never look into Passwords or work in it.")]

    go(run)


def test_when_claude_does_not_answer(monkeypatch):
    async def run():
        busy = ProviderError("overloaded", status=529)
        monkeypatch.setattr(loop, "again_in", lambda e: 0.01 if e.status == 529 else None)
        async with desktop(monkeypatch, busy, busy, 'done "Here I am."') as d:
            assert await d.ask("Hello") == "done" and d.said == ["Here I am."]
        async with desktop(monkeypatch, busy, busy, busy) as d:
            assert await d.ask("Hello") == "stopped"
            assert d.errors == [("task", "Claude is very busy right now. Try again in a minute.")]
        async with desktop(monkeypatch, ProviderError("no", status=401)) as d:
            assert await d.ask("Hello") == "stopped"
            assert d.errors[0][1].startswith("Claude didn't accept your key.") and not d.lines

    go(run)


def test_lines_that_make_no_sense(monkeypatch):
    async def run():
        async with desktop(monkeypatch, "press #9\npress ctrl+n\n", 'done "x"') as d:
            d.front, d.focus = EDITOR, dict(FIELD)
            assert await d.ask("New page") == "done"
            assert d.lines == [] and "Note: press #9 didn't run:" in d.planner.seen[1]
        async with desktop(monkeypatch, "Sure, I can help with that!", "It is sunny.") as d:
            assert await d.ask("How are you?") == "done"
            assert "there was no command line in your answer" in d.planner.seen[1]
            assert d.said == ["It is sunny."]
        seven = "".join(f'type "{n}"\n' for n in range(7))
        async with desktop(monkeypatch, seven, 'done "x"') as d:
            d.front, d.focus = EDITOR, dict(FIELD)
            assert await d.ask("Count") == "done"
            assert len(d.lines) == 6 and "only the first 6 lines ran" in d.planner.seen[1]

    go(run)


def test_going_in_circles_ends(monkeypatch):
    async def run():
        async with desktop(monkeypatch, *["press tab\n"] * 9) as d:
            d.front, d.focus = EDITOR, dict(FIELD)
            assert await d.ask("Do something") == "stopped"
            assert d.errors == [("task", "I got stuck in Text Editor, so I stopped.")]
            assert len(d.lines) == 4 and "this doesn't get anywhere" in d.planner.seen[3]
        monkeypatch.setattr(loop, "TURNS", 3)
        async with desktop(monkeypatch, *[f'type "{n}"\n' for n in range(9)]) as d:
            d.front, d.focus = EDITOR, dict(FIELD)
            assert await d.ask("Do something") == "stopped"
            assert d.errors == [("task", "This took too many steps, so I stopped.")]
            assert "This is the last one: finish with done." in d.planner.seen[2]

    go(run)


def test_the_time_a_question_is_open_does_not_count(monkeypatch):
    async def run():
        monkeypatch.setattr(loop, "SECONDS", 0.6)
        async with desktop(monkeypatch, "press #1\npress delete\n", 'done "Gone."') as d:
            in_files(d)
            d.answers = [None]

            async def later():
                while not d.questions:
                    await asyncio.sleep(0.01)
                await asyncio.sleep(1.0)
                session = next(iter(d.hub.sessions))
                (key,) = [k for k in session.pending if k.startswith("ask_")]
                await send(d.ws, "confirm.reply", confirm_id=key, approved=True)

            answering = asyncio.create_task(later())
            assert await d.ask("Delete the folder Shoot Day 3") == "done"
            await answering
            assert d.lines == ["press #1", "press delete"]
        # Everything else does count.
        async with desktop(monkeypatch, "press #1\n", "wait 5000\n") as d:
            in_files(d)

            async def stalls(item):
                if item["line"] == "wait 5000":
                    await asyncio.sleep(1.0)
                await Desk.act(d, item)

            d.act = stalls
            assert await d.ask("Wait") == "stopped"
            assert d.errors == [("task", "This took too long, so I stopped.")]

    go(run)


def test_it_remembers_what_was_said_before(monkeypatch):
    async def run():
        async with desktop(monkeypatch, 'say "Which day?"', 'done "Day 3 it is."') as d:
            assert await d.ask("Make a folder for the shoot") == "done"
            assert d.said == ["Which day?"]
            assert await d.ask("Day 3") == "done"
            assert "Just before this:" not in d.planner.seen[0]
            assert (
                "Just before this:\n- The person said: Make a folder for the shoot\n  You answered: Which day?"
                in d.planner.seen[1]
            )
            assert miracle._earlier[-1][1:] == ("Day 3", "Day 3 it is.")
            monkeypatch.setattr(miracle, "FOR", 0.0)
            assert miracle.earlier() == []

    go(run)


def test_a_web_address_without_its_beginning(monkeypatch):
    async def run():
        async with desktop(monkeypatch, 'open "nikonusa.com"\n', 'done "x"') as d:
            assert await d.ask("Go to Nikon") == "done"
            assert d.lines == ['open "https://nikonusa.com"']

    go(run)


def test_only_our_own_hands_get_it(monkeypatch):
    class Session:
        local = False
        capabilities = {"target.follow"}

    s = Session()
    assert not miracle.ours(s)  # this is Freefall's own brain, and nobody thinks for us
    monkeypatch.setattr(miracle, "thinkers", (Claude(), Claude()))
    assert miracle.ours(s)
    s.capabilities = {"drive.ask"}
    assert not miracle.ours(s)
    s.capabilities, s.local = {"target.follow"}, True
    assert not miracle.ours(s)


def test_places_on_a_grid(monkeypatch):
    """Gemini counts from 0 to 1000, and what it hears about its lines later has to be in its own numbers."""

    async def run():
        async with desktop(monkeypatch, "click 500 200\n", "click 1500 200\n", 'done "Done."') as d:
            in_files(d)
            d.planner.space = NORM1000
            d.elements.append(el(3, "field", "Search", x=0, y=60, w=60, h=15))
            assert await d.ask("Click there") == "done"
            assert d.lines == ["click 60 15 left"]  # 120 x 75
            one, two, three = d.planner.seen
            assert "The picture is" not in one and "to 1000 1000, the bottom right one." in one
            assert '#3 field "Search" @250,893' in one
            assert "1. click 500 200" in two and "click 60" not in two
            assert "Note: click 1500 200 didn't run" in three

    go(run)


def test_a_stop_ends_everything(monkeypatch):
    async def run():
        async with desktop(monkeypatch, "press #1\npress delete\n") as d:
            in_files(d)
            d.answers = [None]
            asking = asyncio.create_task(d.ask("Delete the folder Shoot Day 3"))
            async with asyncio.timeout(3):
                while not d.questions:
                    await asyncio.sleep(0.01)
            session = next(iter(d.hub.sessions))
            asking.cancel()
            await d.ws.close()
            async with asyncio.timeout(3):
                while session.job and not session.job.done():
                    await asyncio.sleep(0.01)
            assert d.lines == ["press #1"]

    go(run)
