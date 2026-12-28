"""Claude with a key.

Freefall's own adapter is not used because this one needs three things it
doesn't have: little thinking (the person is waiting), the instructions kept
at Claude between two requests, and a word for a request that was declined.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Sequence
from contextlib import aclosing

from ..providers._http import sse_json
from ..providers.base import ProviderError, StreamTiming
from ..types import Frame
from .asking import ROOM, Declined, Thinker

VERSION = "2026-10-21"
# An answer can break off with an error too. Then there is only a name for it.
STATUS = {"rate_limit_error": 429, "api_error": 500, "timeout_error": 504, "overloaded_error": 529}
WIDE = "This key is for your whole organization. Make one at platform.claude.com with a workspace as its scope."


class Claude(Thinker):
    name = "Claude"
    no_credit = "Your credit at Claude is used up. Add some at platform.claude.com, under Billing."

    def __init__(self, model: str, key: str, base_url: str, *, effort: str = "low", thinks: bool = True):
        super().__init__()
        self.model = model
        self.key = key
        self.base_url = base_url
        self.effort = effort
        self.thinks = thinks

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

    async def ask(self, system: str, text: str, *, images: Sequence[Frame] = (), most: int = 600) -> AsyncIterator[str]:
        self.timing = StreamTiming()
        self.kept = 0
        events = sse_json(
            f"{self.base_url}/messages",
            headers={"x-api-key": self.key, "anthropic-version": VERSION, "content-type": "application/json"},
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

    def in_words(self, error: BaseException) -> str:
        said = str(error).lower()
        if "credit balance" in said or "billing" in said:
            return self.no_credit
        if "not scoped to a workspace" in said:
            return WIDE
        return super().in_words(error)
