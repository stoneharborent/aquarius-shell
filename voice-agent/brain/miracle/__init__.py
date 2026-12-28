"""The brain of our own agent, inside Freefall's.

Freefall keeps the connection, the pictures, the lists and the reading of
command lines. What is asked of Claude, when the person is asked, and how one
request goes from the words to the end is in this package. It takes over only
for our own client on this desktop; for every other one nothing changes.
"""

from __future__ import annotations

import asyncio
import os
import time
from collections import deque

from ..config import split_spec

REMEMBERS = 3
# Seconds. "Now make it bigger" belongs to what was said a moment ago.
FOR = 600.0

# What was said and answered, for as long as this program runs. Never on disk.
_earlier: deque[tuple[float, str, str]] = deque(maxlen=REMEMBERS)
# How many requests run now, and when somebody last wanted something.
_busy = 0
_last = time.monotonic()


def ours(session) -> bool:
    """Only our hands tell what has the keyboard and where an `open` led."""
    return (
        "target.follow" in session.capabilities
        and not session.local
        and split_spec(session.cfg.provider)[0] == "anthropic"
    )


async def start(session, text: str) -> dict:
    """Take a request on. The answer says which task it is; the work goes on."""
    from .claude import Claude  # with the parts of the brain that only a task needs
    from .loop import Run
    from .words import shelf

    s = session
    s.require_key(s.cfg.provider)
    s.validate_mode("drive")
    model = split_spec(s.cfg.provider)[1]
    key, base_url = s.cfg.api_key("anthropic"), s.cfg.base_url("anthropic")
    thinks = os.environ.get("MIRACLE_THINKING", "on") != "off"
    planner = Claude(model, key, base_url, effort=os.environ.get("MIRACLE_EFFORT") or "low", thinks=thinks)
    checker = Claude(model, key, base_url, thinks=False)
    run = Run(s, text, planner, checker, shelf(os.environ.get("MIRACLE_APPS")), earlier())
    t = s.tasks.add(text, activate=True)
    s.user_tasks.add(t.id)
    s.stopped.discard(t.id)
    s.asked.discard(t.id)
    s.current = t.id
    s.job = asyncio.create_task(_work(s, t, run))
    return s.describe(t)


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
