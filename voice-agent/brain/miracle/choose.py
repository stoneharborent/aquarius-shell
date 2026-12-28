"""The conversation in the Terminal about who does the thinking, and the end of
every key and sign-in.

A choice counts once it has answered a real question, with a picture. Until then
everything stays as it was.
"""

from __future__ import annotations

import asyncio
import ipaddress
import json
import os
import re
import shutil
import subprocess
import textwrap
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager, suppress
from getpass import getpass
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit

from ..providers._http import aclose_all
from ..types import Frame
from . import chatgpt, claude_code, keyring
from .asking import CHANGE, Thinker, UsedUp
from .choice import FILE, WAYS, Choice, NotReady, Way, pretend, read, save, thinkers

FETCH = "curl -fsSL https://claude.ai/install.sh | bash"  # Anthropic's own way
KEYS = [way.begins for way in WAYS if way.begins] + ["sk-or-"]  # OpenRouter's
TRIES = 5
# Names that stay in the person's own network, or on a line of their own.
NEAR = (".local", ".lan", ".home.arpa", ".internal", ".ts.net")


def say(text: str, indent: str = "") -> None:
    """In whole words, however narrow the window is."""
    wide = min(shutil.get_terminal_size().columns, 100)
    whole = {"break_long_words": False, "break_on_hyphens": False}
    print(textwrap.fill(text, wide, initial_indent=indent, subsequent_indent=indent, **whole))


# ------------------------------------------------------------------ a try
async def one_question(thinker: Thinker) -> dict:
    """What a real request needs: we are let in, the model is there, and it sees
    the picture."""
    from PIL import Image

    file = BytesIO()
    Image.new("RGB", (64, 48), "orange").save(file, "JPEG")
    picture = Frame(file.getvalue(), 64, 48, t=0.0, seq=1)
    start, words = time.monotonic(), ""
    try:
        async for piece in thinker.ask("Answer with one word.", "Which color is this?", images=(picture,), most=50):
            words += piece
    except Exception as error:
        return {"ok": False, "why": thinker.in_words(error), "later": isinstance(error, UsedUp)}
    finally:
        await thinker.close()
        await aclose_all()
    return {"ok": True, "said": words.strip()[:40], "seconds": round(time.monotonic() - start, 1)}


async def attempt(choice: Choice | None, folder: Path, key: str | None = None) -> dict:
    if choice is None:
        return {"ok": False, "who": "", "why": "Nobody does the thinking yet."}
    try:
        planner, _ = thinkers(choice, folder, key=key, ahead=False)
    except NotReady as why:
        return {"ok": False, "who": choice.name, "why": f"{why}."}
    return {"who": choice.name, **await one_question(planner)}


def works(choice: Choice, folder: Path, key: str | None = None) -> bool:
    print("One moment…")
    answer = asyncio.run(attempt(choice, folder, key))
    if not answer["ok"]:
        # This is the command that it wants the person to use.
        say(re.sub(rf" (?:[^.]*, i|I)n Terminal: {re.escape(CHANGE)}$", "", answer["why"]))
        if answer.get("later"):
            print("Everything else is right, so I keep it.")
        return bool(answer.get("later"))
    if choice.who == "other" and "orange" not in answer["said"].lower():
        say(f"I showed it something orange, and it says “{answer['said']}”. I need a model that can see pictures.")
        return False
    print(f"It works: {choice.name} answered after {answer['seconds']} seconds.")
    return True


@contextmanager
def page_in_front() -> Iterator[None]:
    """A page that a command in Terminal opens stays behind Terminal when the
    browser is open already. The hands bring it to the front, and Terminal back
    at the end. Without them the person does that."""
    hands, apps = os.environ.get("MIRACLE_HANDS"), os.environ.get("MIRACLE_APPS")
    helper, nothing = None, subprocess.DEVNULL
    if hands and apps:
        command = [hands, "miracle", "page", "--apps", apps]
        with suppress(OSError):
            helper = subprocess.Popen(
                command, stdin=subprocess.PIPE, stdout=nothing, stderr=nothing, start_new_session=True
            )
    try:
        yield
    finally:
        if helper:
            helper.stdin.close()
            try:
                helper.wait(3)
            except subprocess.TimeoutExpired:
                helper.kill()


