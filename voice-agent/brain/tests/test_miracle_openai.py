"""OpenAI with a key and with a ChatGPT plan: what is sent and read, how the
sign-in goes, and the words for everything that can go wrong."""

import asyncio
import base64
import hashlib
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit
from urllib.request import urlopen

import pytest
from test_miracle_claude import PICTURE, ask, event, server

from freefall.miracle import chatgpt, keyring
from freefall.miracle.asking import ROOM, Declined, SignedOut, UsedUp, again_in
from freefall.miracle.chatgpt import ChatGPT, NotSignedIn, Passes
from freefall.miracle.openai import OpenAI
from freefall.providers.base import ProviderError

USAGE = dict(input_tokens=2600, input_tokens_details=dict(cached_tokens=1280), output_tokens=31)


def answer(*pieces, end="response.completed", **more):
    """What OpenAI streams: it thinks first (without telling what), then writes."""
    parts = [
        event("response.created", response=dict(id="resp_1", status="in_progress")),
        event("response.output_item.added", output_index=0, item=dict(type="reasoning", summary=[])),
        event("response.output_item.done", output_index=0, item=dict(type="reasoning", summary=[])),
        event("response.output_item.added", output_index=1, item=dict(type="message", role="assistant", content=[])),
        *(event("response.output_text.delta", output_index=1, content_index=0, delta=p) for p in pieces),
    ]
    if end:
        parts.append(event(end, response=dict(id="resp_1", usage=USAGE, **more)))
    return "".join(parts)


def error(code, message="x", kind="invalid_request_error"):
    return json.dumps(dict(error=dict(message=message, type=kind, param=None, code=code)))


def openai(url="https://x", key="sk-a-key"):
    return OpenAI("gpt-6-luna", key, url)


def test_what_is_sent_and_what_comes_back():
    async def run():
        async with server((200, {}, answer('open "Calc', 'ulator"\n'))) as (url, asked):
            o = openai(url)
            assert await ask(o, "the rules", "the turn", images=(PICTURE,)) == ['open "Calc', 'ulator"\n']
            assert (o.timing.input_tokens, o.timing.output_tokens, o.kept) == (2600, 31, 1280)
            assert o.timing.first_token_at >= o.timing.request_start and not o.timing.truncated
        ((line, headers, body),) = asked
        assert line.startswith("POST /v1/responses ") and headers["authorization"] == "Bearer sk-a-key"
        rules, turn = body.pop("input")
        assert rules == {"role": "developer", "content": "the rules"}
        picture, text = turn["content"]
        # Places in the picture are only right when it isn't made smaller there.
        assert picture["detail"] == "high" and picture["image_url"] == PICTURE.data_url()
        assert turn["role"] == "user" and text == {"type": "input_text", "text": "the turn"}
        assert body == {
            "model": "gpt-6-luna", "reasoning": {"effort": "low"}, "max_output_tokens": 600 + ROOM,
            "store": False, "stream": True,
        }  # fmt: skip

    asyncio.run(run())


def test_an_answer_that_was_cut_off_and_one_that_was_declined():
    cut = answer("type #4", end="response.incomplete", incomplete_details=dict(reason="max_output_tokens"))
    refused = answer(end="") + event("response.refusal.delta", output_index=1, delta="I can't help")

    async def run():
        async with server((200, {}, cut), (200, {}, refused)) as (url, _):
            o = openai(url)
            assert await ask(o, "s", "t") == ["type #4"] and o.timing.truncated
            with pytest.raises(Declined) as e:
                await ask(o, "s", "t")
        assert again_in(e.value) is None and o.in_words(e.value).startswith("OpenAI won't help with this one.")

    asyncio.run(run())


@pytest.mark.parametrize(
    ("status", "headers", "body", "again", "words"),
    [
        (401, {}, error("invalid_api_key", "Incorrect API key provided"), None, "OpenAI didn't accept your key."),
        (
            429,
            {},
            error("insufficient_quota", "You exceeded your current quota"),
            None,
            "Your credit at OpenAI is used",
        ),
        (429, {}, error("billing_not_active", "Your account is not active"), None, "Your credit at OpenAI is used"),
        (429, {"retry-after": "2"}, error("rate_limit_exceeded"), 2.0, "That was too much for your OpenAI account"),
        (404, {}, error("model_not_found", "no such model"), None, "OpenAI doesn't have this model any more."),
        (400, {}, error("invalid_prompt", "flagged"), None, "OpenAI won't help with this one."),
        (503, {}, error("server_is_overloaded"), 1.0, "OpenAI is very busy right now."),
        (400, {}, error("unknown_parameter", "Unknown parameter"), None, "OpenAI couldn't answer: HTTP 400"),
    ],
)
def test_every_refusal_has_its_words(status, headers, body, again, words):
    async def run():
        async with server((status, headers, body)) as (url, _):
            with pytest.raises(ProviderError) as e:
                await ask(openai(url), "s", "t")
        assert again_in(e.value) == again and openai().in_words(e.value).startswith(words)

    asyncio.run(run())


