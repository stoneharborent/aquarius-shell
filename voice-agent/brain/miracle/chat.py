"""Everybody else: Google, and any address that speaks the older language of
OpenAI's API, Chat Completions. OpenRouter does, and so do Ollama, LM Studio and
other programs that keep the model on a computer of one's own.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Sequence
from contextlib import aclosing
from urllib.parse import urlsplit

from ..commands import model_space
from ..providers._http import sse_json
from ..providers.base import ProviderError, StreamTiming
from ..types import Frame
from .asking import CHANGE, ROOM, Declined, Thinker

OLLAMA = 11434  # its port
BLIND = ("image input", "support image", "support vision", "multimodal", "mmproj", "vision is not")
NOT_FREE = "Google gives no more for free right now. Try again later, or turn on billing at aistudio.google.com."


class Chat(Thinker):
    def __init__(self, name: str, model: str, key: str, base_url: str, more: dict | None = None):
        """`more` goes along with every request: how little to think, in the words of this address."""
        super().__init__()
        self.name = name
        self.model = model
        self.key = key
        self.base_url = base_url
        self.more = more or {}
        self.space = model_space(model)

    def payload(self, system: str, text: str, images: Sequence[Frame], most: int) -> dict:
        pictures = [{"type": "image_url", "image_url": {"url": f.data_url()}} for f in images]
        return {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": [*pictures, {"type": "text", "text": text}] if pictures else text},
            ],
            "max_tokens": most + ROOM,
            "stream": True,
            "stream_options": {"include_usage": True},
            **self.more,
        }

    async def ask(self, system: str, text: str, *, images: Sequence[Frame] = (), most: int = 600) -> AsyncIterator[str]:
        self.timing = StreamTiming()
        self.kept = 0
        reason = None
        headers = {"content-type": "application/json"}
        if self.key:
            headers["authorization"] = f"Bearer {self.key}"
        events = sse_json(
            f"{self.base_url}/chat/completions",
            headers=headers,
            payload=self.payload(system, text, images, most),
            timing=self.timing,
            base_url=self.base_url,
        )
        async with aclosing(events):  # when nobody wants the rest, the line is closed at once
            async for ev in events:
                if error := ev.get("error"):
                    raise failure(error)
                for choice in ev.get("choices") or []:
                    piece = (choice.get("delta") or {}).get("content")
                    if isinstance(piece, str) and piece:
                        self.timing.mark_token()
                        yield piece
                    reason = choice.get("finish_reason") or reason
                if usage := ev.get("usage"):
                    self.kept = (usage.get("prompt_tokens_details") or {}).get("cached_tokens") or 0
                    self.timing.input_tokens = usage.get("prompt_tokens")
                    self.timing.output_tokens = usage.get("completion_tokens")
        if reason == "content_filter":
            raise Declined(f"{self.name} declined this request")
        if reason is None:
            raise ProviderError("the answer broke off", status=503)
        self.timing.truncated = reason == "length"
        self.timing.mark_done()

    # --------------------------------------------------------------- in words
    @property
    def no_model(self) -> str:
        return f"{self.name} doesn't have the model {self.model}. For another one, in Terminal: {CHANGE}"

    @property
    def nobody_there(self) -> str:
        if self.base_url.startswith("https:"):
            return super().nobody_there
        return f"Nobody answers at {self.name}. Is the program with the model running there?"

    def in_words(self, error: BaseException) -> str:
        said = str(error).lower()
        if "api key not valid" in said or "api_key_invalid" in said:  # Google calls that a bad request
            return self.not_let_in
        if getattr(error, "status", None) == 429 and "free_tier" in said:
            return NOT_FREE
        if any(word in said for word in BLIND):
            return f"The model {self.model} can't see pictures, and I need that. For another one, in Terminal: {CHANGE}"
        return super().in_words(error)


def failure(error: object) -> ProviderError:
    """An error in the middle of an answer."""
    if not isinstance(error, dict):
        return ProviderError(str(error)[:300], status=503)
    code = error.get("code")
    said = str(error.get("message") or code or "no reason")[:300]
    return ProviderError(said, status=code if isinstance(code, int) else None)


def little_thinking(base_url: str) -> dict:
    """How this address is told to think little, if we know that."""
    at = urlsplit(base_url)
    if at.port == OLLAMA:
        return {"reasoning_effort": "none"}
    if at.hostname == "openrouter.ai":
        return {"reasoning": {"effort": "low"}}
    return {}
