"""Claude with the person's own plan: Claude Code asks for us.

Anthropic's plans (Pro, Max, Ultra, Team) are for Claude Code, also when
another program starts it. So the person signs in there, and this starts the
program as it is. It never looks for that sign-in, and it reads, copies and
keeps none of it.

Each question gets a process of its own: a second one in the same process would
bring the first along. Starting takes most of a second, so the next process is
started at once and waits until it is asked.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import shutil
import subprocess
from collections.abc import AsyncIterator, Sequence
from pathlib import Path

from ..providers.base import ProviderError, StreamTiming
from ..types import Frame
from .asking import CHANGE, ROOM, Declined, NoLine, SignedOut, Thinker, UsedUp

# Besides what the shell knows: a program outside of a terminal isn't told about these.
PLACES = ("~/.local/bin", "/usr/local/bin", "/home/linuxbrew/.linuxbrew/bin")
# Only the question and the answer: no tools, and nothing of what the person has set up for their own work with it.
FLAGS = (
    "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands",
    "--no-session-persistence", "--permission-prompts", "none",
)  # fmt: skip
# What it needs to find its sign-in and the way out. A key for the API is left behind: that one would be billed.
KEEPS = (
    "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "TZ", "XDG_RUNTIME_DIR", "XDG_CONFIG_HOME", "XDG_DATA_HOME",
    "XDG_CACHE_HOME", "XDG_STATE_HOME", "DBUS_SESSION_BUS_ADDRESS", "CLAUDE_CONFIG_DIR", "HTTPS_PROXY", "HTTP_PROXY",
    "NO_PROXY", "https_proxy", "http_proxy", "no_proxy", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR",
)  # fmt: skip
OLD = "Claude Code on this computer is too old for this. In Terminal: claude update"
GONE = f"Claude Code isn't on this computer any more. In Terminal: {CHANGE}"
LEAVES = 5.0  # seconds that it has to end by itself


class Trouble(ProviderError):
    """Something with the program itself. The words are for the person."""


def program(hint: str = "") -> str:
    """Where Claude Code is on this computer. Empty when it isn't."""
    places = (hint, shutil.which("claude") or "", *(f"{place}/claude" for place in PLACES))
    for path in (os.path.expanduser(p) for p in places if p):
        if os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    return ""


def surroundings(command: str, pretend: str = "") -> dict[str, str]:
    """Its environment. `pretend`: the address of a Claude for rehearsals."""
    env = {name: os.environ[name] for name in KEEPS if name in os.environ}
    # One from npm is a script, and what runs it lies beside it.
    env["PATH"] = f"{os.path.dirname(command)}:{os.environ.get('PATH', '/usr/local/bin:/usr/bin:/bin')}"
    if pretend:
        env |= {"ANTHROPIC_BASE_URL": pretend, "CLAUDE_CODE_OAUTH_TOKEN": "pretend"}
    return env


def signed_in(command: str, pretend: str = "") -> str:
    """How: "plan", "other" (that costs credit), or empty for not at all."""
    try:
        told = subprocess.run(
            [command, "auth", "status"], env=surroundings(command, pretend), capture_output=True, text=True, timeout=60
        )
        how = json.loads(told.stdout)["authMethod"]
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired):
        return ""
    return {"none": "", "claude.ai": "plan", "oauth_token": "plan"}.get(how, "other")