def test_an_error_in_the_middle_and_an_answer_that_breaks_off():
    failed = answer("press esc", end="response.failed", error=dict(code="server_error", message="oh"))
    plain = answer("press esc", end="") + event("error", code="rate_limit_exceeded", message="slowly")

    async def run():
        async with server(*((200, {}, x) for x in (failed, plain, answer("press esc", end="")))) as (url, _):
            for words in ("server_error: oh", "rate_limit_exceeded: slowly", "the answer broke off"):
                got = []
                with pytest.raises(ProviderError, match=words) as e:
                    async for piece in openai(url).ask("s", "t"):
                        got.append(piece)
                assert got == ["press esc"] and again_in(e.value) == 1.0

    asyncio.run(run())


# --------------------------------------------------------------- with a plan
class Page:
    """OpenAI's sign-in and its API, on this computer. It keeps to what
    developers.openai.com/siwc/token-sharing-open-source says."""

    def __init__(self):
        page = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *_):
                pass

            def reply(self, status, text, kind="application/json"):
                data = text.encode()
                self.send_response(status)
                self.send_header("content-type", kind)
                self.send_header("content-length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_HEAD(self):
                self.reply(200, "")

            def do_GET(self):
                at = urlsplit(self.path)
                if at.path == "/.well-known/openid-configuration":
                    self.reply(200, json.dumps({"revocation_endpoint": page.revocation or f"{page.url}/revoke"}))
                elif at.path == "/v1/models":
                    assert self.headers["authorization"] == f"Bearer {page.access}"
                    self.reply(200, json.dumps({"models": page.models}))

            def do_POST(self):
                body = self.rfile.read(int(self.headers["content-length"])).decode()
                if self.path == "/v1/responses":
                    page.requests.append((self.headers["authorization"], json.loads(body)))
                    status, text = page.answers.pop(0) if page.answers else (200, answer("yes"))
                    if self.headers["authorization"] != f"Bearer {page.access}":
                        status, text = 401, error("token_expired")
                    return self.reply(status, text, "text/event-stream" if status == 200 else "application/json")
                form = {k: v[0] for k, v in parse_qs(body).items()}
                page.forms.append((self.path, form))
                if self.path == "/revoke":
                    return self.reply(200, "")
                self.reply(*page.token(form))

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        self.number = 0
        self.access = self.refresh = ""
        self.asked = {}  # what the person's browser was sent with
        self.forms, self.requests, self.answers = [], [], []
        self.models = []
        self.revocation = ""
        self.id_token = {}  # what is wrong in it
        self.lost = {}  # what is missing in the answer
        self.life = 3600
        threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True).start()

    def token(self, form):
        if form["grant_type"] == "refresh_token":
            time.sleep(0.05)
            if form["refresh_token"] != self.refresh:
                self.access = self.refresh = ""  # somebody has shown it twice: all of it ends
                return 400, json.dumps({"error": "refresh_token_reused"})
        else:
            proof = base64.urlsafe_b64encode(hashlib.sha256(form["code_verifier"].encode()).digest()).decode()
            assert form["code"] == "the-code" and proof.rstrip("=") == self.asked["code_challenge"]
            assert form["redirect_uri"] == self.asked["redirect_uri"]
        assert form["client_id"] == "app_123" and form["resource"] == "https://api.openai.com/v1"
        self.number += 1
        self.access, self.refresh = f"access-{self.number}", f"refresh-{self.number}"
        says = dict(iss=self.url, aud=["app_123"], nonce=self.asked.get("nonce"), exp=time.time() + 600)
        middle = base64.urlsafe_b64encode(json.dumps(says | self.id_token).encode()).decode().rstrip("=")
        whole = dict(
            access_token=self.access, refresh_token=self.refresh, expires_in=self.life, token_type="Bearer",
            id_token=f"x.{middle}.y", scope=chatgpt.SCOPES,
        )  # fmt: skip
        return 200, json.dumps({k: self.lost.get(k, v) for k, v in whole.items()})

    def person(self, **says):
        """Somebody who opens the page and decides there."""

        def show(url):
            at = urlsplit(url)
            assert f"{at.scheme}://{at.netloc}" == self.url and at.path == "/api/accounts/authorize"
            self.asked = {k: v[0] for k, v in parse_qs(at.query).items()}
            what = dict(code="the-code", client_id="app_123", state=self.asked["state"]) | says
            query = "&".join(f"{k}={v}" for k, v in what.items() if v)
            back = self.asked["redirect_uri"]

            def browser():
                with pytest.raises(OSError):  # any page can knock at this door, but doesn't know the word
                    urlopen(f"{back}?code=evil&state=guess")
                self.shown = urlopen(f"{back}?{query}").read().decode()

            threading.Thread(target=browser).start()

        return show


