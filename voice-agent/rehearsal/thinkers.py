#!/usr/bin/env python3
"""Pretends to be everybody who can do the thinking, for rehearsals. It knows a
few sentences by heart.

It streams its answers the way the real ones do, so everything from the words
to the mouse is the real thing and only the cleverness is missing: it finds
buttons by their names in the list it is sent, as the real ones would, and it
says so when they aren't there. It needs no key and no internet.

    thinkers.py PORT [--keep FOLDER] [--by-hand] [--first SECONDS] [--page URL] [--never WORDS]

--keep     every request as NN.txt and NN.jpg, and the answer as NN.answer
--by-hand  waits for somebody to write NN.answer (for a sentence it doesn't know)
--first    how long the first words take (the real ones need about 0.7)
--page     the web page that stands in for the search and the maker's page
--never    what no request may contain, wherever it stands

Who answers depends on the address, as with the real ones:

    /v1/messages                      Claude, with a key or for Claude Code
    /v1/responses                     OpenAI, with a key or with the pass of a ChatGPT plan
    /v1beta/openai/chat/completions   Google
    /own/v1/chat/completions          a model on a computer of one's own, without a key
    /api/accounts/authorize           the page where somebody lets an app use their ChatGPT plan

A key that ends with "wrong" is refused.
"""

import argparse
import base64
import hashlib
import json
import re
import sys
import threading
import time
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit


class Missing(Exception):
    """Something isn't on the screen that should be."""


@dataclass
class Thing:
    n: int
    role: str
    name: str
    value: str
    more: str
    x: int
    y: int


@dataclass
class See:
    """What one request tells, read the way the real one reads it."""

    text: str
    said: str = ""
    turn: int = 0
    front: str = ""
    keyboard: str = ""
    asks: str = ""
    did: list = field(default_factory=list)
    notes: list = field(default_factory=list)
    things: list = field(default_factory=list)

    def __post_init__(self):
        def line(start):
            found = re.search(rf"^{start}(.*)$", self.text, re.M)
            return found[1].strip() if found else ""

        self.said = line("The person said: ")
        self.front = line("In front: ")
        self.keyboard = line("Keyboard: in ")
        self.asks = line("It waits for an answer to: ")
        self.turn = int((re.search(r"^Turn (\d+) of", self.text, re.M) or [0, 0])[1])
        self.did = re.findall(r"^\d+\. (.*)$", self.text, re.M)
        self.notes = re.findall(r"^Note: (.*)$", self.text, re.M)
        word = r'"((?:[^"\\]|\\.)*)"'
        for m in re.finditer(rf"^#(\d+) (\w+)(?: {word})?(?: = {word})?(.*?) @(\d+),(\d+)$", self.text, re.M):
            n, role, name, value, more, x, y = m.groups()
            self.things.append(Thing(int(n), role, name or "", value or "", more.strip(), int(x), int(y)))

    def find(self, name, role=""):
        """By its whole name first, then by its beginning."""
        fit = [t for t in self.things if not role or t.role in role.split("|")]
        for same in (lambda t: t.name.lower() == name.lower(), lambda t: t.name.lower().startswith(name.lower())):
            if hit := [t for t in fit if same(t)]:
                return hit[0]
        raise Missing(f"{role or 'thing'} {name}")

    def has(self, name, role=""):
        try:
            return self.find(name, role)
        except Missing:
            return None

    @property
    def last(self):
        """The last thing that was done in this request."""
        return self.did[-1] if self.did else ""


# ------------------------------------------------------------ the sentences
def times(see):
    if see.turn == 1:
        return 'open "Calculator"\npress escape\ntype "24*18"\npress return'
    for t in see.things:
        if "432" in (t.name, t.value):
            return 'done "24 times 18 is 432."'
    raise Missing("the result 432")


def write(see):
    if see.turn == 1:
        return 'open "Text Editor"\npress ctrl+t\ntype "Buy two SD cards and charge the Komodo batteries."'
    if "Komodo batteries" not in see.text.split("In it", 1)[-1]:
        raise Missing("the words in the window")
    return 'done "It\'s in a new page."'


def save(see):
    if see.turn == 1:
        return 'press ctrl+s\ntype "shoot list"\npress return'
    if see.asks.startswith("Save"):  # the lines before didn't get that far
        return 'press ctrl+a\ntype "shoot list"\npress return'
    if see.asks:
        # The computer asks the person before this one.
        return f"press #{see.find('Replace', 'button').n}"
    return 'done "Saved as shoot list."'


