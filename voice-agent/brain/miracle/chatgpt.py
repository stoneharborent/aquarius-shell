"""OpenAI with the person's ChatGPT plan, through "Sign in with ChatGPT".

OpenAI has that for programs on the person's own computer. The person signs in
on OpenAI's page, in their browser, and lets this one app use their plan. What
comes back is a pass for an hour, and a second one that gets the next pair and
is worth nothing after that. Both are in the keyring and go to OpenAI alone.

How it goes: developers.openai.com/siwc/token-sharing-open-source
"""

from __future__ import annotations

import asyncio
import base64
import fcntl
import hashlib
import json
import secrets
import subprocess
import threading
import time
import uuid
from collections.abc import AsyncIterator, Callable, Iterator, Sequence
from contextlib import aclosing, contextmanager, suppress
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

import httpx

from ..providers.base import ProviderError
from ..types import Frame
from . import keyring
from .asking import CHANGE, NoLine, SignedOut, UsedUp
from .openai import OpenAI

ACCOUNT = "chatgpt"  # in the keyring
ABOUT = "sign-in for ChatGPT"
NAME = "Miracle"  # OpenAI's page tells the person that this app asks
AUTH = "https://auth.openai.com"
FOR = "https://api.openai.com/v1"  # what the passes are good for
PLAN = "chatgpt.tokens.use.direct"
SCOPES = f"openid profile email offline_access resource.invoke {PLAN}"
PORT = 1455
PATIENCE = 600.0  # seconds that the page may stay open
EARLY = 180.0  # seconds before its end a pass is renewed
# With these the sign-in is over, and only a new one helps.
OVER = frozenset(
    "invalid_grant invalid_refresh_token token_expired "
    "refresh_token_expired refresh_token_invalidated refresh_token_reused".split()
)
DONE = "Done. You can close this page and go back to Terminal."
NOT_DONE = "This didn't work out. Go back to Terminal."
STRANGE = "ChatGPT's answer doesn't fit my question, so I didn't take it."
PAGE = """<!doctype html><meta charset="utf-8"><title>Miracle</title>
<body style="font: 18px system-ui; display: grid; place-content: center; height: 90vh; text-align: center">
<p>{}</p>"""


class NotSignedIn(Exception):
    """The sign-in didn't work out. The words are for the person."""


class ChatGPT(OpenAI):
    name = "ChatGPT"

    def __init__(self, model: str, passes: Passes, base_url: str, *, effort: str = "low"):
        super().__init__(model, "", base_url, effort=effort)
        self.passes = passes
        self.refused = False  # the last pass, before its time

    async def ask(self, system: str, text: str, *, images: Sequence[Frame] = (), most: int = 600) -> AsyncIterator[str]:
        async with aclosing(super().ask(system, text, images=images, most=most)) as pieces:
            async for piece in pieces:
                self.refused = False
                yield piece

    async def token(self) -> str:
        return await asyncio.to_thread(self.passes.fresh)

    async def ready(self, system: str) -> None:
        with suppress(ProviderError, httpx.HTTPError):  # it comes up again with the question
            await self.token()
        await super().ready(system)

    def payload(self, system: str, text: str, images: Sequence[Frame], most: int) -> dict:
        body = super().payload(system, text, images, most)
        del body["max_output_tokens"]  # a plan takes no limit
        return body

    def better(self, error: ProviderError) -> ProviderError:
        said = str(error)
        if "usage_limit_exceeded" in said:
            return UsedUp(said)
        if "user_not_eligible" in said:
            return ProviderError(said, status=403)
        if error.status == 401 and not self.refused:
            # A pass can end before its time. Once more with a new one.
            self.refused = True
            self.passes.refuse()
            return ProviderError(said, status=503)
        return super().better(error)

    not_let_in = f"OpenAI doesn't let me use your ChatGPT plan. It has to be Plus or Pro. In Terminal: {CHANGE}"

    def in_words(self, error: BaseException) -> str:
        if isinstance(error, UsedUp):
            return "ChatGPT gives me no more of your plan right now. How much is left: chatgpt.com/settings/usage"
        return super().in_words(error)