class ClaudeCode(Thinker):
    name = "Claude"

    def __init__(
        self, command: str, model: str, folder: Path, *, effort: str = "low", ahead: bool = True, pretend: str = ""
    ):
        """`folder` is for the instructions, which Claude Code takes from a file.
        `ahead`: keep one waiting for the next question."""
        super().__init__()
        self.command = command
        self.model = model
        self.folder = folder
        self.effort = effort
        self.ahead = ahead
        self.pretend = pretend
        self.waiting: tuple[str, asyncio.Task] | None = None  # what it was told, and its process
        self.leaving: set[asyncio.Task] = set()

    # ------------------------------------------------------------ the process
    async def start(self, system: str) -> asyncio.subprocess.Process:
        file = self.folder / f"told-{hashlib.sha256(system.encode()).hexdigest()[:16]}.txt"
        if not file.exists():
            new = file.with_suffix(f".{os.getpid()}")
            new.write_text(system, encoding="utf-8")
            new.replace(file)
        nowhere = self.folder / "nowhere"  # an empty folder, so that it finds no project
        nowhere.mkdir(exist_ok=True)
        env = surroundings(self.command, self.pretend) | {
            # Otherwise it would read every file that somebody writes about with an @
            # in front, and one could stand on any web page.
            "CLAUDE_CODE_DISABLE_ATTACHMENTS": "1",
            "CLAUDE_CODE_MAX_RETRIES": "0",  # whether to ask again is decided here
            "CLAUDE_CODE_MAX_OUTPUT_TOKENS": str(600 + ROOM),
            "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
            "API_TIMEOUT_MS": "60000",
        }
        pipe = asyncio.subprocess.PIPE
        return await asyncio.create_subprocess_exec(
            self.command, *FLAGS, "--model", self.model, "--effort", self.effort, "--system-prompt-file", str(file),
            stdin=pipe, stdout=pipe, stderr=pipe, limit=1 << 23, cwd=nowhere, env=env,
        )  # fmt: skip

    async def ready(self, system: str) -> None:
        """One that knows these instructions waits for its question."""
        if not self.ahead:
            return
        if self.waiting is not None:
            told, begun = self.waiting
            if told == system and not (begun.done() and _dead(begun)):
                return
            self.waiting = None
            self.leave(begun)
        self.waiting = system, asyncio.create_task(self.start(system))

    async def take(self, system: str) -> asyncio.subprocess.Process:
        await self.ready(system)
        if self.waiting is None:
            return await self.start(system)
        (_, begun), self.waiting = self.waiting, None
        return await begun

    def leave(self, begun: asyncio.Task | asyncio.subprocess.Process, calm: bool = False) -> None:
        """After a whole answer it ends by itself. Before that it is told to:
        otherwise it would go on writing, or ask once more."""

        async def end() -> None:
            try:
                p = await begun if isinstance(begun, asyncio.Task) else begun
            except OSError:
                return
            if p.returncode is None and not calm:
                p.terminate()
            try:
                async with asyncio.timeout(LEAVES):
                    await p.communicate()
            except TimeoutError:
                p.kill()
                await p.wait()

        task = asyncio.create_task(end())
        self.leaving.add(task)
        task.add_done_callback(self.leaving.discard)

    async def close(self) -> None:
        if self.waiting is not None:
            (_, begun), self.waiting = self.waiting, None
            self.leave(begun)
        await asyncio.gather(*self.leaving, return_exceptions=True)

    # ------------------------------------------------------------ one question
    async def ask(self, system: str, text: str, *, images: Sequence[Frame] = (), most: int = 600) -> AsyncIterator[str]:
        self.timing = StreamTiming()
        self.kept = 0
        try:
            p = await self.take(system)
        except OSError as error:
            raise Trouble(GONE) from error
        await self.ready(system)
        reason, limits, calm = None, {}, False
        try:
            try:
                p.stdin.write(question(text, images))
                await p.stdin.drain()
            except ConnectionError:
                pass  # it has ended already, and what it said about that comes now
            async for line in p.stdout:
                event = _read(line)
                match event.get("type"):
                    case "stream_event":
                        inner = event.get("event") or {}
                        match inner.get("type"):
                            case "message_start":
                                self.timing.mark_headers()
                                self._count((inner.get("message") or {}).get("usage") or {})
                            case "content_block_delta":
                                piece = (inner.get("delta") or {}).get("text")
                                if isinstance(piece, str) and piece:
                                    self.timing.mark_token()
                                    yield piece
                            case "message_delta":
                                reason = (inner.get("delta") or {}).get("stop_reason")
                                self.timing.output_tokens = (inner.get("usage") or {}).get("output_tokens")
                            case "message_stop":
                                if reason == "refusal":
                                    raise Declined("Claude declined this request")
                                if reason is None:
                                    raise ProviderError("the answer broke off", status=503)
                                self.timing.truncated = reason == "max_tokens"
                                self.timing.mark_done()
                                calm = not self.timing.truncated
                                return
                    case "rate_limit_event":
                        limits = event.get("rate_limit_info") or {}
                    case "result":
                        raise trouble(event, limits)
            raise await _why_it_ended(p)
        finally:
            self.leave(p, calm)

    def _count(self, usage: dict) -> None:
        self.kept = usage.get("cache_read_input_tokens") or 0
        new = (usage.get("input_tokens") or 0) + (usage.get("cache_creation_input_tokens") or 0)
        self.timing.input_tokens = new + self.kept

    # --------------------------------------------------------------- in words
    not_let_in = "Claude says that your plan has ended or isn't paid. Look at claude.ai, under Settings, Billing."
    no_credit = "Claude Code uses credit instead of your plan, and that is used up. In Terminal: claude auth login"

    def in_words(self, error: BaseException) -> str:
        if isinstance(error, Trouble):
            return str(error)
        if getattr(error, "status", None) == 401:
            return super().in_words(SignedOut())
        if "credit balance" in str(error).lower():
            return self.no_credit
        return super().in_words(error)


def question(text: str, images: Sequence[Frame]) -> bytes:
    pictures = [{"type": "image", "source": {"type": "base64", "media_type": f.mime, "data": f.b64()}} for f in images]
    message = {"role": "user", "content": [*pictures, {"type": "text", "text": text}]}
    return json.dumps({"type": "user", "message": message}).encode() + b"\n"


def trouble(result: dict, limits: dict) -> ProviderError:
    """What a result means that comes instead of an answer."""
    status, kind = result.get("api_error_status"), result.get("api_error")
    text = str(result.get("result") or kind or "no reason")[:300]
    if kind == "no_credential":
        return SignedOut(text)
    if kind == "connection_failed":
        return NoLine(text)
    if status == 429 and (kind == "usage_limit_reached" or limits.get("resetsAt")):
        return UsedUp(text, until=limits.get("resetsAt"))
    if kind == "unexpected_response":  # an answer that broke off
        status = 503
    return ProviderError(text, status=status)


async def _why_it_ended(p: asyncio.subprocess.Process) -> ProviderError:
    """It closed its mouth without a word about it: the rest is in its complaints."""
    said = (await p.stderr.read()).decode(errors="replace").strip()
    if "unknown option" in said or "claude update" in said:
        return Trouble(OLD)
    return ProviderError(f"Claude Code ended: {said[-200:]}" if said else "Claude Code ended", status=503)


def _dead(begun: asyncio.Task) -> bool:
    return begun.cancelled() or begun.exception() is not None or begun.result().returncode is not None


def _read(line: bytes) -> dict:
    try:
        event = json.loads(line)
    except ValueError:
        return {}
    return event if isinstance(event, dict) else {}
