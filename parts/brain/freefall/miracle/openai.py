"""OpenAI with a key, through its Responses API. chatgpt.py does the same with a plan.

Freefall's own adapter always sends a limit for the answer, which a plan
refuses, and it takes an answer that was cut off for a failure.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Sequence
from contextlib import aclosing

from ..providers._http import sse_json
from ..providers.base import ProviderError, StreamTiming
from ..types import Frame
from .asking import ROOM, Declined, Thinker

ENDS = frozenset({"response.completed", "response.incomplete", "response.failed", "error"})
# An answer can break off with an error too. Then there is only a name for it.
STATUS = {"rate_limit_exceeded": 429, "server_error": 500, "server_is_overloaded": 503, "slow_down": 503}
# What it calls a question that it doesn't want to answer.
FLAGGED = ("invalid_prompt", "content_policy_violation", "content_filter", "cyber_policy")
UNPAID = ("insufficient_quota", "billing_hard_limit_reached", "billing_not_active")


class OpenAI(Thinker):
    name = "OpenAI"
    no_credit = "Your credit at OpenAI is used up. Add some at platform.openai.com, under Billing."

    def __init__(self, model: str, key: str, base_url: str, *, effort: str = "low"):
        super().__init__()
        self.model = model
        self.key = key
        self.base_url = base_url
        self.effort = effort

    async def token(self) -> str:
        return self.key

    def payload(self, system: str, text: str, images: Sequence[Frame], most: int) -> dict:
        # Our pictures are small enough to stay as they are with this detail, so places in them stay right.
        pictures = [{"type": "input_image", "image_url": f.data_url(), "detail": "high"} for f in images]
        return {
            "model": self.model,
            # As a message and not as `instructions`: newer models read those last, and then nothing is kept.
            "input": [
                {"role": "developer", "content": system},
                {"role": "user", "content": [*pictures, {"type": "input_text", "text": text}]},
            ],
            "reasoning": {"effort": self.effort},
            "max_output_tokens": most + ROOM,
            "store": False,
            "stream": True,
        }

    async def ask(self, system: str, text: str, *, images: Sequence[Frame] = (), most: int = 600) -> AsyncIterator[str]:
        self.timing = StreamTiming()
        self.kept = 0
        token = await self.token()
        events = sse_json(
            f"{self.base_url}/responses",
            headers={"authorization": f"Bearer {token}", "content-type": "application/json"},
            payload=self.payload(system, text, images, most),
            timing=self.timing,
            base_url=self.base_url,
            last=lambda ev: ev.get("type") in ENDS,
        )
        problem = ProviderError("the answer broke off", status=503)
        try:
            async with aclosing(events):  # when nobody wants the rest, the line is closed at once
                async for ev in events:
                    match ev.get("type"):
                        case "response.output_text.delta":
                            piece = ev.get("delta")
                            if isinstance(piece, str) and piece:
                                self.timing.mark_token()
                                yield piece
                        case "response.refusal.delta" | "response.refusal.done":
                            raise Declined("OpenAI declined this request")
                        case "response.completed" | "response.incomplete" as end:
                            answer = ev.get("response") or {}
                            self._count(answer.get("usage") or {})
                            if end == "response.incomplete":
                                why = (answer.get("incomplete_details") or {}).get("reason")
                                if why != "max_output_tokens":
                                    raise ProviderError(f"the answer is not complete: {why}", status=503)
                                self.timing.truncated = True
                            self.timing.mark_done()
                            return
                        case "response.failed":
                            raise failure((ev.get("response") or {}).get("error") or {})
                        case "error":
                            raise failure(ev.get("error") or ev)
        except ProviderError as error:
            problem = self.better(error)
        raise problem  # out here it doesn't bring the first one along, which again_in would see

    def better(self, error: ProviderError) -> ProviderError:
        """Some only say in their text what kind of error they are."""
        said = str(error)
        if isinstance(error, Declined):
            return error
        if any(word in said for word in FLAGGED):
            return Declined(said)
        if any(word in said for word in UNPAID):
            return ProviderError(said, status=402)
        return error

    def _count(self, usage: dict) -> None:
        self.kept = (usage.get("input_tokens_details") or {}).get("cached_tokens") or 0
        self.timing.input_tokens = usage.get("input_tokens")
        self.timing.output_tokens = usage.get("output_tokens")


def failure(error: dict) -> ProviderError:
    code = str(error.get("code") or error.get("type") or "error")
    return ProviderError(f"{code}: {error.get('message') or 'no reason'}", status=STATUS.get(code))