class Passes:
    """The passes of one sign-in, out of the keyring and back into it."""

    def __init__(self, folder: Path, auth: str = AUTH):
        self.folder = folder
        self.auth = auth
        self.mine: dict = {}
        self.bad = ""  # one that was refused before its time

    def refuse(self) -> None:
        self.bad, self.mine = self.mine.get("access", ""), {}

    def fresh(self) -> str:
        """One that is good for some minutes yet."""
        if not good(self.mine):
            # One after the other: whoever shows an old pass a second time ends the sign-in.
            with alone(self.folder / "chatgpt.lock"):
                mine = read(keyring.get(ACCOUNT))
                if not mine:
                    raise SignedOut("no sign-in for ChatGPT")
                old = not good(mine) or mine["access"] == self.bad
                if old:
                    mine |= self.renew(mine)
                self.mine = mine
                if old:
                    keyring.put(ACCOUNT, json.dumps(mine), ABOUT)
        return self.mine["access"]

    def renew(self, mine: dict) -> dict:
        form = {"refresh_token": mine["refresh"], "client_id": mine["client"], "resource": FOR}
        return passes(post(self.auth, grant_type="refresh_token", **form))


def good(mine: dict) -> bool:
    return mine.get("until", 0) - time.time() > EARLY


def read(text: str) -> dict:
    try:
        found = json.loads(text)
        return found if {"client", "host", "refresh", "access", "until"} <= found.keys() else {}
    except (ValueError, AttributeError):
        return {}


def passes(answer: dict) -> dict:
    """What is kept of an answer to a sign-in or a renewal."""
    kept = {"access": answer["access_token"], "until": time.time() + float(answer.get("expires_in") or 3600)}
    if answer.get("refresh_token"):
        kept["refresh"] = answer["refresh_token"]
    return kept


def post(auth: str, **form: str) -> dict:
    try:
        r = httpx.post(f"{auth}/api/accounts/oauth/token", data=form, timeout=20)
    except httpx.HTTPError as error:
        raise NoLine(f"no way to {urlsplit(auth).hostname}: {type(error).__name__}") from None
    try:
        answer = r.json()
    except ValueError:
        answer = {}
    if r.is_success and isinstance(answer, dict) and answer.get("access_token"):
        return answer
    error = answer.get("error") if isinstance(answer, dict) else None
    code = str(error.get("code") if isinstance(error, dict) else error or "")
    if code in OVER:
        raise SignedOut(f"the sign-in for ChatGPT is over: {code}")
    raise ProviderError(f"no pass from ChatGPT: {code or r.status_code}", status=503 if r.is_success else r.status_code)