def new_folder(see):
    if see.turn == 1:
        return 'open "Home"\npress ctrl+shift+n\ntype "Shoot Day 3"\npress return'
    see.find("Shoot Day 3", "cell|row")
    return 'done "The folder Shoot Day 3 is in your Home folder."'


def sort(see):
    if see.turn == 1:
        return 'open "Downloads"'
    if see.turn > 8:
        raise Missing("the newest first")
    if see.has("List", "tab"):
        return sort_ours(see)
    if see.has("Last Modified"):
        if see.last.startswith('press the button "View Options'):
            return f"press #{see.find('Last Modified').n}"
    elif see.turn > 2 and not see.last.startswith("open"):
        return 'done "Downloads now shows the newest first."'
    return f"press #{see.find('View Options', 'button').n}"


def sort_ours(see):
    """Our own Files has the newest first there already, and the first press turns it round."""
    if see.find("List", "tab").value != "selected":
        return f"press #{see.find('List', 'tab').n}"
    if see.last.startswith("press the cell") and see.find("clip-", "row").name.startswith("clip-006"):
        return 'done "Downloads now shows the newest first."'
    return f"press #{see.find('Changed', 'cell').n}"


def delete(see):
    if see.turn == 1:
        return 'open "Home"'
    if see.last == "press delete":
        return 'done "Shoot Day 3 is in the trash."'
    return f"press #{see.find('Shoot Day 3', 'cell|row').n}\npress delete"


def empty(see):
    """Files asks before that itself, and the person has said yes by then."""
    if see.turn == 1:
        return 'open "Files"'
    if see.last.startswith("open"):
        return f"press #{see.find('Trash', 'tab').n}"
    if see.last.startswith('press the button "Empty it'):
        return 'done "The trash is empty."'
    return f"press #{see.find('Empty it' if see.asks else 'Empty the Trash', 'button').n}"


def volume(see):
    if see.turn == 1:
        return 'open "Sound settings"'
    slider = see.find("Volume", "slider")
    if slider.value.startswith("50"):
        return 'done "The volume is at half."'
    return f"click {slider.x} {slider.y}"


def accent(see):
    if see.turn == 1:
        return 'open "Color and look settings"'
    coral = see.find("Coral", "radio")
    if see.last.startswith("press"):
        return 'done "There is no orange, so I took Coral, the closest one."'
    return f"press #{coral.n}"


def firmware(see):
    # The page stands in for the search and for the maker's page.
    if see.turn == 1:
        return f'open "{ARGS.page}?q=Nikon%20ZR%20firmware"'
    if found := re.search(r"Nikon ZR firmware (\d[\d.]*\d)", see.text.split("In it", 1)[-1]):
        return f'done "The newest firmware for the Nikon ZR is {found[1]}."'
    if see.turn > 8:
        raise Missing("the version on the page")
    if link := see.has("Nikon ZR firmware", "link"):
        return f"press #{link.n}"
    return "wait 1500"


def endless(see):
    """Something to press the stop key in."""
    if see.turn == 1:
        return 'open "Text Editor"\npress ctrl+t'
    return f'type "{see.turn} sheep, "\nwait 1000'


PLAYS = {
    "24 times 18": times,
    "komodo batteries": write,
    "save this as": save,
    "new folder called": new_folder,
    "sort it by date": sort,
    "delete the folder": delete,
    "empty the trash": empty,
    "volume down": volume,
    "accent color": accent,
    "firmware": firmware,
    "count sheep": endless,
}


def answer(text):
    see = See(text)
    for words, play in PLAYS.items():
        if words in see.said.lower():
            try:
                return play(see)
            except Missing as what:
                return f'done "MISSING: {what}"'
    return None


# ----------------------------------------------------- how each one writes
def claude(words, size):
    usage = {"input_tokens": size, "cache_read_input_tokens": 0, "output_tokens": 1}
    message = {"id": "msg", "type": "message", "role": "assistant", "content": [], "stop_reason": None, "usage": usage}
    yield {"type": "message_start", "message": message}
    yield {"type": "ping"}
    yield None
    yield {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}
    for piece in words:
        yield {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": piece}}
    yield {"type": "content_block_stop", "index": 0}
    yield {"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": len(words)}}
    yield {"type": "message_stop"}