# ------------------------------------------------------ the list of them all
def choose(home: Path, folder: Path) -> int:
    now = read(home)
    say("Who should do the thinking? It gets your words and a picture of the window.")
    for number, way in enumerate(WAYS, 1):
        print(f"\n  {number}  {way.title}" + ("  (now)" if now and now.who == way.id else ""))
        say(way.about, "     ")
    print()
    say("You can change it whenever you like." + (" Only Return leaves it as it is." if now else ""))
    while True:
        answer = input("\nNumber: ").strip()
        if not answer and now:
            print("It stays as it is.")
            return 0
        if answer not in [str(n) for n, _ in enumerate(WAYS, 1)]:
            print(f"A number from 1 to {len(WAYS)}, please.")
            continue
        way = WAYS[int(answer) - 1]
        try:
            new = STEPS.get(way.id, with_key)(way, folder, now)
        except (chatgpt.NotSignedIn, keyring.Locked) as why:
            say(str(why))
            new = None
        if new:
            save(home, new)
            return 0
        print("\nNothing has changed. Another number, or Control-C to do it later.")


# --------------------------------------------------------- one after the other
def with_key(way: Way, folder: Path, now: Choice | None) -> Choice | None:
    have = keyring.get(way.account)
    print()
    say(f"Paste your key for {way.name} here and press Return. It stays invisible, that is on purpose.")
    say(f"You make one at {way.page}." + (" Only Return takes the one from before." if have else ""))
    choice = Choice(way.id, way.model)
    for _ in range(TRIES):
        key = secret("Key: ")
        if not key and not have:
            return None
        if key and not key.startswith(way.begins) or key.startswith(tuple(k for k in KEYS if len(k) > len(way.begins))):
            print(f"That isn't a key for {way.name}. Try again.")
        elif works(choice, folder, key or None):
            if key:
                keep(way, key)
            return choice
        else:
            print("Try again.")
    return None


def claude_plan(way: Way, folder: Path, now: Choice | None) -> Choice | None:
    command = claude_code.program(now.program if now else "")
    if not command:
        print()
        say("This goes through Claude Code, Anthropic's own program, and that isn't on this computer yet.")
        say("I can fetch it from claude.ai: about 170 MB, and only for your account.")
        if input("Fetch it? Type yes: ").strip().lower() != "yes":
            return None
        subprocess.run(["bash", "-c", FETCH])
        if not (command := claude_code.program()):
            print("Claude Code didn't arrive. Is the internet on?")
            return None
    if (how := claude_code.signed_in(command, pretend())) != "plan":
        print()
        if how:
            say("Claude Code is signed in on this computer, but not with a plan, so it would cost credit.")
        say("Sign in with your Claude account now. The page opens in your browser.")
        # A key in the surroundings would get in the way.
        env = {k: v for k, v in os.environ.items() if not k.startswith(("ANTHROPIC_", "CLAUDE_CODE_"))}
        with page_in_front():
            subprocess.run([command, "auth", "login", "--claudeai"], env=env)
        if claude_code.signed_in(command, pretend()) != "plan":
            print("You aren't signed in with your plan.")
            return None
    choice = Choice(way.id, way.model, program=command)
    return choice if works(choice, folder) else None


def chatgpt_plan(way: Way, folder: Path, now: Choice | None) -> Choice | None:
    before = chatgpt.read(keyring.get(way.account))
    # Whoever chooses it a second time wants to sign in anew.
    if before and not (now and now.who == way.id) and works(choice := Choice(way.id, way.model), folder):
        return choice

    def show(url: str) -> None:
        print()
        say("Continue with ChatGPT: the page opens in your browser. Sign in there, and let Miracle use your plan.")
        print(f"If nothing opens, copy this into your browser:\n\n{url}\n")
        chatgpt.open_page(url)

    fake = pretend()
    auth, base_url = (fake, f"{fake}/v1") if fake else (chatgpt.AUTH, way.base_url)
    with page_in_front():
        mine = chatgpt.sign_in(show, auth, before)
    keep(way, json.dumps(mine))
    choice = Choice(way.id, small(chatgpt.models(mine["access"], base_url)) or way.model)
    if works(choice, folder):
        return choice
    chatgpt.sign_out(chatgpt.read(keyring.get(way.account)), auth)
    keyring.drop(way.account)
    print("So I signed you out of ChatGPT again.")
    return None


