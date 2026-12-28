"""Who does the thinking. The person chooses, and can change their mind.

`thinks.json` beside the test holds the choice, with nothing secret in it. Keys
and sign-ins are in the keyring (keyring.py).
"""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass
from pathlib import Path
from urllib.parse import urlsplit

from . import chat, chatgpt, claude_code, keyring
from .asking import Thinker
from .chat import Chat
from .chatgpt import ChatGPT, Passes
from .claude import Claude
from .claude_code import ClaudeCode
from .openai import OpenAI

FILE = "thinks.json"
A_LITTLE = "You pay for what you use, about a tenth of a cent for each sentence."


@dataclass(frozen=True)
class Way:
    """One way to get the thinking done."""

    id: str
    title: str
    about: str
    name: str = ""  # in a sentence
    model: str = ""
    base_url: str = ""
    account: str = ""  # of its key or sign-in in the keyring
    begins: str = ""  # what its keys begin with
    page: str = ""  # where a key is made


# In the order of the list that the person gets. The small models are quick, and
# in Freefall's tests of December 2026 those of Claude and OpenAI did equally well.
WAYS = (
    Way(
        id="claude-plan",
        title="Claude, with your Claude plan, through Claude Code",
        about="No extra cost: it uses a little of your plan (Pro, Max, Ultra or Team).",
        name="Claude",
        model="claude-haiku-5-5",
    ),
    Way(
        id="claude",
        title="Claude, with a key",
        about=A_LITTLE,
        name="Claude",
        model="claude-haiku-5-5",
        base_url="https://api.anthropic.com/v1",
        account="claude",
        begins="sk-ant-",
        page="platform.claude.com, under API keys",
    ),
    Way(
        id="chatgpt",
        title="ChatGPT, with your ChatGPT plan",
        about="No extra cost: it uses a little of your plan (Plus or Pro).",
        name="ChatGPT",
        model="gpt-6-luna",
        base_url="https://api.openai.com/v1",
        account=chatgpt.ACCOUNT,
    ),
    Way(
        id="openai",
        title="OpenAI, with a key",
        about=A_LITTLE,
        name="OpenAI",
        model="gpt-6-luna",
        base_url="https://api.openai.com/v1",
        account="openai",
        begins="sk-",
        page="platform.openai.com/api-keys",
    ),
    Way(
        id="google",
        title="Google Gemini, with a key",
        about="Did worse in tests. Can be free, but then Google learns from it.",
        name="Google",
        model="gemini-3.8-flash",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        account="google",
        page="aistudio.google.com/apikey",
    ),
    Way(
        id="other",
        title="Another one",
        about="OpenRouter, or Ollama or LM Studio at home. You need the address.",
        account="other",
    ),
)
BY_ID = {way.id: way for way in WAYS}


class NotReady(Exception):
    """Nobody can think yet. The words are for the person."""


@dataclass(frozen=True)
class Choice:
    who: str
    model: str
    address: str = ""  # only for another one
    program: str = ""  # where Claude Code is

    @property
    def way(self) -> Way:
        return BY_ID[self.who]

    @property
    def name(self) -> str:
        return self.way.name or urlsplit(self.address).netloc


def read(home: Path) -> Choice | None:
    """What was chosen last. Whoever gave a key for Claude before there was a
    choice goes on with that. A file that can't be read is no choice at all:
    nobody should pay with something else without knowing."""
    try:
        text = (home / FILE).read_text(encoding="utf-8")
    except OSError:
        return Choice("claude", BY_ID["claude"].model) if keyring.get("claude") else None
    try:
        choice = Choice(**{k: str(v) for k, v in json.loads(text).items()})
    except (ValueError, TypeError, AttributeError):
        return None
    return choice if choice.who in BY_ID else None


def save(home: Path, choice: Choice) -> None:
    new = home / (FILE + ".new")
    new.touch(mode=0o600)
    new.write_text(json.dumps({k: v for k, v in asdict(choice).items() if v}, indent=1) + "\n", encoding="utf-8")
    new.replace(home / FILE)


def pretend() -> str:
    """For rehearsals: the address of somebody on this computer who pretends to
    be all of them."""
    address = os.environ.get("MIRACLE_PRETEND", "")
    return address if address.startswith("http://127.0.0.1:") else ""


def thinkers(choice: Choice, folder: Path, *, key: str | None = None, ahead: bool = True) -> tuple[Thinker, Thinker]:
    """One that plans, and one for small questions. `folder` belongs to the
    person alone. `key`: one that isn't in the keyring yet, or empty when none
    is needed. `ahead`: there will be a next question."""
    way, model, fake = choice.way, choice.model, pretend()
    effort = os.environ.get("MIRACLE_EFFORT") or "low"
    base_url = fake + urlsplit(way.base_url).path if fake else way.base_url
    if way.id == "claude-plan":
        command = claude_code.program(choice.program)
        if not command:
            raise NotReady("Claude Code isn't on this computer any more")
        planner = ClaudeCode(command, model, folder, effort=effort, ahead=ahead, pretend=fake)
        return planner, ClaudeCode(command, model, folder, ahead=False, pretend=fake)
    if key is None:
        key = keyring.get(way.account)
    if way.id == "chatgpt":
        if not key:
            raise NotReady("You aren't signed in to ChatGPT")
        passes = Passes(folder, fake or chatgpt.AUTH)
        return ChatGPT(model, passes, base_url, effort=effort), ChatGPT(model, passes, base_url)
    if way.id == "other":
        more = chat.little_thinking(choice.address)
        return Chat(choice.name, model, key, choice.address, more), Chat(choice.name, model, key, choice.address, more)
    if not key:
        raise NotReady(f"I have no key for {way.name} yet")
    if way.id == "claude":
        return Claude(model, key, base_url, effort=effort), Claude(model, key, base_url, thinks=False)
    if way.id == "openai":
        return OpenAI(model, key, base_url, effort=effort), OpenAI(model, key, base_url)
    more = {"reasoning_effort": "minimal"}
    return Chat(way.name, model, key, base_url, more), Chat(way.name, model, key, base_url, more)