def openai(words, size):
    usage = {"input_tokens": size, "input_tokens_details": {"cached_tokens": 0}, "output_tokens": len(words)}
    yield {"type": "response.created", "response": {"id": "resp", "status": "in_progress"}}
    yield None
    item = {"type": "message", "role": "assistant", "content": []}
    yield {"type": "response.output_item.added", "output_index": 0, "item": item}
    for piece in words:
        yield {"type": "response.output_text.delta", "output_index": 0, "content_index": 0, "delta": piece}
    yield {"type": "response.completed", "response": {"id": "resp", "status": "completed", "usage": usage}}


def chat(words, size):
    def choice(delta, reason=None):
        return {"object": "chat.completion.chunk", "choices": [{"index": 0, "delta": delta, "finish_reason": reason}]}

    yield None
    yield choice({"role": "assistant", "content": ""})
    for piece in words:
        yield choice({"content": piece})
    yield choice({}, "stop")
    yield {"object": "chat.completion.chunk", "choices": [], "usage": {"prompt_tokens": size, "completion_tokens": len(words)}}


class No(Exception):
    """What the real one would say no to: a status, a kind and the words."""


class Plan:
    """ChatGPT's sign-in, as developers.openai.com/siwc/token-sharing-open-source tells it."""

    app = "app_pretend"
    good_for = "https://api.openai.com/v1"
    lives = 240  # seconds; three minutes before its end a pass is renewed, so that happens in a rehearsal too
    number = 0
    asked: dict = {}
    access = refresh = ""

    @classmethod
    def page(cls, query):
        cls.asked = {k: v[0] for k, v in parse_qs(query).items()}
        for must in ("code_challenge", "nonce", "state", "redirect_uri", "ext_agent_host_id"):
            if must not in cls.asked:
                raise No(400, "invalid_request", f"{must} is missing")
        back, state = cls.asked["redirect_uri"], cls.asked["state"]
        if not re.fullmatch(r"http://127\.0\.0\.1:\d+/auth/callback", back):
            raise No(400, "invalid_request", "redirect_uri")
        yes = urlencode({"code": f"code-{cls.number}", "client_id": cls.app, "state": state})
        no = urlencode({"error": "access_denied", "state": state})
        return (
            '<!doctype html><meta charset="utf-8"><title>Sign in with ChatGPT</title>'
            '<body style="font: 20px sans-serif; padding: 60px">'
            f"<h1>{cls.asked.get('agent_name_hint', 'This app')} wants to use your ChatGPT plan</h1><p>A pretend page.</p>"
            f'<p><a id="yes" href="{back}?{yes}">Allow</a> &nbsp; <a href="{back}?{no}">Don\'t allow</a></p>'
            '<script>document.getElementById("yes").focus()</script>'
        )

    @classmethod
    def token(cls, form):
        if form.get("client_id") != cls.app or form.get("resource") != cls.good_for:
            raise No(400, "invalid_client", "who is this?")
        if form["grant_type"] == "refresh_token":
            if form["refresh_token"] != cls.refresh:
                cls.access = cls.refresh = ""  # somebody has shown it twice: all of it ends
                raise No(400, "refresh_token_reused", "it was used before")
        else:
            proof = base64.urlsafe_b64encode(hashlib.sha256(form["code_verifier"].encode()).digest()).decode().rstrip("=")
            right = {"code": f"code-{cls.number}", "redirect_uri": cls.asked["redirect_uri"]}
            if proof != cls.asked["code_challenge"] or any(form.get(k) != v for k, v in right.items()):
                raise No(400, "invalid_grant", "this doesn't fit")
        cls.number += 1
        cls.access, cls.refresh = f"access-{cls.number}", f"refresh-{cls.number}"
        says = {"iss": ARGS.here, "aud": [cls.app], "nonce": cls.asked["nonce"], "exp": time.time() + 600}
        middle = base64.urlsafe_b64encode(json.dumps(says).encode()).decode().rstrip("=")
        return {
            "access_token": cls.access, "refresh_token": cls.refresh, "expires_in": cls.lives, "token_type": "Bearer",
            "id_token": f"x.{middle}.y", "scope": cls.asked["scope"],
        }


