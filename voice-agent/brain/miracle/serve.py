"""Starts the brain for the talk key.

    python -I -m freefall.miracle.serve FOLDER
    python -I -m freefall.miracle.serve --try       one small request, to see
                                                    whether a key works

FOLDER belongs to the person alone and is gone after they log out. In it,
`brain.json` says where the brain listens, with the word that only our own
hands are given, or why there is no brain. The key for Claude comes from the
keyring: it is in no file and on no command line.

SIGUSR1 means that somebody has started to speak: the line to Claude is opened
before the first request needs it. After ten quiet minutes the program ends and
gives its memory back.
"""

from __future__ import annotations

import asyncio
import json
import os
import secrets
import signal
import subprocess
import sys
import time
from collections.abc import Callable
from contextlib import suppress
from io import BytesIO
from pathlib import Path

from websockets.asyncio.server import serve as listen

from ..config import Config, split_spec
from ..providers._http import aclose_all, warm
from ..server import CLOSE_HANDSHAKE_S, Hub, ws_logger
from ..typed_text import scrub_console
from ..types import Frame
from . import awake, quiet_for
from .claude import Claude, in_words

MODEL = "anthropic:claude-haiku-5-5"
SLEEPS = 600.0  # seconds
KEYRING = ("service", "miracle-agent", "account", "claude")
# For rehearsals: the address of a pretend Claude on this computer.
PRETEND = "MIRACLE_CLAUDE"


def key_from_keyring() -> str:
    """Empty when there is none. A locked keyring asks for its password first."""
    try:
        found = subprocess.run(["secret-tool", "lookup", *KEYRING], capture_output=True, text=True, timeout=90)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return found.stdout.strip()


def settings(key: str, folder: Path) -> Config:
    """Nothing from the environment or from a Freefall that is here as well."""
    vendor = split_spec(MODEL)[0]
    cfg = Config(provider=MODEL, decider="local", stt="off", log_sessions=False)
    cfg.data_dir, cfg.runs_dir = str(folder / "data"), str(folder / "runs")
    os.environ["ANTHROPIC_API_KEY"] = key
    pretend = os.environ.get(PRETEND, "")
    if pretend.startswith("http://127.0.0.1:"):
        cfg.base_urls = {**cfg.base_urls, vendor: pretend}
    return cfg


def tell(folder: Path, **facts) -> None:
    """All of it at once, for whoever is waiting for the file."""
    new = folder / "brain.new"
    new.touch(mode=0o600)
    new.write_text(json.dumps(facts), encoding="utf-8")
    new.replace(folder / "brain.json")


async def brain(cfg: Config, ready: Callable[..., None], gone: Callable[[], None]) -> None:
    word = secrets.token_hex(32)
    hub = Hub(cfg, owner_token=word)
    loop = asyncio.get_running_loop()
    over = asyncio.Event()
    opening: set[asyncio.Task] = set()

    def knock() -> None:
        awake()
        task = loop.create_task(warm(cfg.base_url("anthropic")))
        opening.add(task)
        task.add_done_callback(opening.discard)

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
            while not over.is_set() and (left := SLEEPS - quiet_for()) > 0:
                with suppress(TimeoutError):
                    await asyncio.wait_for(over.wait(), left)
        finally:
            gone()  # first, so that nobody comes any more
            await hub.stop_sessions()
            await aclose_all()


async def one_request(cfg: Config) -> dict:
    """What a real request needs: this key, this model, a picture."""
    from PIL import Image

    file = BytesIO()
    Image.new("RGB", (64, 48), "orange").save(file, "JPEG")
    picture = Frame(file.getvalue(), 64, 48, t=0.0, seq=1)
    claude = Claude(split_spec(cfg.provider)[1], cfg.api_key("anthropic"), cfg.base_url("anthropic"))
    start = time.monotonic()
    words = ""
    try:
        async for piece in claude.ask("Answer with one word.", "Which color is this?", images=(picture,), most=50):
            words += piece
    except Exception as error:
        return {"ok": False, "why": in_words(error)}
    finally:
        await aclose_all()
    return {"ok": True, "said": words.strip()[:40], "seconds": round(time.monotonic() - start, 2)}


def main(args: list[str]) -> int:
    if args == ["--try"]:
        # A new key comes on our input and is in the keyring only later.
        key = "" if sys.stdin.isatty() else sys.stdin.read().strip()
        key = key or key_from_keyring()
        cfg = settings(key, Path("/nonexistent"))
        answer = asyncio.run(one_request(cfg)) if key else {"ok": False, "why": "There is no key yet."}
        print(json.dumps(answer), flush=True)
        return 0 if answer["ok"] else 1
    folder = Path(args[0])
    key = key_from_keyring()
    if not key:
        tell(folder, why="no key")
        return 1
    scrub_console()
    asyncio.run(
        brain(
            settings(key, folder),
            lambda **facts: tell(folder, **facts),
            lambda: (folder / "brain.json").unlink(missing_ok=True),
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
