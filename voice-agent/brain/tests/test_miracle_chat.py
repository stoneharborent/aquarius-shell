"""Google, and every address that speaks Chat Completions."""

import asyncio
import json

import pytest
from test_miracle_claude import PICTURE, ask, server

from freefall.commands import NORM1000, PIXELS
from freefall.miracle.asking import ROOM, Declined, again_in
from freefall.miracle.chat import Chat, little_thinking
from freefall.providers.base import ProviderError


def data(**what):
    return f"data: {json.dumps(what)}\n\n"


def answer(*pieces, reason="stop", done=True):
    usage = dict(prompt_tokens=2500, completion_tokens=12, prompt_tokens_details=dict(cached_tokens=900))
    parts = [data(choices=[dict(index=0, delta=dict(role="assistant", content=None))])]
    parts += [data(choices=[dict(index=0, delta=dict(content=p), finish_reason=None)]) for p in pieces]
    if reason:
        parts.append(data(choices=[dict(index=0, delta={}, finish_reason=reason)]))
    return "".join([*parts, data(choices=[], usage=usage), *(["data: [DONE]\n\n"] if done else [])])


def test_what_is_sent_and_what_comes_back():
    async def run():
        async with server((200, {}, answer('open "Calc', 'ulator"\n'))) as (url, asked):
            c = Chat("Google", "gemini-3.8-flash", "a-key", url, {"reasoning_effort": "minimal"})
            assert await ask(c, "the rules", "the turn", images=(PICTURE,)) == ['open "Calc', 'ulator"\n']
            assert (c.timing.input_tokens, c.timing.output_tokens, c.kept) == (2500, 12, 900)
            assert not c.timing.truncated and c.space == NORM1000  # Gemini counts places from 0 to 1000
        ((line, headers, body),) = asked
        assert line.startswith("POST /v1/chat/completions ") and headers["authorization"] == "Bearer a-key"
        rules, turn = body.pop("messages")
        assert rules == {"role": "system", "content": "the rules"}
        assert turn["content"] == [
            {"type": "image_url", "image_url": {"url": PICTURE.data_url()}},
            {"type": "text", "text": "the turn"},
        ]
        assert body == {
            "model": "gemini-3.8-flash", "max_tokens": 600 + ROOM, "stream": True,
            "stream_options": {"include_usage": True}, "reasoning_effort": "minimal",
        }  # fmt: skip

    asyncio.run(run())


def test_a_model_of_ones_own_needs_no_key():
    async def run():
        async with server((200, {}, answer("yes", reason="length", done=False))) as (url, asked):
            c = Chat("192.168.1.20:11434", "gemma4", "", url)
            assert await ask(c, "s", "t", most=20) == ["yes"] and c.timing.truncated and c.space == PIXELS
        ((_, headers, body),) = asked
        assert "authorization" not in headers and body["messages"][1] == {"role": "user", "content": "t"}

    asyncio.run(run())


def test_how_somebody_is_told_to_think_little():
    assert little_thinking("http://192.168.1.20:11434/v1") == {"reasoning_effort": "none"}
    assert little_thinking("https://openrouter.ai/api/v1") == {"reasoning": {"effort": "low"}}
    assert little_thinking("http://localhost:1234/v1") == {} == little_thinking("https://notopenrouter.ai/v1")


def error(message, code=None, status=None):
    return json.dumps(dict(error=dict(message=message, code=code, status=status)))


FREE = "Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20"


@pytest.mark.parametrize(
    ("status", "body", "again", "words"),
    [
        (400, error("API key not valid. Please pass a valid API key.", 400), None, "Google didn't accept your key."),
        (429, error(FREE, 429), 1.0, "Google gives no more for free right now."),
        (429, error("Too many requests", 429), 1.0, "That was too much for your Google account at once."),
        (402, error("This request requires more credits"), None, "Your credit at Google is used up."),
        (404, error('model "x" not found, try pulling it first'), None, "Google doesn't have the model x. For another"),
        (400, error("this model does not support image input"), None, "The model x can't see pictures"),
        (500, error("no mmproj was loaded"), 1.0, "The model x can't see pictures"),
        (503, error("The model is overloaded", 503), 1.0, "Google is very busy right now."),
    ],
)
def test_every_refusal_has_its_words(status, body, again, words):
    async def run():
        async with server((status, {}, body)) as (url, _):
            c = Chat("Google", "x", "k", url)
            with pytest.raises(ProviderError) as e:
                await ask(c, "s", "t")
        assert again_in(e.value) == again and c.in_words(e.value).startswith(words)

    asyncio.run(run())


def test_what_can_go_wrong_in_the_middle():
    async def run():
        replies = (
            answer("press esc", reason="content_filter"),
            answer("press esc", reason=None),
            answer("press esc", reason=None, done=False) + data(error=dict(message="gone", code=502)),
        )
        async with server(*((200, {}, r) for r in replies)) as (url, _):
            c = Chat("Google", "x", "k", url)
            for kind, again, words in (
                (Declined, None, "Google won't help with this one."),
                (ProviderError, 1.0, "Google is very busy right now."),
                (ProviderError, 1.0, "Google is very busy right now."),
            ):
                with pytest.raises(kind) as e:
                    await ask(c, "s", "t")
                assert again_in(e.value) == again and c.in_words(e.value).startswith(words)

    asyncio.run(run())


def test_nobody_there():
    async def words(url):
        c = Chat("the address", "x", "", url)
        with pytest.raises(Exception) as e:
            await ask(c, "s", "t")
        return c.in_words(e.value)

    said = asyncio.run(words("http://127.0.0.1:9/v1"))
    assert said == "Nobody answers at the address. Is the program with the model running there?"
