"""The small program that starts the brain for the talk key: where the key for
Claude comes from, who is let in, and when it ends."""

import asyncio
import json
import os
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
from freefall.server import OWNER_BRAIN_ROLE, owner_proof

NONCE = "0123456789abcdef" * 4


@pytest.fixture
def here(tmp_path):
    """A keyring with one key in it, and an own folder."""
    tool = tmp_path / "bin" / "secret-tool"
    tool.parent.mkdir()
    tool.write_text('#!/bin/sh\necho "$*" >> "$0.calls"\ncat "$0.key" 2>/dev/null\n')
    tool.chmod(0o755)
    (tmp_path / "run").mkdir()
    (tmp_path / "bin" / "secret-tool.key").write_text("a-key\n")
    return tmp_path


def start(here, *args, stdin=subprocess.DEVNULL, **env):
    env = {**os.environ, "PATH": f"{here}/bin:{os.environ['PATH']}", "HOME": str(here / "home"), **env}
    env.pop("FREEFALL_ANTHROPIC_BASE_URL", None)
    return subprocess.Popen(
        [sys.executable, "-m", "freefall.miracle.serve", *args],
        env=env, stdin=stdin, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
    )  # fmt: skip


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
        p = start(here, str(here / "run"))
        try:
            f = await facts(here)
            assert set(f) == {"port", "word", "pid"} and f["pid"] == p.pid and len(f["word"]) == 64
            assert stat.S_IMODE((here / "run" / "brain.json").stat().st_mode) == 0o600
            assert (here / "bin" / "secret-tool.calls").read_text() == "lookup service miracle-agent account claude\n"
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
        assert "a-key" not in out and f["word"] not in out
        assert not (here / "run" / "brain.json").exists()
        assert [str(f) for f in (here / "home").rglob("*")] == [], "it leaves nothing in the home folder"

    asyncio.run(run())


def test_without_a_key_it_says_so(here):
    (here / "bin" / "secret-tool.key").unlink()

    async def run():
        p = start(here, str(here / "run"))
        assert await facts(here) == {"why": "no key"}
        assert p.wait(10) == 1

    asyncio.run(run())


def test_it_ends_when_nobody_wants_anything(monkeypatch, here):
    monkeypatch.setattr(serve, "SLEEPS", 0.4)
    miracle.awake()
    seen = []

    async def run():
        cfg = serve.settings("a-key", here / "run")
        async with asyncio.timeout(5):
            await serve.brain(cfg, lambda **f: seen.append(f["port"]), lambda: seen.append("gone"))

    asyncio.run(run())
    assert len(seen) == 2 and seen[1] == "gone"


def test_a_request_keeps_it_awake(monkeypatch):
    miracle.awake()
    assert miracle.quiet_for() < 1
    monkeypatch.setattr(miracle, "_busy", 1)
    monkeypatch.setattr(miracle, "_last", miracle.time.monotonic() - 9999)
    assert miracle.quiet_for() == 0
    monkeypatch.setattr(miracle, "_busy", 0)
    assert miracle.quiet_for() > 9998


@pytest.mark.parametrize("on_input", [True, False])
def test_trying_a_key(here, on_input):
    """A new one comes on the input, the old one from the keyring."""

    async def run():
        async with server((200, {}, answer("Orange"))) as (url, asked):
            p = start(here, "--try", stdin=subprocess.PIPE, MIRACLE_CLAUDE=url)
            out, _ = await asyncio.to_thread(p.communicate, "new-key\n" if on_input else "", 20)
        said = json.loads(out)
        assert said["ok"] and said["said"] == "Orange" and said["seconds"] >= 0 and p.returncode == 0
        ((_, headers, body),) = asked
        assert headers["x-api-key"] == ("new-key" if on_input else "a-key")
        assert body["model"] == "claude-haiku-5-5" and body["messages"][0]["content"][0]["type"] == "image"

    asyncio.run(run())


def test_trying_a_key_that_is_wrong(here):
    refusal = json.dumps(dict(type="error", error=dict(type="authentication_error", message="invalid x-api-key")))

    async def run():
        async with server((401, {}, refusal)) as (url, _):
            p = start(here, "--try", stdin=subprocess.PIPE, MIRACLE_CLAUDE=url)
            out, _ = await asyncio.to_thread(p.communicate, "sk-ant-wrong\n", 20)
        said = json.loads(out)
        assert not said["ok"] and "didn't accept your key" in said["why"] and p.returncode == 1
        assert "sk-ant-wrong" not in out

    asyncio.run(run())


def test_the_pretend_claude_can_only_be_on_this_computer(monkeypatch, here):
    monkeypatch.setenv("MIRACLE_CLAUDE", "https://example.com/v1")
    monkeypatch.delenv("FREEFALL_ANTHROPIC_BASE_URL", raising=False)
    cfg = serve.settings("a-key", here / "run")
    assert cfg.base_url("anthropic") == "https://api.anthropic.com/v1"
    monkeypatch.setenv("MIRACLE_CLAUDE", "http://127.0.0.1:9/v1")
    assert serve.settings("a-key", here / "run").base_url("anthropic") == "http://127.0.0.1:9/v1"