def small(models: list[tuple[str, str]]) -> str:
    """The newest of the quick ones that a plan has. Only the number in its name changes."""

    def number(slug: str) -> list[float]:
        return [float(part) for part in slug.split("-") if part.replace(".", "", 1).isdigit()]

    return max((slug for slug, _ in models if slug.endswith("-luna")), key=number, default="")


def another(way: Way, folder: Path, now: Choice | None) -> Choice | None:
    print("\nThe address mostly ends in /v1. Two examples:")
    print("  https://openrouter.ai/api/v1     OpenRouter")
    print("  http://192.168.1.20:11434/v1     Ollama on another computer at home")
    address = clean(input("Address: "))
    if not address:
        return None
    if address.startswith("http:") and not near(address):
        say("Without https anybody on the way could read along. That is only good for your own network.")
        return None
    model = input("Model, by the name that it has there: ").strip()
    if not model:
        return None
    key = secret("Key (only Return when it needs none): ")
    choice = Choice(way.id, model, address=address)
    if not works(choice, folder, key):
        return None
    if key:
        keep(way, key)
    else:
        keyring.drop(way.account)  # one from before belongs to another address
    return choice


def clean(address: str) -> str:
    """The way we need it, from what people type or paste. Empty when it is none."""
    address = address.strip()
    if address and "://" not in address:
        address = ("http://" if near(f"http://{address}") else "https://") + address
    address = address.rstrip("/").removesuffix("/chat/completions")
    try:
        at = urlsplit(address)
        at.port  # noqa: B018  it complains about one that is no number
    except ValueError:
        return ""
    if at.scheme not in ("http", "https") or not at.hostname:
        return ""
    return address if at.path else address + "/v1"


def near(address: str) -> bool:
    """On this computer or in the person's own network."""
    try:
        name = urlsplit(address).hostname or ""
    except ValueError:
        return False
    try:
        return not ipaddress.ip_address(name).is_global
    except ValueError:
        return "." not in name or name.endswith(NEAR)


def secret(question: str) -> str:
    """A key has no spaces, but what is pasted sometimes has."""
    return "".join(getpass(question).split())


def keep(way: Way, what: str) -> None:
    keyring.put(way.account, what, chatgpt.ABOUT if way.id == "chatgpt" else f"key for {way.name or 'another one'}")


STEPS: dict[str, Callable[[Way, Path, Choice | None], Choice | None]] = {
    "claude-plan": claude_plan,
    "chatgpt": chatgpt_plan,
    "other": another,
}


# ------------------------------------------------------------------ the end
def forget(home: Path) -> int:
    """Nothing of ours stays, and the person hears what they can do elsewhere."""
    now = read(home)
    for way in WAYS:
        if not way.account or not (what := keyring.get(way.account)):
            continue
        if way.id == "chatgpt":
            heard = chatgpt.sign_out(chatgpt.read(what), pretend() or chatgpt.AUTH)
            print("Your sign-in for ChatGPT is gone from your keyring" + (", and ChatGPT knows." if heard else "."))
            if not heard:
                say("I couldn't tell ChatGPT, so end it there too: Settings, Security and login, Sign in with ChatGPT.")
        elif way.page:
            print(f"Your key for {way.name} is gone from your keyring.")
            say(f"If you don't need it any more, delete it there too: {way.page}.")
        else:
            print("Your key for another one is gone from your keyring.")
        keyring.drop(way.account)
    if now and now.who == "claude-plan":
        say("Claude Code stays, with your sign-in: it isn't a part of me. To take it off as well, in Terminal:")
        print("  claude auth logout; rm -rf ~/.local/bin/claude ~/.local/share/claude")
    (home / FILE).unlink(missing_ok=True)
    return 0
