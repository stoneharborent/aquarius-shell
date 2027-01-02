"""The brain of our own agent, inside Freefall's.

Freefall keeps the connection, the pictures, the lists and the reading of
command lines. What a model is asked, and which one, when the person is asked,
and how one request goes from the words to the end is in this package. It takes
over only for our own client on this desktop; for every other one nothing changes.
"""

from __future__ import annotations

import asyncio
import os
import time
from collections import deque

REMEMBERS = 3
# Seconds. "Now make it bigger" belongs to what was said a moment ago.
FOR = 600.0

# What was said and answered, for as long as this program runs. Never on disk.
_earlier: deque[tuple[float, str, str]] = deque(maxlen=REMEMBERS)
# Who plans, and who answers small questions (choice.py). serve.py sets them.
thinkers: tuple | None = None
# How many requests run now, and when somebody last wanted something.
_busy = 0
_last = time.monotonic()


def ours(session) -> bool:
    """Only our hands tell what has the keyboard and where an `open` led."""
    return thinkers is not None and "target.follow" in session.capabilities and not session.local


async def start(session, text: str) -> dict:
    """Take a request on. The answer says which task it is; the work goes on."""
    from .loop import Run  # with the parts of the brain that only a task needs

    s = session
    s.validate_mode("drive")
    run = Run(s, text, *thinkers, on_the_shelf(), earlier())
    t = s.tasks.add(text, activate=True)
    s.user_tasks.add(t.id)
    s.stopped.discard(t.id)
    s.asked.discard(t.id)
    s.current = t.id
    s.job = asyncio.create_task(_work(s, t, run))
    return s.describe(t)


def on_the_shelf():
    """What can be opened on this computer right now."""
    from .words import shelf

    return shelf(os.environ.get("MIRACLE_APPS"))


def awake() -> None:
    global _last
    _last = time.monotonic()


def quiet_for() -> float:
    """Seconds since anybody wanted something."""
    return 0.0 if _busy else time.monotonic() - _last


def earlier() -> list[tuple[str, str]]:
    now = time.monotonic()
    return [(asked, answer) for at, asked, answer in _earlier if now - at < FOR]


async def _work(s, t, run) -> None:
    global _busy
    _busy += 1
    try:
        await _request(s, t, run)
    finally:
        _busy -= 1
        awake()


async def _request(s, t, run) -> None:
    from ..server.session import log
    from .loop import GaveUp

    try:
        await s.publish_tasks()
        answer = await run.go()
        await s.emit("say", text=answer)
        s.tasks.note(answer, t.id)
        _earlier.append((time.monotonic(), run.said, answer))
    except asyncio.CancelledError:
        await s._cancelled_job(t)
        raise
    except GaveUp as why:
        s.stopped.add(t.id)
        s.tasks.note(str(why), t.id)
        _earlier.append((time.monotonic(), run.said, str(why)))
        log(f"task {t.id} gave up")
        await s.emit("error", code="task", message=str(why))
    except Exception as exc:
        await s.task_crashed(t, exc)
    s.tasks.done(t.id)
    s.current = None
    await s.publish_tasks(t.id)
    await s.label("Listening")