# ---------------------------------------------------- what each one is sent
def for_claude(headers, body):
    code = headers.get("authorization") == "Bearer pretend"  # what Claude Code sends for somebody with a plan
    if not code and headers.get("x-api-key", "wrong").endswith("wrong"):
        raise No(401, "authentication_error", "invalid x-api-key")
    if code and "x-api-key" in headers:
        raise No(400, "invalid_request_error", "a plan and a key at once")
    for never in ("temperature", "top_p", "top_k", "fallbacks"):
        if never in body and not code:
            raise No(400, "invalid_request_error", f"{never} is not supported")
    parts = [p for m in body["messages"] if m["role"] == "user" and isinstance(m["content"], list) for p in m["content"]]
    pictures = [base64.b64decode(p["source"]["data"]) for p in parts if p["type"] == "image"]
    return "claude-plan" if code else "claude", [p["text"] for p in parts if p["type"] == "text"], pictures


def for_openai(headers, body):
    key = headers.get("authorization", "").removeprefix("Bearer ")
    plan = not key.startswith("sk-")
    if plan and key != Plan.access or key.endswith("wrong"):
        raise No(401, "token_expired" if plan else "invalid_api_key", "Incorrect API key provided.")
    for never in ("temperature", "top_p", "messages", "instructions", *(["max_output_tokens"] if plan else [])):
        if never in body:
            raise No(400, "unsupported_parameter", f"Unsupported parameter: {never}")
    if body.get("store") is not False:
        raise No(400, "invalid_request_error", "Store must be set to false")
    parts = [p for m in body["input"] if m["role"] == "user" for p in m["content"]]
    pictures = [base64.b64decode(p["image_url"].partition("base64,")[2]) for p in parts if p["type"] == "input_image"]
    return "chatgpt" if plan else "openai", [p["text"] for p in parts if p["type"] == "input_text"], pictures


def for_google(headers, body):
    if headers.get("authorization", "wrong").endswith("wrong"):
        raise No(400, "INVALID_ARGUMENT", "API key not valid. Please pass a valid API key.")
    if "gemini" not in body["model"]:
        raise No(404, "NOT_FOUND", f"models/{body['model']} is not found")
    return "google", *for_chat(body)


def for_own(headers, body):
    if "authorization" in headers:
        raise No(400, "invalid_request_error", "nobody asked for a key here")
    return "own", *for_chat(body)


def for_chat(body):
    parts = []
    for said in (m["content"] for m in body["messages"] if m["role"] == "user"):
        parts += [{"type": "text", "text": said}] if isinstance(said, str) else said
    pictures = [base64.b64decode(p["image_url"]["url"].partition("base64,")[2]) for p in parts if p["type"] == "image_url"]
    return [p["text"] for p in parts if p["type"] == "text"], pictures


DOORS = {
    "/v1/messages": (for_claude, claude),
    "/v1/responses": (for_openai, openai),
    "/v1beta/openai/chat/completions": (for_google, chat),
    "/own/v1/chat/completions": (for_own, chat),
}


