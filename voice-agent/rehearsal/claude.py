#!/usr/bin/env python3
"""A pretend Claude for rehearsals. It knows a few sentences by heart.

It streams its answers the way Anthropic's API does, so everything from the
words to the mouse is the real thing and only the cleverness is missing: it
finds buttons by their names in the list it is sent, as the real one would,
and it says so when they aren't there. It needs no key and no internet.

    claude.py PORT [--keep FOLDER] [--by-hand] [--first SECONDS] [--page URL]

--keep     every request as NN.txt and NN.jpg, and the answer as NN.answer
--by-hand  waits for somebody to write NN.answer (for a sentence it doesn't know)
--first    how long the first words take (the real one needs about 0.7)
--page     the web page that stands in for the search and the maker's page
"""

import argparse
import base64
import json
import re
import sys
import threading
import time
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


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


# -------------------------------------------------------------- the server
class Claude(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    count = 0
    lock = threading.Lock()

    def log_message(self, *_):
        pass

    def do_HEAD(self):
        self.send_response(200)
        self.send_header("content-length", "0")
        self.end_headers()

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        with self.lock:
            Claude.count += 1
            number = Claude.count
        if (self.headers.get("x-api-key") or "wrong").endswith("wrong"):
            return self.refuse(401, "authentication_error", "invalid x-api-key")
        for never in ("temperature", "top_p", "top_k", "fallbacks"):
            if never in body:
                return self.refuse(400, "invalid_request_error", f"{never} is not supported")
        text, picture = "", b""
        for part in body["messages"][0]["content"]:
            if part["type"] == "text":
                text = part["text"]
            elif part["type"] == "image":
                picture = base64.b64decode(part["source"]["data"])
        keep = ARGS.keep and Path(ARGS.keep)
        if keep:
            (keep / f"{number:03}.txt").write_text(text)
            if picture:
                (keep / f"{number:03}.jpg").write_bytes(picture)
        check = "Ask the person first? Answer yes or no." in text
        words = "yes" if check else "ok" if body["max_tokens"] <= 2100 and "Turn " not in text else answer(text)
        if words is None:
            words = self.by_hand(keep, number) if ARGS.by_hand and keep else 'done "I don\'t know this sentence."'
        elif keep:
            (keep / f"{number:03}.answer").write_text(words)
        size = (len(json.dumps(body["system"])) + len(text)) // 4 + (1161 if picture else 0)
        see = See(text)
        print(f"{number:03} turn {see.turn} {size} tokens: {words!r}", *(f"     note: {n}" for n in see.notes), sep="\n", flush=True)
        self.stream(words + "\n", size)

    def by_hand(self, keep, number):
        file = keep / f"{number:03}.answer"
        print(f"{number:03} waits for {file}", flush=True)
        while not file.exists():
            time.sleep(0.05)
        time.sleep(0.05)
        return file.read_text().strip()

    def refuse(self, status, kind, why):
        data = json.dumps({"type": "error", "error": {"type": kind, "message": why}}).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def event(self, kind, **more):
        data = f"event: {kind}\ndata: {json.dumps({'type': kind, **more})}\n\n".encode()
        self.wfile.write(f"{len(data):x}\r\n".encode() + data + b"\r\n")
        self.wfile.flush()

    def stream(self, words, size):
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.send_header("transfer-encoding", "chunked")
        self.end_headers()
        usage = {"input_tokens": size, "cache_read_input_tokens": 0, "output_tokens": 1}
        try:
            self.event("message_start", message={"id": "msg", "role": "assistant", "content": [], "usage": usage})
            self.event("ping")
            time.sleep(ARGS.first)
            self.event("content_block_start", index=0, content_block={"type": "text", "text": ""})
            for piece in re.findall(r"\s*\S{1,5}|\s+", words):
                self.event("content_block_delta", index=0, delta={"type": "text_delta", "text": piece})
                time.sleep(0.008)
            self.event("content_block_stop", index=0)
            self.event("message_delta", delta={"stop_reason": "end_turn"}, usage={"output_tokens": len(words) // 4})
            self.event("message_stop")
            self.wfile.write(b"0\r\n\r\n")
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True  # stopped, or the rest wasn't wanted


ARGS = argparse.Namespace(keep="", by_hand=False, first=0.0, page="")


def main():
    global ARGS
    p = argparse.ArgumentParser()
    p.add_argument("port", type=int)
    p.add_argument("--keep", default="")
    p.add_argument("--by-hand", action="store_true")
    p.add_argument("--first", type=float, default=0.7)
    p.add_argument("--page", default="http://127.0.0.1:8000/search.html")
    ARGS = p.parse_args()
    if ARGS.keep:
        Path(ARGS.keep).mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", ARGS.port), Claude)
    server.daemon_threads = True
    print(f"listening on {ARGS.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)


if __name__ == "__main__":
    main()
