"""How our agent talks to Claude: what is sent, what is read, and the words
for everything that can go wrong. A small server on this computer answers."""

import asyncio
import json
from contextlib import asynccontextmanager

import httpx
import pytest

from freefall.miracle.asking import ROOM, Declined, again_in
from freefall.miracle.claude import Claude
from freefall.providers.base import ProviderError
from freefall.types import Frame

PICTURE = Frame(b"\xff\xd8 a picture", 1204, 753, 0.0)


def event(kind, **more):
    return f"event: {kind}\ndata: {json.dumps(dict(type=kind, **more))}\n\n"


def answer(*pieces, stop="end_turn", usage=None, end=True):
    """What Claude streams: it thinks first (without telling what), then writes."""
    usage = usage or dict(input_tokens=40, cache_read_input_tokens=1000, cache_creation_input_tokens=0, output_tokens=1)
    parts = [
        event("message_start", message=dict(id="msg_1", role="assistant", content=[], usage=usage)),
        event("content_block_start", index=0, content_block=dict(type="thinking", thinking="", signature="")),
        event("ping"),
        event("content_block_delta", index=0, delta=dict(type="signature_delta", signature="abc")),
        event("content_block_stop", index=0),
        event("content_block_start", index=1, content_block=dict(type="text", text="")),
        *(event("content_block_delta", index=1, delta=dict(type="text_delta", text=p)) for p in pieces),
    ]
    if end:
        parts += [
            event("content_block_stop", index=1),
            event("message_delta", delta=dict(stop_reason=stop, stop_sequence=None), usage=dict(output_tokens=17)),
            event("message_stop"),
        ]
    return "".join(parts)


@asynccontextmanager
async def server(*replies):
    """Answers one request after another with (status, headers, body)."""
    asked = []

    async def serve(reader, writer):
        head = (await reader.readuntil(b"\r\n\r\n")).decode()
        lines = head.split("\r\n")
        headers = {k.lower(): v.strip() for k, _, v in (x.partition(":") for x in lines[1:]) if k}
        body = await reader.readexactly(int(headers["content-length"]))
        asked.append((lines[0], headers, json.loads(body)))
        status, more, text = replies[min(len(asked), len(replies)) - 1]
        data = text.encode()
        kind = "text/event-stream" if status == 200 else "application/json"
        out = [f"HTTP/1.1 {status} x", f"content-type: {kind}", f"content-length: {len(data)}", "connection: close"]
        out += [f"{k}: {v}" for k, v in more.items()]
        writer.write("\r\n".join(out).encode() + b"\r\n\r\n" + data)
        await writer.drain()
        writer.close()

    async with await asyncio.start_server(serve, "127.0.0.1", 0) as s:
        yield f"http://127.0.0.1:{s.sockets[0].getsockname()[1]}/v1", asked


async def ask(claude, *args, **kw):
    return [p async for p in claude.ask(*args, **kw)]


def in_words(error):
    return Claude("claude-haiku-5-5", "k", "https://x").in_words(error)


def test_what_is_sent_and_what_comes_back():
    async def run():
        async with server((200, {}, answer('open "Calc', 'ulator"\npress escape\n'))) as (url, asked):
            c = Claude("claude-haiku-5-5", "a-key", url)
            pieces = await ask(c, "the rules", "the turn", images=(PICTURE,), most=600)
            assert "".join(pieces) == 'open "Calculator"\npress escape\n'
            assert (c.timing.input_tokens, c.timing.output_tokens, c.kept) == (1040, 17, 1000)
            assert c.timing.first_token_at >= c.timing.request_start and not c.timing.truncated
        ((line, headers, body),) = asked
        assert line.startswith("POST /v1/messages ")
        assert headers["x-api-key"] == "a-key" and headers["anthropic-version"] == "2026-10-21"
        assert body["model"] == "claude-haiku-5-5" and body["stream"] is True
        assert body["max_tokens"] == 600 + ROOM
        assert body["output_config"] == {"effort": "low"}
        assert body["system"] == [{"type": "text", "text": "the rules", "cache_control": {"type": "ephemeral"}}]
        (message,) = body["messages"]
        assert [part["type"] for part in message["content"]] == ["image", "text"]
        assert message["content"][0]["source"]["media_type"] == "image/jpeg"
        assert message["content"][1]["text"] == "the turn"
        # These are refused by the newer models, whatever they say.
        assert not {"temperature", "top_p", "top_k", "thinking", "fallbacks"} & set(body)

    asyncio.run(run())


