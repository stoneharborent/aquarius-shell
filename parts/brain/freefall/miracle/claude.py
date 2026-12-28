"""Claude, the way this agent talks to it: one picture and one text in, short
lines out, and every failure in words a person can do something with.

Freefall's own adapter is not used because this one needs three things it
doesn't have: little thinking (the person is waiting), the instructions kept
at Claude between two requests, and a word for a request that was declined.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Sequence
from contextlib import aclosing

from ..providers._http import sse_json
from ..providers.base import ProviderError, StreamTiming, blip_delay
from ..types import Frame

VERSION = "2026-10-21"
ROOM = 2048  # tokens for thinking, which counts as part of the answer
MOST_WAIT = 8.0  # seconds; when Claude asks for a longer break, the person hears about it
# On top of the ones Freefall knows: a slow request, and Claude being full.
BUSY = frozenset({408, 529})
# An answer can break off with an error too. Then there is only a name for it.
STATUS = {"rate_limit_error": 429, "api_error": 500, "timeout_error": 504, "overloaded_error": 529}


class Declined(ProviderError):
    """Claude's safety check stopped the answer. Asking again changes nothing."""


class Claude:
    def __init__(self, model: str, key: str | None, base_url: str, *, effort: str = "low", thinks: bool = True):
        self.model = model
        self.key = key
        self.base_url = base_url
        self.effort = effort
        self.thinks = thinks
        self.timing = StreamTiming()
        self.kept = 0  # tokens of the last request that Claude still had

    def payload(self, system: str, text: str, images: Sequence[Frame], most: int) -> dict:
        pictures = [
            {"type": "image", "source": {"type": "base64", "media_type": f.mime, "data": f.b64()}} for f in images
        ]
        body = {
            "model": self.model,
            "max_tokens": most + ROOM,
            "output_config": {"effort": self.effort},
            "system": [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            "messages": [{"role": "user", "content": [*pictures, {"type": "text", "text": text}]}],
            "stream": True,
        }
        # The larger models refuse to be told not to think.
        if not self.thinks and self.model.startswith("claude-haiku-"):
            body["thinking"] = {"type": "disabled"}
        return body

    async def ask(
        self, system: str, text: str, *, images: Sequence[Frame] = (), most: int = 600
    ) -> AsyncIterator[str]:
        """The answer, piece by piece."""
        self.timing = StreamTiming()
        self.kept = 0
        events = sse_json(
            f"{self.base_url}/messages",
            headers={"x-api-key": self.key or "", "anthropic-version": VERSION, "content-type": "application/json"},
            payload=self.payload(system, text, images, most),
            timing=self.timing,
            base_url=self.base_url,
            last=lambda ev: ev.get("type") == "message_stop",
        )
        async with aclosing(events):  # when nobody wants the rest, the line is closed at once
            async for ev in events:
                match ev.get("type"):
                    case "message_start":
                        self._count((ev.get("message") or {}).get("usage") or {})
                    case "content_block_delta":
                        piece = (ev.get("delta") or {}).get("text")  # a thinking block has none
                        if isinstance(piece, str) and piece:
                            self.timing.mark_token()
                            yield piece
                    case "message_delta":
                        self.timing.output_tokens = (ev.get("usage") or {}).get("output_tokens")
                        reason = (ev.get("delta") or {}).get("stop_reason")
                        self.timing.truncated = reason == "max_tokens"
                        if reason == "refusal":
                            raise Declined("Claude declined this request")
                    case "error":
                        error = ev.get("error") or {}
                        kind = str(error.get("type") or "error")
                        raise ProviderError(f"{kind}: {error.get('message') or 'no reason'}", status=STATUS.get(kind))
                    case "message_stop":
                        self.timing.mark_done()
                        return
        raise ProviderError("the answer broke off", status=503)

    def _count(self, usage: dict) -> None:
        self.kept = usage.get("cache_read_input_tokens") or 0
        new = (usage.get("input_tokens") or 0) + (usage.get("cache_creation_input_tokens") or 0)
        self.timing.input_tokens = new + self.kept


def again_in(error: BaseException) -> float | None:
    """Seconds until the same request has a chance, or None when it has none."""
    status = getattr(error, "status", None)
    asked = getattr(error, "retry_after", None)
    if asked is not None and asked > MOST_WAIT:
        return None
    if status in BUSY:
        return asked if asked is not None else 1.0
    return blip_delay(error)


def in_words(error: BaseException) -> str:
    """What happened, for the person, and what helps."""
    status = getattr(error, "status", None)
    said = str(error).lower()
    if isinstance(error, Declined):
        return "Claude won't help with this one. Try saying it in another way."
    if status == 402 or "credit balance" in said or "billing" in said:
        return "Your credit at Claude is used up. Add some at platform.claude.com, under Billing."
    if "not scoped to a workspace" in said:
        return "This key is for your whole organization. Make one at platform.claude.com with a workspace as its scope."
    if status in (401, 403):
        return "Claude didn't accept your key. Make a new one at platform.claude.com and give it to me."
    if status == 404:
        return "Claude doesn't have this model any more."
    if status == 429:
        return "That was too much for your Claude account at once. Try again in a minute."
    if status in BUSY or isinstance(status, int) and status >= 500:
        return "Claude is very busy right now. Try again in a minute."
    if status is None and blip_delay(error) is not None:
        return "I can't reach Claude. Is the internet on?"
    return f"Claude couldn't answer: {str(error)[:160]}"
