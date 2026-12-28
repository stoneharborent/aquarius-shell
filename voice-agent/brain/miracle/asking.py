"""What every way to think has in common: one picture and one text go in, short
lines come out, and every failure gets words that a person can do something
with.

claude.py is Claude with a key, and claude_code.py is Claude with the person's
own plan. openai.py is OpenAI with a key, and chatgpt.py the same with a ChatGPT
plan. chat.py is everybody else. choice.py knows which one the person wants.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Sequence
from datetime import datetime

from ..commands import PIXELS
from ..providers._http import warm
from ..providers.base import ProviderError, StreamTiming, blip_delay
from ..types import Frame

ROOM = 2048  # tokens for thinking, which counts as part of the answer
MOST_WAIT = 8.0  # seconds; when a longer break is asked for, the person hears about it
# On top of the ones Freefall knows: a slow request, and a full house.
BUSY = frozenset({408, 529})
CHANGE = "~/miracle-agent/miracle brain"  # the command that chooses, and asks for keys


class Declined(ProviderError):
    """The answer was stopped because of what was asked. Asking again changes nothing."""


class UsedUp(ProviderError):
    """A plan has nothing left for now. `until` is when it has again, in seconds
    since 1970, or None when nobody says."""

    def __init__(self, *args: object, until: float | None = None):
        super().__init__(*args)
        self.until = until


class SignedOut(ProviderError):
    """Nobody is signed in, or not any more."""


class NoLine(ProviderError):
    """There was nobody to ask."""


class Thinker:
    """One of them. `name` is how it is called in a sentence."""

    name = ""
    base_url = ""
    space = PIXELS  # how it writes places in the picture

    def __init__(self) -> None:
        self.timing = StreamTiming()
        self.kept = 0  # tokens of the last request that were still known there

    def ask(self, system: str, text: str, *, images: Sequence[Frame] = (), most: int = 600) -> AsyncIterator[str]:
        """The answer, piece by piece."""
        raise NotImplementedError

    async def ready(self, system: str) -> None:
        """Somebody has begun to speak. What can be done before the question is
        done now, and what goes wrong with it shows when the question comes."""
        await warm(self.base_url)

    async def close(self) -> None:
        """Nobody asks any more."""

    # ------------------------------------------------- what went wrong, in words
    @property
    def not_let_in(self) -> str:
        return f"{self.name} didn't accept your key. For a new one, in Terminal: {CHANGE}"

    @property
    def no_credit(self) -> str:
        return f"Your credit at {self.name} is used up."

    @property
    def no_model(self) -> str:
        return f"{self.name} doesn't have this model any more."

    @property
    def nobody_there(self) -> str:
        return f"I can't reach {self.name}. Is the internet on?"

    def in_words(self, error: BaseException) -> str:
        """What happened, for the person, and what helps."""
        status = getattr(error, "status", None)
        match error:
            case Declined():
                return f"{self.name} won't help with this one. Try saying it in another way."
            case UsedUp():
                until = f" until {clock(error.until)}" if error.until else " for now"
                return f"Your {self.name} plan is used up{until}. To use another one, in Terminal: {CHANGE}"
            case SignedOut():
                return f"You aren't signed in to {self.name} any more. In Terminal: {CHANGE}"
            case NoLine():
                return self.nobody_there
        if status == 402:
            return self.no_credit
        if status in (401, 403):
            return self.not_let_in
        if status == 404:
            return self.no_model
        if status == 429:
            return f"That was too much for your {self.name} account at once. Try again in a minute."
        if status in BUSY or isinstance(status, int) and status >= 500:
            return f"{self.name} is very busy right now. Try again in a minute."
        if status is None and blip_delay(error) is not None:
            return self.nobody_there
        return f"{self.name} couldn't answer: {str(error)[:160]}"


def clock(when: float, now: datetime | None = None) -> str:
    """A time today, or a day and a time."""
    then, now = datetime.fromtimestamp(when), now or datetime.now()
    at = f"{then:%I:%M %p}".lstrip("0")
    return at if then.date() == now.date() else f"{then:%A}, {at}"


def again_in(error: BaseException) -> float | None:
    """Seconds until the same request has a chance, or None when it has none."""
    if isinstance(error, (Declined, UsedUp, SignedOut)):
        return None
    status = getattr(error, "status", None)
    asked = getattr(error, "retry_after", None)
    if asked is not None and asked > MOST_WAIT:
        return None
    if status in BUSY or isinstance(error, NoLine):
        return asked if asked is not None else 1.0
    return blip_delay(error)