def test_only_the_small_model_can_be_told_not_to_think():
    small = Claude("claude-haiku-5-5", "k", "http://x", thinks=False).payload("s", "t", (), 20)
    assert small["thinking"] == {"type": "disabled"}
    large = Claude("claude-opus-5-6", "k", "http://x", thinks=False).payload("s", "t", (), 20)
    assert "thinking" not in large


def test_an_answer_that_was_cut_off_says_so():
    async def run():
        async with server((200, {}, answer("type #4 \"buy two", stop="max_tokens"))) as (url, _):
            c = Claude("claude-haiku-5-5", "k", url)
            assert await ask(c, "s", "t") == ['type #4 "buy two']
            assert c.timing.truncated

    asyncio.run(run())


def test_a_declined_request_is_not_asked_again():
    async def run():
        async with server((200, {}, answer(stop="refusal"))) as (url, _):
            with pytest.raises(Declined) as e:
                await ask(Claude("claude-haiku-5-5", "k", url), "s", "t")
        assert again_in(e.value) is None
        assert in_words(e.value) == "Claude won't help with this one. Try saying it in another way."

    asyncio.run(run())


def error(kind, message="x"):
    return json.dumps(dict(type="error", error=dict(type=kind, message=message)))


@pytest.mark.parametrize(
    ("status", "headers", "body", "again", "words"),
    [
        (401, {}, error("authentication_error", "invalid x-api-key"), None, "Claude didn't accept your key."),
        (402, {}, error("billing_error", "no credit"), None, "Your credit at Claude is used up."),
        (400, {}, error("invalid_request_error", "This API key is not scoped to a workspace"), None, "This key is for"),
        (400, {}, error("invalid_request_error", "Your credit balance is too low"), None, "Your credit at Claude"),
        (404, {}, error("not_found_error", "model: x"), None, "Claude doesn't have this model any more."),
        (429, {"retry-after": "3"}, error("rate_limit_error"), 3.0, "That was too much for your Claude account"),
        (429, {"retry-after": "60"}, error("rate_limit_error"), None, "That was too much for your Claude account"),
        (529, {}, error("overloaded_error"), 1.0, "Claude is very busy right now."),
        (400, {}, error("invalid_request_error", "messages: too long"), None, "Claude couldn't answer: HTTP 400"),
    ],
)
def test_every_refusal_has_its_words(status, headers, body, again, words):
    async def run():
        async with server((status, headers, body)) as (url, _):
            with pytest.raises(ProviderError) as e:
                await ask(Claude("claude-haiku-5-5", "k", url), "s", "t")
        assert again_in(e.value) == again
        assert in_words(e.value).startswith(words)

    asyncio.run(run())


def test_an_error_in_the_middle_and_an_answer_that_breaks_off():
    async def run():
        broken = answer("press esc", end=False) + event("error", error=dict(type="overloaded_error", message="busy"))
        async with server((200, {}, broken), (200, {}, answer("press esc", end=False))) as (url, _):
            c = Claude("claude-haiku-5-5", "k", url)
            for words in ("overloaded_error: busy", "the answer broke off"):
                got = []
                with pytest.raises(ProviderError, match=words) as e:
                    async for piece in c.ask("s", "t"):
                        got.append(piece)
                assert got == ["press esc"]
                assert again_in(e.value) is not None
                assert in_words(e.value).startswith("Claude is very busy")

    asyncio.run(run())


def test_without_internet():
    async def run():
        with pytest.raises(httpx.ConnectError) as e:
            await ask(Claude("claude-haiku-5-5", "k", "http://127.0.0.1:9/v1"), "s", "t")
        assert again_in(e.value) is not None
        assert in_words(e.value) == "I can't reach Claude. Is the internet on?"

    asyncio.run(run())
