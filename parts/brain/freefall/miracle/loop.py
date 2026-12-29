"""Look, think, act, look again: how our agent gets one request done.

Freefall's own loop works on every computer, with every model and in three
ways of acting. This one knows the desktop it is on, and it asks the person at
other moments (rules.py). What it stands on is Freefall's: the reading of
command lines, the way to the client's hands, the pictures and the lists.
"""

from __future__ import annotations

import asyncio
import re
import time
import uuid
from collections.abc import Sequence
from contextlib import aclosing
from dataclasses import dataclass, field
from datetime import datetime

from ..brain.loop import NO_ACKNOWLEDGEMENT
from ..commands import ELEMENT_VERBS, Command, LineParser, Rejected, element_role, quote
from ..elements import ElementTable
from ..open_links import planner_link
from ..server.dispatch import WireSink
from ..server.session import log
from ..types import Frame
from . import rules, words
from .asking import Declined, Thinker, again_in
from .moment import Now, read

TURNS = 12
SECONDS = 120.0  # for one request; the time a question is open doesn't count
LINES = 6  # that do something, in one answer
TRIES = 3  # for one answer
STUCK = 3  # turns in a row without anything done, or with the same thing done
MOST_WAIT = 5000  # ms, for a `wait`
PICTURE = 10.0  # seconds until a picture has to be there
AGAIN = 3.0  # the same for one more, when the window has changed since the last
LIST = 1.0
MOMENT = 10.0  # the client gives a busy app five or so, and then says that it didn't answer
CHECK = 6.0
QUESTION = 60.0  # the client gives the person 55

# After these keys something comes up that wants a name. Until it is there,
# typed words would end up in whatever is behind it.
ASKS_A_NAME = {frozenset(k.split("+")) for k in ("control+s", "control+shift+s", "control+shift+n", "f2")}
# After these it is clear where typed words go, whatever was there before.
CLEAN_START = ASKS_A_NAME | {
    frozenset(k.split("+")) for k in ("control+t", "control+n", "control+l", "control+k", "control+f")
}
# With Control, these leave the keyboard where it is. Any other can lead away.
STAYS = frozenset("a b c i u v x y z left right up down home end delete forwarddelete return space".split())
ANSWERS = frozenset({"return", "space", "escape"})  # they can close what is asking
CALCULATOR = "org.gnome.Calculator"  # the one app that always starts empty, and Escape clears it
# Refusals before anything happened, in words that help the model go on.
NOTHING_DONE = {
    "stale_target": "the window changed before this line could run",
    "element_disabled": "that is switched off right now",
    "off_target_window": "that place doesn't belong to the window in front",
    "not_in_front": "another window has come to the front",
    "silent_app": "the app doesn't tell what is in its window right now. Go by the picture: click X Y or keys",
    "unread_window": "the app is too slow to tell what is in its window. Go by the picture: click X Y or keys",
    "press_refused": "the app didn't take the press. Try click X Y in the middle of it",
    "secure_field": "a password field may have the keyboard. Only the person types there",
    "open_failed": "it didn't show a window in time. Look whether it is there now",
    "open_not_found": "nothing goes by that name here. Take a name from the lists",
}
FAILS = 'If it can\'t be done, write done "..." and say what is in the way.'


class GaveUp(Exception):
    """It didn't work out. The words are for the person."""


@dataclass
class Turn:
    """One answer of the model, and what it was given to look at."""

    frame: Frame
    table: ElementTable | None
    now: Now
    front: str  # the app its next line expects
    asks: tuple[str, ...]  # the question on the screen that it knows of
    panel: bool  # and whether that is one of the desktop's own panels
    ran: list[str] = field(default_factory=list)
    lines: int = 0
    opened: str = ""  # what its last `open` brought to the front
    started: bool = False  # and whether that has just been started
    sure: bool = True  # it is clear where typed words go
    awaits: bool = False  # the last key brings something up on purpose
    names: bool = False  # and that wants a name
    answers: bool = False  # the last line can have closed what was asking
    stopped: bool = False  # the rest of the answer was left out

    @property
    def screen(self) -> tuple[dict, ...]:
        """What the model saw, as long as it is still in front."""
        return tuple(self.table.elements.values()) if self.table is not None and not self.opened else ()

    @property
    def only_opened(self) -> bool:
        return bool(self.ran) and all(line.startswith("open ") for line in self.ran)


