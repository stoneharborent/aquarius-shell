"""What a key would meet at this moment, as our hands tell it.

Our client answers an `ax.query` with `now`: the app in front, what has the
keyboard, what is chosen and which question is open. The names are app text, so
they are only ever shown or compared, never followed.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Iterable

# Apps whose every button we know. Nothing in them is sent to anyone, so only
# what can't be taken back is worth a question.
HOME = frozenset(
    {
        "org.gnome.Calculator",
        "org.gnome.Nautilus",
        "org.gnome.TextEditor",
        "miracleos-files",
        "miracleos-settings",
    }
)
WRITES = frozenset({"field", "terminal"})  # a list to choose from takes no text
PASSWORD = "password"
MOST_WORDS = 4  # lines of a question that are shown on
MOST_LETTERS = 160
# Files names things "Shoot Day 3. Folder" for people who can't see the icon.
_KIND = re.compile(r"\. (?:Folder|File|Link)$")


def plain(name: str) -> str:
    """A name the way it stands on the screen."""
    return _KIND.sub("", " ".join(name.split()))


def tidy(words: Iterable[Any]) -> tuple[str, ...]:
    """The words of a dialog: each once, and no word that another one repeats."""
    lines: list[str] = []
    for w in words:
        w = " ".join(w.split()) if isinstance(w, str) else ""
        if len(w) > MOST_LETTERS:
            w = w[: MOST_LETTERS - 1].rstrip() + "…"
        if w and not any(w in have for have in lines):
            lines = [have for have in lines if have not in w] + [w]
    return tuple(lines[:MOST_WORDS])


@dataclass(frozen=True)
class Focus:
    """What has the keyboard."""

    role: str = ""
    name: str = ""
    about: str = ""  # its description: a field's hint, for one
    on: bool = False
    lines: bool = False  # it holds more than one line
    web: bool = False  # part of a web page
    inside: str = ""  # menu, popover or dialog

    @property
    def writes(self) -> bool:
        """Typed letters end up in it as text."""
        return self.role in WRITES or self.secret or (self.role == "document" and not self.web)

    @property
    def secret(self) -> bool:
        return self.role == PASSWORD


@dataclass(frozen=True)
class Now:
    known: bool = False  # the client answered at all
    app: str = ""
    name: str = ""
    private: bool = False  # an app the agent never looks into
    panel: bool = False  # one of the desktop's own panels has the keyboard
    focus: Focus | None = None
    chosen: tuple[str, ...] = ()
    asks: tuple[str, ...] = ()
    changed_since: int | None = None  # the last picture, when the window looks different by now
    trouble: str = ""

    @property
    def home(self) -> bool:
        return self.panel or self.app in HOME

    @property
    def where(self) -> str:
        return self.name or "this app"

    def same(self, other: Now) -> bool:
        """Nothing that a question was about has changed since `other`."""
        return (self.app, self.panel, self.chosen, self.asks) == (other.app, other.panel, other.chosen, other.asks)


def _text(v: Any) -> str:
    return " ".join(v.split())[:MOST_LETTERS] if isinstance(v, str) else ""


def read(reply: Any) -> Now:
    """The client's answer. Whatever is missing or odd in it counts as unknown."""
    d = reply.get("now") if isinstance(reply, dict) else None
    if not isinstance(d, dict):
        return Now()
    f = d.get("focus")
    focus = None
    if isinstance(f, dict):
        focus = Focus(
            role=_text(f.get("role")),
            name=_text(f.get("name")),
            about=_text(f.get("about")),
            on=f.get("on") is True,
            lines=f.get("lines") is True,
            web=f.get("web") is True,
            inside=_text(f.get("in")),
        )
    chosen, asks, since = d.get("chosen"), d.get("asks"), d.get("changed_since")
    return Now(
        known=True,
        app=_text(d.get("app")),
        name=_text(d.get("name")),
        private=d.get("private") is True,
        panel=d.get("panel") is True,
        focus=focus,
        chosen=tuple(plain(c) for c in chosen if isinstance(c, str)) if isinstance(chosen, list) else (),
        asks=tidy(asks) if isinstance(asks, list) else (),
        changed_since=since if type(since) is int else None,
        trouble=_text(d.get("trouble")),
    )