@pytest.fixture
def page():
    p = Page()
    yield p
    p.server.shutdown()
    p.server.server_close()


@pytest.fixture
def ring(monkeypatch):
    """A keyring in the memory."""
    kept = {}
    monkeypatch.setattr(keyring, "get", lambda account: kept.get(account, ""))
    monkeypatch.setattr(keyring, "put", lambda account, secret, about: kept.update({account: secret}))
    monkeypatch.setattr(keyring, "drop", lambda account: kept.pop(account, None))
    return kept


def test_signing_in(page):
    mine = chatgpt.sign_in(page.person(), page.url)
    asked = page.asked
    assert asked["client_id"] == "dynamic_agent_client" and asked["agent_name_hint"] == "Miracle"
    assert asked["response_type"] == "code" and asked["code_challenge_method"] == "S256"
    assert asked["resource"] == "https://api.openai.com/v1" and "chatgpt.tokens.use.direct" in asked["scope"].split()
    assert asked["redirect_uri"].startswith("http://127.0.0.1:") and asked["redirect_uri"].endswith("/auth/callback")
    assert mine["client"] == "app_123" and mine["host"] == asked["ext_agent_host_id"]
    assert (mine["access"], mine["refresh"]) == ("access-1", "refresh-1") and mine["until"] > time.time() + 3500
    time.sleep(0.05)
    assert "You can close this page" in page.shown
    # The second time it is the same app on the same computer. OpenAI may leave its name out then.
    again = chatgpt.sign_in(page.person(client_id=None), page.url, mine)
    assert page.asked["client_id"] == "app_123" and "agent_name_hint" not in page.asked
    assert again["host"] == mine["host"] and again["client"] == "app_123" and again["refresh"] == "refresh-2"


def test_a_sign_in_that_does_not_work_out(page, monkeypatch):
    def words(person, before=None):
        with pytest.raises(NotSignedIn) as e:
            chatgpt.sign_in(person, page.url, before)
        return str(e.value)

    assert words(page.person(code=None, error="access_denied")) == "You said no on ChatGPT's page."
    assert words(page.person(code=None, error="server_error")) == "ChatGPT says no: server_error"
    assert words(page.person(client_id=None)) == chatgpt.STRANGE
    assert words(page.person(), {"client": "app_9", "host": "h"}) == chatgpt.STRANGE
    for wrong in ({"nonce": "other"}, {"aud": "app_9"}, {"iss": "https://example.com"}, {"exp": 5}):
        page.id_token = wrong
        assert words(page.person()) == chatgpt.STRANGE
    page.id_token = {}
    page.lost = {"scope": "openid profile"}
    assert "allow it on ChatGPT's page" in words(page.person())
    page.lost = {"refresh_token": None}
    assert "no lasting sign-in" in words(page.person())
    monkeypatch.setattr(chatgpt, "PATIENCE", 0.05)
    assert words(lambda url: None) == "Nobody signed in, so I stopped waiting."


def signed_in(page, ring, until):
    page.access, page.refresh = "access-0", "refresh-0"
    mine = dict(client="app_123", host="h", access="access-0", refresh="refresh-0", until=time.time() + until)
    ring["chatgpt"] = json.dumps(mine)


def chat(page, folder, passes=None):
    return ChatGPT("gpt-6-luna", passes or Passes(folder, page.url), f"{page.url}/v1")