class Run:
    def __init__(
        self,
        session,
        said: str,
        planner: Thinker,
        checker: Thinker,
        shelf: words.Shelf,
        earlier: Sequence[tuple[str, str]] = (),
    ):
        self.s = session
        self.said = said
        self.planner = planner
        self.checker = checker
        self.system = words.instructions(shelf)
        self.earlier = tuple(earlier)
        self.sink = WireSink(session, provider=session.cfg.provider)
        self.did: list[str] = []
        self.notes: list[str] = []
        self.idle = 0  # turns in a row in which nothing ran
        self.last: tuple = ()  # what the last turn did, and on which screen
        self.same = 0
        self.posted: tuple[int, float, float | None] | None = None  # the last thing done
        self.twice = False  # the last look needed a second picture
        self.agreed = ""  # the question that the person has said yes to with the last line
        self.limit: asyncio.Timeout | None = None

    async def go(self) -> str:
        """Do it. Returns the words for the person."""
        try:
            async with asyncio.timeout(SECONDS) as self.limit:
                for number in range(1, TURNS + 1):
                    if (answer := await self.turn(number)) is not None:
                        return answer
        except TimeoutError:
            raise GaveUp("This took too long, so I stopped.") from None
        raise GaveUp("This took too many steps, so I stopped.")

    # --------------------------------------------------------------- looking
    async def look(self) -> tuple[Frame, ElementTable | None, Now]:
        s = self.s
        if self.posted is None:
            frame = await s.ring.wait_first(PICTURE)
        else:
            seq, t, client_t = self.posted
            frame = await s.ring.wait_next_after(seq, t, PICTURE, client_t=client_t)
            if frame is None:
                frame = s.ring.newest()
                self.notes.append("the picture may be older than your last line")
        if frame is None:
            raise GaveUp("I can't see the screen, so I stopped.")
        now = await self.moment()
        old = now.changed_since
        self.twice = old is not None
        if old is not None:
            # The client answers when nothing moves any more. A question that the
            # picture still shows can be gone by then. Only one more look: a page
            # with a clock in it is never the same twice.
            if await s.ring.wait_for(lambda f: f.seq > old, AGAIN):
                now = await self.moment()
            else:
                self.notes.append("the window has changed since this picture")
        frame = s.ring.newest() or frame
        table = await s.elements.wait_for(frame.seq, frame.width, frame.height, LIST)
        return frame, table, now

    async def moment(self) -> Now:
        key = "now_" + uuid.uuid4().hex
        return read(await self.s.request(key, "ax.query", MOMENT, query_id=key, now=True))

    # -------------------------------------------------------------- one turn
    async def turn(self, number: int) -> str | None:
        """Words when the request is over, None when it goes on."""
        clock = time.monotonic()
        await self.s.label("Thinking")
        frame, table, now = await self.look()
        looked = time.monotonic()
        # There is nothing in a picture of the empty desktop.
        blank = now.known and (now.private or not now.app and not now.panel)
        text = words.turn(
            said=self.said,
            earlier=self.earlier,
            did=self.did,
            notes=self.notes,
            now=now,
            table=table,
            space=self.planner.space,
            size=None if blank else (frame.width, frame.height),
            at=datetime.now(),
            number=number,
            most=TURNS,
        )
        self.notes = []
        t = Turn(frame, table, now, now.app, now.asks, now.panel)
        lines: asyncio.Queue = asyncio.Queue()
        reader = asyncio.create_task(self.read(text, () if blank else (frame,), t, lines))
        prose: list[str] = []
        try:
            over = None
            while over is None and not t.stopped:
                match await lines.get():
                    case list() as prose:  # the end, with everything that was no command
                        break
                    case BaseException() as error:
                        raise error
                    case line:
                        over = await self.line(line, t)
        finally:
            reader.cancel()
            await asyncio.gather(reader, return_exceptions=True)
            self.report(number, looked - clock, t)
        if over is None and not t.lines and not self.notes:
            if prose and self.idle:
                return " ".join(prose)[:300]  # it only talks: then that is the answer
            self.notes.append('there was no command line in your answer. To tell the person something, write done "..."')
        if over is None:
            self.judge_progress(t)
        return over

    def report(self, number: int, looked: float, t: Turn) -> None:
        """Times and counts, never what was said or written."""
        timing = self.planner.timing
        first = f"{timing.first_token_at - timing.request_start:.2f}" if timing.first_token_at else "none"
        verbs = " ".join(line.split()[0] for line in t.ran) or "nothing"
        twice = "twice in " if self.twice else ""
        log(
            f"turn {number}: looked {twice}{looked:.2f} s, first words after {first} s, "
            f"{timing.input_tokens} tokens in ({self.planner.kept} kept), {timing.output_tokens} out, did {verbs}"
        )

    def judge_progress(self, t: Turn) -> None:
        """Going in circles is an end too, only not one the model sees."""
        self.idle = 0 if t.ran else self.idle + 1
        seen = tuple(t.table.lines()) if t.table is not None else ()
        this = (tuple(t.ran), tuple(words.standing(t.now)), seen)
        self.same = self.same + 1 if t.ran and this == self.last else 0
        self.last = this
        if self.idle > STUCK or self.same >= STUCK:
            raise GaveUp(f"I got stuck in {t.now.where}, so I stopped." if t.now.app else "I got stuck, so I stopped.")
        if self.idle == STUCK or self.same == STUCK - 1:
            self.notes.append(f"this doesn't get anywhere. Try another way. {FAILS}")

    async def read(self, text: str, images: tuple[Frame, ...], t: Turn, out: asyncio.Queue) -> None:
        """The model's answer line by line, each as soon as it is complete."""
        tries = 0
        while True:
            tries += 1
            parser = LineParser(
                width=t.frame.width, height=t.frame.height, space=self.planner.space, elements=t.table
            )
            came = False
            try:
                async with aclosing(self.planner.ask(self.system, text, images=images)) as pieces:
                    async for piece in pieces:
                        for line in parser.feed(piece):
                            came = True
                            out.put_nowait(line)
                # A line that was cut off could mean anything.
                for line in () if self.planner.timing.truncated else parser.flush():
                    out.put_nowait(line)
                break
            except Exception as error:
                if came and not isinstance(error, Declined):
                    log(f"the answer broke off: {error}")
                    break  # what came has run; the next turn goes on from there
                wait = again_in(error)
                if tries == TRIES or wait is None:
                    log(f"no answer: {error}")
                    out.put_nowait(GaveUp(self.planner.in_words(error)))
                    return
                await asyncio.sleep(wait * tries)
        out.put_nowait(list(parser.prose))

    # -------------------------------------------------------------- one line
    def leave(self, t: Turn, note: str, anew: bool = False) -> None:
        """The rest of the answer is left out, and the model hears why.
        `anew`: something has changed by itself, so only a picture from now on
        counts."""
        self.notes.append(note)
        t.stopped = True
        if anew:
            self.posted = (t.frame.seq, self.s.clock.now(), None)

    async def line(self, line: Command | Rejected, t: Turn) -> str | None:
        t.lines += 1
        if isinstance(line, Rejected):
            return self.leave(t, f"{line.raw[:80]} didn't run: {line.reason}")
        cmd = line
        self.s.serial += 1
        self.s.cmd_id = f"c_{self.s.serial:012d}"
        if cmd.verb == "say":
            return cmd.args["text"].strip() or "What do you mean?"
        if cmd.verb == "done":
            if t.ran and not t.only_opened:
                return self.leave(t, "you wrote done before you saw the result. Look now. If it is right, write only done")
            return cmd.args["text"].strip() or "Done."
        if cmd.verb == "wait":
            cmd.args["ms"] = min(cmd.args["ms"], MOST_WAIT)
            cmd.raw = f"wait {cmd.args['ms']}"
        elif len(t.ran) >= LINES:
            return self.leave(t, f"only the first {LINES} lines ran")
        elif cmd.verb == "open":
            if link := planner_link(cmd.args["text"], front=t.now.name):
                cmd.args["text"], cmd.raw = link, f"open {quote(link)}"
            verdict = rules.judge(cmd, t.now, (), self.said)
            if (over := await self.clear(cmd, verdict, None, t)) is not None or t.stopped:
                return over
        else:
            now = await self.moment()
            if why := self.surprise(cmd, now, t):
                return self.leave(t, why, anew=True)
            verdict = rules.judge(cmd, now, t.screen, self.said)
            if (over := await self.clear(cmd, verdict, now, t)) is not None or t.stopped:
                return over
        await self.do(cmd, t)
        return None

    def surprise(self, cmd: Command, now: Now, t: Turn) -> str | None:
        """Why this line can't have meant what is in front now."""
        if not now.known:
            return f"{cmd.as_written[:80]} didn't run: the app in front doesn't answer"
        if t.opened:
            if cmd.verb in ELEMENT_VERBS or "x" in cmd.args or "x1" in cmd.args:
                return f"{cmd.as_written[:80]} didn't run: numbers and places belong to the window before the open"
            if t.front == "":  # its first line after the open: this is what came to the front
                t.front = now.app
                t.sure = t.started and now.app == CALCULATOR
        if now.app != t.front:
            return f"{cmd.as_written[:80]} didn't run: {now.where} has come to the front"
        if (now.asks and now.asks != t.asks) or (now.panel and not t.panel):
            if not t.awaits:
                return f"{cmd.as_written[:80]} didn't run: something has come up that asks {' / '.join(now.asks)}".rstrip()
            t.asks = now.asks
        elif (t.asks and not now.asks) or (t.panel and not now.panel):
            # A slow app may take the answer from the turn before only now, and
            # what was meant for its question would hit the window behind.
            if not t.answers and cmd.verb not in ELEMENT_VERBS:
                return f"{cmd.as_written[:80]} didn't run: what you saw asking is gone already. Look at what is there now"
            t.asks, t.sure = (), False
        t.panel = now.panel
        if not types(cmd):
            return None
        if t.names and not takes_a_name(now):
            return f"{cmd.as_written[:80]} didn't run: nothing has come up yet that takes a name"
        if t.sure:
            return None
        return (
            f"{cmd.as_written[:80]} didn't run: you haven't seen what is in {now.where} yet. "
            "Look first, or begin with a key that gives you a clean start"
        )

    async def clear(self, cmd: Command, v: rules.Verdict, now: Now | None, t: Turn) -> str | None:
        """Whether the line may run. Asks the person where it has to."""
        agreed, self.agreed = self.agreed, ""
        if v.do == "refuse":
            return self.leave(t, f"{cmd.as_written[:80]} didn't run: {v.text}")
        if v.do == "go" or v.do == "check" and not await self.risky(v, now or t.now):
            return None
        if now is not None and rules.asks_again(v, agreed, now):
            return None
        begun = time.monotonic()
        if not await self.person_agrees(v):
            silent = time.monotonic() - begun > QUESTION - 8
            return "You didn't answer, so I left it." if silent else "All right, I left it."
        if now is not None and not (await self.moment()).same(now):
            why = "the person said yes, but something else is chosen or in front now, so the line didn't run"
            return self.leave(t, why, anew=True)
        cmd.args["confirmed"] = True
        self.agreed = v.text
        return None

    async def risky(self, v: rules.Verdict, now: Now) -> bool:
        """The small check. Whatever goes wrong with it means: ask."""
        try:
            async with asyncio.timeout(CHECK):
                text = words.step(v.text, v.more, now, self.said)
                async with aclosing(self.checker.ask(words.RISKY, text, most=20)) as pieces:
                    answer = "".join([p async for p in pieces])
        except Exception as error:
            log(f"no check: {type(error).__name__}: {error}")
            return True
        return re.match(r"\W*no\b", answer, re.I) is None

    async def person_agrees(self, v: rules.Verdict) -> bool:
        s = self.s
        clock = asyncio.get_running_loop().time
        key = "ask_" + uuid.uuid4().hex
        await s.label("Waiting for you")
        begun = clock()
        ends = self.limit.when() if self.limit else None
        if ends is not None:
            self.limit.reschedule(None)
        try:
            answer = await s.request(
                key,
                "confirm.request",
                QUESTION,
                confirm_id=key,
                cmd_id=s.cmd_id,
                summary=f"{v.text}\n{v.more}".strip(),
                countdown_s=int(QUESTION),
            )
        finally:
            if ends is not None:
                self.limit.reschedule(ends + clock() - begun)
        await s.label("Working")
        return answer is True

    async def do(self, cmd: Command, t: Turn) -> None:
        # What the model hears about it later, while the numbers still mean this.
        at = None
        if cmd.verb in ("click", "double"):
            hit = [e for e in rules.under(t.screen, cmd.args["x"], cmd.args["y"]) if element_role(e) != "document"]
            at = hit[0] if hit else None
        result = await self.sink.execute(cmd, t.frame)
        if result.error:
            return self.refused(cmd, result.error, t)
        t.ran.append(words.told(cmd, at))
        self.did.append(t.ran[-1])
        self.posted = (t.frame.seq, result.posted_t, result.posted_client_t)
        if cmd.verb == "wait":
            return
        t.awaits = t.names = t.answers = False
        if cmd.verb == "open":
            t.opened = result.opened_app or cmd.args["text"]
            t.started = result.via == "launch"
            t.front, t.sure = "", False
            t.asks, t.panel = (), False  # they stay with the app from before
        elif cmd.verb == "press":
            keys = frozenset(cmd.args["keys"])
            t.names = keys in ASKS_A_NAME
            t.answers = bool(keys & ANSWERS)
            if keys in CLEAN_START:
                t.sure = t.awaits = True
            elif keys == {"escape"} and t.front == CALCULATOR:
                t.sure = True
            elif "option" in keys or ("control" in keys and not keys - rules.MODIFIERS <= STAYS):
                t.sure = False
        elif cmd.verb in ("el_press", "click", "double"):
            t.answers = True
            on = cmd.args["element"] if cmd.verb == "el_press" else at
            if on and element_role(on) in rules.PRESSES and t.front != CALCULATOR:
                t.sure = False  # who knows where a button leads

    def refused(self, cmd: Command, error: str, t: Turn) -> None:
        kind, _, more = error.partition(":")
        if error == NO_ACKNOWLEDGEMENT:
            raise GaveUp("The computer didn't answer me, so I stopped. Please look at what is on the screen.")
        if kind == "private_app":
            raise GaveUp(more.strip()[:1].upper() + more.strip()[1:] + ".")
        why = NOTHING_DONE.get(kind) or more.strip() or kind
        if kind == "silent_app" and "two windows" in more:
            why = more.strip()
        self.leave(t, f"{cmd.as_written[:80]} didn't run: {why}", anew=True)


def takes_a_name(now: Now) -> bool:
    """A question, or a field for one line."""
    return bool(now.asks or now.panel or now.focus and now.focus.writes and not now.focus.lines)


def types(cmd: Command) -> bool:
    """A line that changes or answers whatever happens to have the keyboard."""
    if cmd.verb == "type":
        return True
    if cmd.verb != "press":
        return False
    keys = set(cmd.args["keys"])
    if keys & {"return", "space", "delete", "forwarddelete"}:
        return True
    with_ = keys & rules.MODIFIERS
    return len(keys - with_) == 1 and len(next(iter(keys - with_))) == 1 and not with_ - {"shift"}
