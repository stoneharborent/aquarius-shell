"""The small program that starts the brain for the talk key: who does the
thinking, who is let in, and when it ends."""

import asyncio
import contextlib
import json
import os
import pty
import signal
import stat
import subprocess
import sys

import pytest
from test_miracle_claude import answer, server
from test_server import send
from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed
from ws_test_server import owner_fields

import freefall.miracle as miracle
from freefall.miracle import serve
from freefall.miracle.asking import Thinker
from freefall.miracle.choice import Choice, save
from freefall.server import OWNER_BRAIN_ROLE, owner_proof

NONCE = "0123456789abcdef" * 4
KEYRING = """#!/bin/sh
echo "$*" >> "$0.calls"
for account; do :; done
case $1 in
store) cat > "$0.$account" ;;
clear) rm -f "$0.$account" ;;
*) cat "$0.$account" 2>/dev/null ;;
esac
"""


@pytest.fixture
def here(tmp_path):
    """A keyring with a key for Claude in it, and the two folders."""
    tool = tmp_path / "bin" / "secret-tool"
    tool.parent.mkdir()
    tool.write_text(KEYRING)
    tool.chmod(0o755)
    for name in ("test", "run", "home"):
        (tmp_path / name).mkdir()
    (tmp_path / "bin" / "secret-tool.claude").write_text("a-key\n")
    return tmp_path


def surroundings(here, **env):
    env = {**os.environ, "PATH": f"{here}/bin:/usr/bin:/bin", "HOME": str(here / "home"), **env}
    env.pop("FREEFALL_ANTHROPIC_BASE_URL", None)
    return env


def command(here, *what):
    return [sys.executable, "-m", "freefall.miracle.serve", *what, str(here / "test"), str(here / "run")]


def start(here, *what, **env):
    return subprocess.Popen(
        command(here, *what), env=surroundings(here, **env),
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
    )  # fmt: skip


class Pretend(Thinker):
    """Somebody who thinks, and only writes down what happens to them."""

    name = "Nobody"

    def __init__(self):
        super().__init__()
        self.heard = []

    async def ready(self, system):
        self.heard.append(system)

    async def close(self):
        self.heard.append("the end")


async def facts(here):
    async with asyncio.timeout(15):
        while not (file := here / "run" / "brain.json").exists():
            await asyncio.sleep(0.03)
    return json.loads(file.read_text())


async def hello(at, word):
    """What our hands say first."""
    async with connect(f"ws://127.0.0.1:{at}/v1/session", proxy=None) as ws:
        await send(
            ws, "session.create", mode="drive", modes=["dry-run", "drive"], platform="linux", drive_consent=True,
            capabilities=["target.follow", "ax.elements"], capture="app", target_app="Desktop",
            displays=[dict(id=1)], **owner_fields(word, NONCE),
        )  # fmt: skip
        return json.loads(await ws.recv())


def test_only_our_hands_are_let_in(here):
    async def run():
        p = start(here)
        try:
            f = await facts(here)
            assert set(f) == {"port", "word", "pid"} and f["pid"] == p.pid and len(f["word"]) == 64
            assert stat.S_IMODE((here / "run" / "brain.json").stat().st_mode) == 0o600
            looked = (here / "bin" / "secret-tool.calls").read_text().splitlines()
            assert set(looked) == {"lookup service miracle-agent account claude"}
            hi = await hello(f["port"], f["word"])
            assert hi["type"] == "session.created"
            # And it is the real brain: it knows the word as well.
            assert hi["data"]["owner_proof"] == owner_proof(f["word"], OWNER_BRAIN_ROLE, NONCE)
            with pytest.raises(ConnectionClosed):
                await hello(f["port"], "f" * 64)
            p.send_signal(signal.SIGUSR1)  # somebody starts to speak
            await asyncio.sleep(0.2)
            assert p.poll() is None
        finally:
            p.terminate()
            out, _ = p.communicate(timeout=10)
        assert p.returncode == 0, out
        assert "a-key" not in out and f["word"] not in out and "Claude thinks (claude, claude-haiku-5-5)" in out
        assert not (here / "run" / "brain.json").exists() and list((here / "test").iterdir()) == []
        assert [str(f) for f in (here / "home").rglob("*")] == [], "it leaves nothing in the home folder"

    asyncio.run(run())


def test_when_nobody_can_think_it_says_why(here):
    def why():
        p = start(here)
        said = asyncio.run(facts(here))
        assert p.wait(10) == 1
        (here / "run" / "brain.json").unlink()
        return said

    save(here / "test", Choice("google", "gemini-3.8-flash"))
    assert why() == {"why": "I have no key for Google yet"}
    (here / "test" / "thinks.json").write_text("half of a fi")
    assert why() == {"why": "Nobody does the thinking yet"}, "and not Claude, with a key that costs money"


