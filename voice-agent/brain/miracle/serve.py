"""Starts the brain for the talk key, and settles who does the thinking.

    python -I -m freefall.miracle.serve HOME RUN
    python -I -m freefall.miracle.serve --try HOME RUN      one small question, to see whether an answer comes
    python -I -m freefall.miracle.serve --choose HOME RUN   asks the person who should do it, in their terminal
    python -I -m freefall.miracle.serve --forget HOME RUN   the end of every key and sign-in of ours

HOME holds the choice (choice.py). RUN belongs to the person alone and is gone
after they log out. In it, `brain.json` says where the brain listens, with the
word that only our own hands are given, or why there is no brain.

SIGUSR1 means that somebody has started to speak: whoever does the thinking gets
ready before the first question comes. After ten quiet minutes the program ends
and gives its memory back.
"""

from __future__ import annotations

import asyncio
import json
import os
import secrets
import signal
import sys
from collections.abc import Callable
from contextlib import suppress
from pathlib import Path

from websockets.asyncio.server import serve as listen

from .. import miracle
from ..config import Config
from ..providers._http import aclose_all
from ..server import CLOSE_HANDSHAKE_S, Hub, ws_logger
from ..server.session import log
from ..typed_text import scrub_console
from .choice import Choice, NotReady, read, thinkers
from .words import instructions

SLEEPS = 600.0  # seconds
LIST = 3.0  # until the first list of apps after the login is there
NOBODY = "Nobody does the thinking yet"


def settings(choice: Choice, folder: Path) -> Config:
    """Nothing from the environment or from a Freefall that is here as well. Who
    does the thinking is no business of Freefall's, so it only gets a name."""
    cfg = Config(provider=f"miracle:{choice.who}", decider="local", stt="off", log_sessions=False)
    cfg.data_dir, cfg.runs_dir = str(folder / "data"), str(folder / "runs")
    return cfg


def tell(folder: Path, **facts) -> None:
    """All of it at once, for whoever is waiting for the file."""
    new = folder / "brain.new"
    new.touch(mode=0o600)
    new.write_text(json.dumps(facts), encoding="utf-8")
    new.replace(folder / "brain.json")


async def get_ready() -> None:
    """Somebody has started to speak."""
    until = asyncio.get_running_loop().time() + LIST
    apps = os.environ.get("MIRACLE_APPS", "")
    while apps and not os.path.exists(apps) and asyncio.get_running_loop().time() < until:
        await asyncio.sleep(0.05)
    planner, _ = miracle.thinkers
    await planner.ready(instructions(miracle.on_the_shelf()))


async def brain(cfg: Config, ready: Callable[..., None], gone: Callable[[], None]) -> None:
    word = secrets.token_hex(32)
    hub = Hub(cfg, owner_token=word)
    loop = asyncio.get_running_loop()
    over = asyncio.Event()
    preparing: set[asyncio.Task] = set()

    def knock() -> None:
        miracle.awake()
        task = loop.create_task(get_ready())
        preparing.add(task)
        task.add_done_callback(preparing.discard)

    for end in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(end, over.set)
    loop.add_signal_handler(signal.SIGUSR1, knock)
    # As in server.serve(), without its door for other programs.
    async with listen(
        hub.websocket,
        "127.0.0.1",
        0,  # any free port
        max_size=8 << 20,
        origins=[None],
        logger=ws_logger(),
        close_timeout=CLOSE_HANDSHAKE_S,
        ping_interval=None,
        ping_timeout=None,
    ) as server:
        ready(port=server.sockets[0].getsockname()[1], word=word, pid=os.getpid())
        knock()
        try:
            while not over.is_set() and (left := SLEEPS - miracle.quiet_for()) > 0:
                with suppress(TimeoutError):
                    await asyncio.wait_for(over.wait(), left)
        finally:
            gone()  # first, so that nobody comes any more
            await hub.stop_sessions()
            for task in preparing:
                task.cancel()
            for one in miracle.thinkers:
                await one.close()
            await aclose_all()


def start(home: Path, folder: Path) -> int:
    choice = read(home)
    try:
        if choice is None:
            raise NotReady(NOBODY)
        miracle.thinkers = thinkers(choice, folder)
    except NotReady as why:
        tell(folder, why=str(why))
        return 1
    scrub_console()
    log(f"{choice.name} thinks ({choice.who}, {choice.model})")
    asyncio.run(
        brain(
            settings(choice, folder),
            lambda **facts: tell(folder, **facts),
            lambda: (folder / "brain.json").unlink(missing_ok=True),
        )
    )
    return 0


def main(args: list[str]) -> int:
    # Line by line, also into a file: other programs write in between.
    sys.stdout.reconfigure(line_buffering=True)
    *what, home, folder = args
    home, folder = Path(home), Path(folder)
    if not what:
        return start(home, folder)
    from . import choose

    match what:
        case ["--try"]:
            answer = asyncio.run(choose.attempt(read(home), folder))
            print(json.dumps(answer), flush=True)
            return 0 if answer["ok"] else 1
        case ["--choose"]:
            try:
                return choose.choose(home, folder)
            except (KeyboardInterrupt, EOFError):
                print("\nStopped. Nothing has changed.")
                return 130
        case ["--forget"]:
            return choose.forget(home)
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