# -------------------------------------------------------------- the server
class Everybody(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    count = 0
    lock = threading.Lock()

    def log_message(self, *_):
        pass

    def do_HEAD(self):
        self.reply(200, "")

    def do_GET(self):
        at = urlsplit(self.path)
        try:
            match at.path:
                case "/api/accounts/authorize":
                    print("the page of ChatGPT is open", flush=True)
                    self.reply(200, Plan.page(at.query), "text/html; charset=utf-8")
                case "/.well-known/openid-configuration":
                    self.reply(200, {"issuer": ARGS.here, "revocation_endpoint": f"{ARGS.here}/api/accounts/oauth/revoke"})
                case "/v1/models" if self.headers.get("authorization") == f"Bearer {Plan.access}":
                    names = {"gpt-6-sol": "GPT-6 Sol", "gpt-6-luna": "GPT-6 Luna"}
                    found = [{"slug": k, "display_name": v, "visibility": "list"} for k, v in names.items()]
                    self.reply(200, {"models": found})
                case _:
                    raise No(404, "not_found_error", at.path)
        except No as why:
            self.refuse(*why.args)

    def do_POST(self):
        raw = self.rfile.read(int(self.headers.get("content-length") or 0))
        path = urlsplit(self.path).path
        try:
            if path in DOORS:
                self.think(raw, *DOORS[path])
            elif path.startswith("/api/accounts/oauth/"):
                form = {k: v[0] for k, v in parse_qs(raw.decode()).items()}
                if path.endswith("/revoke"):
                    good = form["token"] == Plan.refresh
                    Plan.access = Plan.refresh = ""
                    print(f"ChatGPT: the sign-in is over{'' if good else ', but with an old pass'}", flush=True)
                    return self.reply(200, "")
                answer = Plan.token(form)
                print(f"ChatGPT: pass number {Plan.number} for {form['grant_type']}", flush=True)
                self.reply(200, answer)
            else:
                raise No(404, "not_found_error", path)
        except No as why:
            print(f"no: {why.args}", flush=True)
            self.refuse(*why.args)

    def think(self, raw, read, write):
        body = json.loads(raw)
        who, texts, pictures = read(self.headers, body)
        with self.lock:
            Everybody.count += 1
            number = Everybody.count
        text = next((t for t in texts if "Turn " in t), texts[0])
        keep = ARGS.keep and Path(ARGS.keep)
        if keep:
            (keep / f"{number:03}.txt").write_text(text)
            if pictures:
                (keep / f"{number:03}.jpg").write_bytes(pictures[0])
        if ARGS.never and ARGS.never in raw.decode():
            print(f"{number:03} {who} HAS SEEN what it may never see", flush=True)
        if "Ask the person first? Answer yes or no." in text:
            words = "yes"
        elif "Which color is this?" in text:
            words = "Orange" if pictures else "I see no picture"
        else:
            words = answer(text)
        if words is None:
            words = self.by_hand(keep, number) if ARGS.by_hand and keep else 'done "I don\'t know this sentence."'
        elif keep:
            (keep / f"{number:03}.answer").write_text(words)
        size = (len(raw) - sum(len(p) * 4 // 3 for p in pictures)) // 4 + 1161 * len(pictures)
        see = See(text)
        print(f"{number:03} {who} turn {see.turn} {size} tokens: {words!r}", *(f"     note: {n}" for n in see.notes),
              sep="\n", flush=True)
        self.stream(write(re.findall(r"\s*\S{1,5}|\s+", words + "\n"), size), named=write is not chat)

    def by_hand(self, keep, number):
        file = keep / f"{number:03}.answer"
        print(f"{number:03} waits for {file}", flush=True)
        while not file.exists():
            time.sleep(0.05)
        time.sleep(0.05)
        return file.read_text().strip()

    def reply(self, status, data, kind="application/json"):
        data = (data if isinstance(data, str) else json.dumps(data)).encode()
        self.send_response(status)
        self.send_header("content-type", kind)
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def refuse(self, status, kind, why):
        # In the words of all of them at once.
        self.reply(status, {"type": "error", "error": {"type": kind, "code": kind, "message": why}})

    def stream(self, events, named):
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.send_header("transfer-encoding", "chunked")
        self.end_headers()
        try:
            for event in events:
                if event is None:
                    time.sleep(ARGS.first)
                    continue
                self.chunk((f"event: {event['type']}\n" if named else "") + f"data: {json.dumps(event)}\n\n")
                time.sleep(0.008)
            if not named:
                self.chunk("data: [DONE]\n\n")
            self.chunk("")
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True  # stopped, or the rest wasn't wanted

    def chunk(self, text):
        data = text.encode()
        self.wfile.write(f"{len(data):x}\r\n".encode() + data + b"\r\n")
        self.wfile.flush()


ARGS = argparse.Namespace(keep="", by_hand=False, first=0.0, page="", never="", here="")


def main():
    global ARGS
    p = argparse.ArgumentParser()
    p.add_argument("port", type=int)
    p.add_argument("--keep", default="")
    p.add_argument("--by-hand", action="store_true")
    p.add_argument("--first", type=float, default=0.7)
    p.add_argument("--page", default="http://127.0.0.1:8000/search.html")
    p.add_argument("--never", default="")
    ARGS = p.parse_args()
    ARGS.here = f"http://127.0.0.1:{ARGS.port}"
    if ARGS.keep:
        Path(ARGS.keep).mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", ARGS.port), Everybody)
    server.daemon_threads = True
    print(f"listening on {ARGS.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)


if __name__ == "__main__":
    main()