def test_it_ends_when_nobody_wants_anything(monkeypatch, here):
    """And until then somebody waits for the first words, who knows the apps."""
    monkeypatch.setattr(serve, "SLEEPS", 0.6)
    two = Pretend(), Pretend()
    monkeypatch.setattr(miracle, "thinkers", two)
    apps = here / "run" / "apps.json"
    monkeypatch.setenv("MIRACLE_APPS", str(apps))
    miracle.awake()
    seen = []

    async def run():
        cfg = serve.settings(Choice("claude", "m"), here / "run")
        # At the first press after a login the list comes a moment later.
        asyncio.get_running_loop().call_later(0.2, apps.write_text, json.dumps(dict(apps=[dict(name="Diary")])))
        async with asyncio.timeout(5):
            await serve.brain(cfg, lambda **f: seen.append(f["port"]), lambda: seen.append("gone"))

    asyncio.run(run())
    assert len(seen) == 2 and seen[1] == "gone"
    rules, end = two[0].heard
    assert "Diary" in rules and end == "the end" and two[1].heard == ["the end"]


def test_a_request_keeps_it_awake(monkeypatch):
    miracle.awake()
    assert miracle.quiet_for() < 1
    monkeypatch.setattr(miracle, "_busy", 1)
    monkeypatch.setattr(miracle, "_last", miracle.time.monotonic() - 9999)
    assert miracle.quiet_for() == 0
    monkeypatch.setattr(miracle, "_busy", 0)
    assert miracle.quiet_for() > 9998


REFUSAL = json.dumps(dict(type="error", error=dict(type="authentication_error", message="invalid x-api-key")))


def test_a_try(here):
    async def run():
        async with server((200, {}, answer("Orange")), (401, {}, REFUSAL)) as (url, asked):
            url = url.removesuffix("/v1")
            for code in (0, 1):
                p = start(here, "--try", MIRACLE_PRETEND=url)
                out, _ = await asyncio.to_thread(p.communicate, None, 20)
                said = json.loads(out)
                assert p.returncode == code and said["who"] == "Claude" and "a-key" not in out
                if code:
                    assert not said["ok"] and "didn't accept your key" in said["why"]
                else:
                    assert said["ok"] and said["said"] == "Orange" and said["seconds"] >= 0
        assert asked[0][1]["x-api-key"] == "a-key" and asked[0][2]["model"] == "claude-haiku-5-5"

    asyncio.run(run())


def on_a_terminal(here, *steps, **env):
    """Like a person: waits for each question, then types."""
    fd, other_end = pty.openpty()
    p = subprocess.Popen(
        ["setsid", "--ctty", *command(here, "--choose")],
        env=surroundings(here, **env), stdin=other_end, stdout=other_end, stderr=other_end,
    )  # fmt: skip
    os.close(other_end)
    seen = ""
    with contextlib.suppress(OSError), os.fdopen(fd, "r+b", buffering=0) as terminal:  # it complains at the end
        for question, typed in steps:
            while question not in seen:
                seen += terminal.read(4096).decode()
            seen = seen.replace(question, f"{question}<answered>")
            terminal.write(typed.encode())
        while piece := terminal.read(4096):
            seen += piece.decode()
    return p.wait(10), seen


def test_choosing_in_a_terminal(here):
    async def run():
        async with server((200, {}, answer("Orange"))) as (url, asked):
            code, seen = await asyncio.to_thread(
                on_a_terminal,
                here,
                ("Number: ", "2\r"),
                ("Key: ", "sk-ant-new\r"),
                MIRACLE_PRETEND=url.removesuffix("/v1"),
            )
        assert code == 0 and "It works: Claude answered after" in seen, seen
        assert "sk-ant-new" not in seen, "a key is never on the screen"
        assert asked[0][1]["x-api-key"] == "sk-ant-new"
        assert (here / "bin" / "secret-tool.claude").read_text() == "sk-ant-new"
        assert "sk-ant-new" not in (here / "bin" / "secret-tool.calls").read_text()
        assert json.loads((here / "test" / "thinks.json").read_text()) == {"who": "claude", "model": "claude-haiku-5-5"}

    asyncio.run(run())


@pytest.mark.parametrize("end", ["\x03", "\x04"])  # Control-C, Control-D
def test_leaving_the_questions(here, end):
    code, seen = on_a_terminal(here, ("Number: ", "4\r"), ("Key: ", end))
    assert code == 130 and seen.endswith("Stopped. Nothing has changed.\r\n") and "Traceback" not in seen, seen
    assert list((here / "test").iterdir()) == []


def test_the_end_of_it(here):
    save(here / "test", Choice("claude", "m"))
    p = start(here, "--forget")
    out, _ = p.communicate(timeout=20)
    assert p.returncode == 0 and "Your key for Claude is gone from your keyring." in out
    assert not (here / "bin" / "secret-tool.claude").exists() and list((here / "test").iterdir()) == []