def test_what_a_plan_gets(page, ring, tmp_path):
    signed_in(page, ring, 3000)
    assert asyncio.run(ask(chat(page, tmp_path), "the rules", "the turn", images=(PICTURE,))) == ["yes"]
    ((who, body),) = page.requests
    assert who == "Bearer access-0" and not page.forms
    # A plan refuses a request with a limit in it.
    assert set(body) == {"model", "input", "reasoning", "store", "stream"} and body["store"] is False


def test_an_old_pass_is_renewed_once(page, ring, tmp_path):
    """Whoever shows the pass for the next pair twice loses the sign-in."""
    signed_in(page, ring, 60)

    async def run():
        first, second = chat(page, tmp_path), chat(page, tmp_path)  # they don't know of each other
        await asyncio.gather(first.ready("s"), second.ready("s"), first.ready("s"))
        assert await ask(first, "s", "t") == await ask(second, "s", "t") == ["yes"]

    asyncio.run(run())
    assert [form["refresh_token"] for _, form in page.forms] == ["refresh-0"]
    kept = json.loads(ring["chatgpt"])
    assert kept["access"] == "access-1" and kept["refresh"] == "refresh-1" and kept["client"] == "app_123"


def test_a_pass_that_ends_before_its_time(page, ring, tmp_path):
    signed_in(page, ring, 3000)
    page.access = "another"  # OpenAI has ended ours
    c = chat(page, tmp_path)

    async def once():
        with pytest.raises(ProviderError) as e:
            await ask(c, "s", "t")
        return e.value

    async def run():
        assert again_in(await once()) == 1.0
        assert await ask(c, "s", "t") == ["yes"] and page.access == "access-1"
        page.access = "another"
        assert again_in(await once()) == 1.0, "an hour later it is worth a try again"
        page.token = lambda form: (200, json.dumps(dict(access_token="also bad", refresh_token="refresh-9")))
        error = await once()
        assert again_in(error) is None and c.in_words(error).startswith("OpenAI doesn't let me use your ChatGPT plan.")

    asyncio.run(run())


def test_a_sign_in_that_is_over(page, ring, tmp_path):
    async def run(words):
        c = chat(page, tmp_path)
        with pytest.raises(SignedOut) as e:
            await ask(c, "s", "t")
        assert again_in(e.value) is None and c.in_words(e.value).startswith(words)

    asyncio.run(run("You aren't signed in to ChatGPT any more. In Terminal: ~/miracle-agent/miracle brain"))
    signed_in(page, ring, 10)
    page.refresh = "somebody else has renewed it"
    asyncio.run(run("You aren't signed in to ChatGPT any more."))


@pytest.mark.parametrize(
    ("status", "code", "kind", "words"),
    [
        (429, "subscription_sharing_usage_limit_exceeded", UsedUp, "ChatGPT gives me no more of your plan right now."),
        (403, "subscription_sharing_user_not_eligible", ProviderError, "OpenAI doesn't let me use your ChatGPT plan."),
        (400, "invalid_prompt", Declined, "ChatGPT won't help with this one."),
    ],
)
def test_what_a_plan_refuses(page, ring, tmp_path, status, code, kind, words):
    signed_in(page, ring, 3000)
    page.answers = [(status, error(code))]
    c = chat(page, tmp_path)
    with pytest.raises(kind) as e:
        asyncio.run(ask(c, "s", "t"))
    assert again_in(e.value) is None and c.in_words(e.value).startswith(words)


def test_which_models_a_plan_has(page):
    page.access = "a"
    page.models = [
        dict(slug="gpt-6-luna", display_name="GPT-6 Luna", visibility="list"),
        dict(slug="gpt-6-inside", visibility="hide"),
        dict(slug="gpt-6-sol", visibility="list"),
    ]
    assert chatgpt.models("a", f"{page.url}/v1") == [("gpt-6-luna", "GPT-6 Luna"), ("gpt-6-sol", "gpt-6-sol")]
    assert chatgpt.models("a", "http://127.0.0.1:9/v1") == []


def test_signing_out(page):
    mine = {"refresh": "refresh-1", "client": "app_123"}
    assert chatgpt.sign_out(mine, page.url)
    assert page.forms == [
        ("/revoke", {"token": "refresh-1", "token_type_hint": "refresh_token", "client_id": "app_123"})
    ]
    page.revocation = "https://example.com/revoke"  # the pass is for OpenAI alone
    assert not chatgpt.sign_out(mine, page.url) and not chatgpt.sign_out({}, page.url)
    assert not chatgpt.sign_out(mine, "http://127.0.0.1:9") and len(page.forms) == 1