@contextmanager
def alone(file: Path) -> Iterator[None]:
    with open(file, "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


# ------------------------------------------------------------- signing in
def sign_in(show: Callable[[str], None], auth: str = AUTH, before: dict | None = None) -> dict:
    """Shows the person OpenAI's page and waits until they have decided. Gives
    what belongs in the keyring. `before` is that of an earlier sign-in, if there
    was one: then this is the same app on the same computer for OpenAI."""
    before = before or {}
    proof, state, nonce = secrets.token_urlsafe(48), secrets.token_urlsafe(24), secrets.token_urlsafe(24)
    host = before.get("host") or uuid.uuid4().urn
    with door(state) as (port, came):
        back = f"http://127.0.0.1:{port}/auth/callback"
        ask = {
            "response_type": "code",
            "client_id": before.get("client") or "dynamic_agent_client",
            "redirect_uri": back,
            "scope": SCOPES,
            "resource": FOR,
            "state": state,
            "nonce": nonce,
            "code_challenge": base64.urlsafe_b64encode(hashlib.sha256(proof.encode()).digest()).decode().rstrip("="),
            "code_challenge_method": "S256",
            "ext_agent_host_id": host,
        }
        if not before.get("client"):
            ask["agent_name_hint"] = NAME
        show(f"{auth}/api/accounts/authorize?{urlencode(ask)}")
        answer = came()
    if "code" not in answer:
        why = answer.get("error", "no reason")
        raise NotSignedIn("You said no on ChatGPT's page." if why == "access_denied" else f"ChatGPT says no: {why}")
    client = answer.get("client_id") or before.get("client")
    if not client or before.get("client") not in (None, client):
        raise NotSignedIn(STRANGE)
    form = {"code": answer["code"], "code_verifier": proof, "redirect_uri": back, "client_id": client, "resource": FOR}
    try:
        got = post(auth, grant_type="authorization_code", **form)
    except ProviderError as error:
        raise NotSignedIn(f"ChatGPT didn't finish the sign-in: {error}") from None
    if not fits(got.get("id_token", ""), client, nonce, auth):
        raise NotSignedIn(STRANGE)
    if PLAN not in str(got.get("scope") or answer.get("scope") or "").split():
        raise NotSignedIn("You are signed in, but I may not use your plan. Try again, and allow it on ChatGPT's page.")
    if not got.get("refresh_token"):
        raise NotSignedIn("ChatGPT gave me no lasting sign-in. Please try again.")
    return {"client": client, "host": host, **passes(got)}


@contextmanager
def door(state: str) -> Iterator[tuple[int, Callable[[], dict[str, str]]]]:
    """Where the browser brings the answer: its port, and a way to wait for it.
    Only an answer with our `state` counts. Any web page could send one."""
    answer: dict[str, str] = {}
    came = threading.Event()

    class Door(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            at = urlsplit(self.path)
            says = {k: v[0] for k, v in parse_qs(at.query).items()}
            same = secrets.compare_digest(says.get("state", "").encode(), state.encode())
            ours = at.path == "/auth/callback" and same
            data = PAGE.format(DONE if ours and "code" in says else NOT_DONE).encode()
            self.send_response(200 if ours else 404)
            self.send_header("content-type", "text/html; charset=utf-8")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            if ours and not came.is_set():
                answer.update(says)
                came.set()

        def log_message(self, *_: object) -> None:
            pass

    def wait() -> dict[str, str]:
        if not came.wait(PATIENCE):
            raise NotSignedIn("Nobody signed in, so I stopped waiting.")
        return answer

    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Door)
    except OSError:
        server = ThreadingHTTPServer(("127.0.0.1", 0), Door)  # OpenAI takes any port
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, args=(0.05,), daemon=True).start()
    try:
        yield server.server_port, wait
    finally:
        server.shutdown()
        server.server_close()


def fits(token: str, client: str, nonce: str, auth: str) -> bool:
    """Whether this answers our question. It comes straight from OpenAI over an
    encrypted line, so its signature says nothing new (OpenID Connect 3.1.3.7)."""
    try:
        middle = token.split(".")[1]
        says = json.loads(base64.urlsafe_b64decode(middle + "=" * (-len(middle) % 4)))
        audience = says["aud"] if isinstance(says["aud"], list) else [says["aud"]]
        ours = says["iss"].rstrip("/") == auth and client in audience and says["nonce"] == nonce
        return ours and says["exp"] > time.time()
    except (IndexError, KeyError, ValueError, TypeError, AttributeError):
        return False


def sign_out(mine: dict, auth: str = AUTH) -> bool:
    """Tells OpenAI that the passes are over. Whether it has heard that."""
    try:
        at = httpx.get(f"{auth}/.well-known/openid-configuration", timeout=15).json()["revocation_endpoint"]
        if not str(at).startswith(f"{auth}/"):
            return False
        form = {"token": mine["refresh"], "token_type_hint": "refresh_token", "client_id": mine["client"]}
        return httpx.post(at, data=form, timeout=15).is_success
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return False


def models(token: str, base_url: str = FOR) -> list[tuple[str, str]]:
    """What the plan has: the name for the request, and the one for people."""
    try:
        r = httpx.get(f"{base_url}/models", headers={"authorization": f"Bearer {token}"}, timeout=20)
        found = r.json().get("models") or [] if r.is_success else []
        return [(m["slug"], m.get("display_name") or m["slug"]) for m in found if m.get("visibility") == "list"]
    except (httpx.HTTPError, ValueError, KeyError, AttributeError):
        return []


def open_page(url: str) -> None:
    """In the person's browser."""
    nothing = subprocess.DEVNULL
    with suppress(OSError):
        subprocess.Popen(["xdg-open", url], stdin=nothing, stdout=nothing, stderr=nothing, start_new_session=True)
