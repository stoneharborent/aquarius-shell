"""When the agent just goes ahead, when it asks first, and in which words.

In our own apps nothing is ever sent to anyone, so there it asks only before
something that can't be taken back. Everywhere else a button can mean
anything: a clear name decides, and for the rest a small model is asked
whether it is risky. Nothing in this file talks to a model or the computer.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from urllib.parse import urlsplit

from ..commands import Command, element_dialog, element_name, element_role
from ..decide.local import BACKS_OUT, risky
from ..safety.gate import SafetyGate, secure_field
from .moment import MOST_LETTERS, Focus, Now, plain

FILES = frozenset({"org.gnome.Nautilus", "miracleos-files"})
# A press on one of these does what its name says. Everything else that can be
# pressed only leads somewhere or chooses something.
PRESSES = frozenset({"button", "menuitem", "checkbox", "radio"})
FIELDS = frozenset({"field", "document", "terminal", "password"})
LEADS_ON = frozenset({"link", "tab", "cell", "row", "slider", "radio", "combobox"}) | FIELDS
# Their names are what the person keeps in them, not what a press does.
CONTENT = frozenset({"cell", "row", "slider"}) | FIELDS
MODIFIERS = frozenset({"cmd", "control", "option", "shift", "fn"})

# Not to be taken back, beside the words Freefall knows (send, delete, pay, sign in ...).
SERIOUS = re.compile(
    r"\b(?:discard|restart|reboot|shut ?down|power off|turn off the computer|log ?out|sign ?out|wipe|empty|"
    r"reset(?! zoom)|(?:un)?install|format|print|forget|do(?:n['’]?t| not) save|without saving|"
    r"clear\b.*\b(?:all|history|data|cookies|everything))\b",
    re.I,
)
# In a question these are about somebody's files. Anywhere else they are just words.
LOSES = re.compile(r"\b(?:replace|overwrite|(?:is|are|be) gone)\b", re.I)
EMPTIES = re.compile(r"empty (?:the )?trash\b", re.I)
DELETES = re.compile(r"(?:move to (?:the )?trash|delete( for good| permanently| from trash)?)[.…]*", re.I)
# What our Files says about something that isn't on this computer yet, or a part of it.
ELSEWHERE = re.compile(
    r"in your drive, not here|only in your drive|on its way here|room here|waits for your drive", re.I
)
# Before these, our Files asks once more itself.
FOR_GOOD = re.compile(r"Delete .+ for good\?|Empty the Trash\?")
SAVES = re.compile(r"save(?: (?:all|as|copy|a copy))?[.…]*", re.I)
HARMLESS = re.compile(
    r"(?:search|find|close(?: tab| window| menu)?|cancel|dismiss|no(?:,? thanks)?|not now|later|maybe later|skip|"
    r"next|previous|prev|back|forward|go (?:back|forward)|reload|refresh|home|menu|(?:main|open|app) menu|"
    r"more(?: (?:options|info|actions|results))?|options|(?:show|hide|view|see)\b.*|expand|collapse|play|pause|"
    r"mute|unmute|full ?screen|zoom (?:in|out)|new tab|(?:reject|decline)(?: all)?|"
    r"(?:only )?(?:necessary|essential)(?: cookies)?(?: only)?)[.…]*",
    re.I,
)
SEARCHES = re.compile(
    r"\b(?:search\w*|find|filter|such\w*|busca\w*|recherch\w*|cerca|pesquis\w*|zoek\w*|поиск)\b|検索|搜索|검색", re.I
)
CLOSES = re.compile(r"\b(?:clos\w*|quit\w*|exit\w*|leav\w*|schlie(?:ß|ss)\w*|beend\w*|cerrar?|ferme\w*)\b", re.I)
# Their addresses hold what is looked for, and nothing else.
SEARCH_SITES = re.compile(
    r"(?:.+\.)?(?:duckduckgo\.com|google\.[a-z.]{2,6}|bing\.com|startpage\.com|ecosia\.org|qwant\.com|"
    r"search\.brave\.com|wikipedia\.org|youtube\.com)",
    re.I,
)
BIG_DOORS = {
    "game mode": "It closes this desktop and changes to the games screen.",
    "steam (big picture)": "It fills the whole screen.",
}
# Keys that only move, choose or bring something up.
MOVES = frozenset(
    "tab escape left right up down home end pageup pagedown f1 f2 f3 f5 f6 f7 f8 f9 f10 f11 f12".split()
)
KNOWN_SHORTCUTS = frozenset("a b c d f g h i j k l n o r s t u y z 0 1 2 3 4 5 6 7 8 9 + - =".split()) | MOVES


@dataclass(frozen=True)
class Verdict:
    do: str  # go, ask, check or refuse
    text: str = ""  # the question for the person, or the hint for the model
    more: str = ""  # a smaller line under the question


GO = Verdict("go")
_STRICT = ("go", "check", "ask", "refuse")


def ask(question: str, more: str = "") -> Verdict:
    return Verdict("ask", question, more)


def check(question: str, more: str = "") -> Verdict:
    """The small model decides whether this question is asked."""
    return Verdict("check", question, more)


def refuse(hint: str) -> Verdict:
    return Verdict("refuse", hint)


def serious(words: str) -> bool:
    return bool(SERIOUS.search(words)) or risky(words)


def quoted(name: str) -> str:
    return f"“{name if len(name) <= 60 else name[:59].rstrip() + '…'}”"


def listed(names: tuple[str, ...]) -> str:
    """“A”, “B” and “C”, or “A”, “B” and 7 more."""
    shown = [quoted(n) for n in names[:3]] if len(names) <= 3 else [quoted(n) for n in names[:2]]
    if len(names) > 3:
        shown.append(f"{len(names) - 2} more")
    return shown[0] if len(shown) == 1 else ", ".join(shown[:-1]) + " and " + shown[-1]


def judge(cmd: Command, now: Now, screen: tuple[dict, ...], task: str) -> Verdict:
    """What to do about a line. `screen`: every element in the picture the
    model saw. `task`: the person's own words."""
    match cmd.verb:
        case "say" | "done" | "wait" | "move" | "scroll":
            return GO
        case "open":
            return _open(cmd.args["text"])
        case "press":
            return _press(cmd, now, screen, task)
        case "type":
            return _type(cmd.args["text"], now)
        case "el_type":
            return _type_into(cmd, now, screen, task)
        case "el_press" | "el_focus":
            return _thing(cmd, cmd.args["element"], now, screen, task)
        case "click" | "double":
            return _click(cmd, now, screen, task)
        case "drag":
            return _drag(cmd, now, screen)
    return refuse(f"there is no {cmd.raw.split()[0]} here. Use only the lines in the list.")


def asks_again(v: Verdict, agreed: str, now: Now) -> bool:
    """Whether Files itself asks here what the person has said yes to with the line before."""
    same = FOR_GOOD.fullmatch(agreed) and FOR_GOOD.fullmatch(v.text) and agreed.split()[0] == v.text.split()[0]
    return bool(same) and now.app in FILES and now.asks[:1] == (v.text,)


# ---------------------------------------------------------------- opening
def _open(name: str) -> Verdict:
    name = name.strip()
    if more := BIG_DOORS.get(name.lower()):
        return ask(f"Open {name}?", more)
    if "://" not in name and not name.lower().startswith("mailto:"):
        return GO
    url = urlsplit(name)
    if url.scheme.lower() not in ("http", "https"):
        return refuse("only apps, folders, settings pages and web pages (https://...) can be opened")
    if (url.query or url.fragment) and not SEARCH_SITES.fullmatch(url.hostname or ""):
        return check("Open this page?", name[:MOST_LETTERS])
    return GO


# ------------------------------------------------------- pressing a thing
def _around(now: Now, el: dict | None = None) -> tuple[str, ...]:
    """The words of the question a button belongs to."""
    if now.asks:
        return now.asks
    d = element_dialog(el) if el else ""
    return (d[:MOST_LETTERS],) if d else ()


def _weighs(name: str, around: tuple[str, ...]) -> bool:
    """Whether a press on this can't be taken back, by what is written on it
    and around it."""
    if serious(name) or around and LOSES.search(name):
        return True
    if not around or BACKS_OUT.match(name) or SAVES.fullmatch(name):
        return False
    words = " ".join(around)
    return serious(words) or bool(LOSES.search(words))


def _pressing(name: str, now: Now, around: tuple[str, ...]) -> tuple[str, str]:
    """The question about a press, in the words on the screen."""
    title = around[0] if around else ""
    if name and title.endswith("?") and title.split()[0].lower() == name.split()[0].lower():
        # "Replace it" under "Replace “shoot list.txt”?": a yes can only mean one thing.
        return title, " ".join(around[1:])
    question = f"Press {quoted(name)}?" if name else f"Press this in {now.where}?"
    return question, f"It answers: {title}" if title else f"In {now.where}."


def _named(name: str, role: str, now: Now, around: tuple[str, ...]) -> Verdict:
    """A press on something of which only role and name are known."""
    question = _pressing(name, now, around)
    # A link that does something says so in a few words. A longer one is a headline.
    acts = role in PRESSES or not now.home and role not in CONTENT and len(name.split()) <= 4
    if acts and _weighs(name, around if role in PRESSES else ()):
        return ask(*question)
    if now.home or role in LEADS_ON or HARMLESS.fullmatch(name) or BACKS_OUT.match(name):
        return GO
    return check(*question)


def _thing(cmd: Command, el: dict, now: Now, screen: tuple[dict, ...], task: str) -> Verdict:
    name, role = plain(element_name(el)), element_role(el)
    if role in FIELDS or secure_field(el):
        return GO  # it only gets the keyboard
    around = _around(now, el) if element_dialog(el) or now.asks else ()
    if now.app in FILES and not around and role in PRESSES:
        if EMPTIES.match(name):
            return ask("Empty the Trash?", "Everything in it will be gone for good.")
        if now.chosen and (deletes := DELETES.fullmatch(name)):
            return _throws_away(deletes[1] is not None, now, screen)
    if not now.home and (why := _always(cmd, el, screen, task)):
        return ask(_pressing(name, now, around)[0], why)
    return _named(name, role, now, around)


def _always(cmd: Command, el: dict, screen: tuple[dict, ...], task: str) -> str:
    """Freefall's own rule for what is asked every time, in our words."""
    why = SafetyGate.always_ask(cmd, targets=(el,), context=task, screen=screen)
    kind = why.partition(":")[0]
    return {
        "payment": "This may pay for something.",
        "credentials": "This has to do with signing in.",
        "signature": "This signs something.",
    }.get(kind, "This can't be taken back.") if why else ""


def under(screen: tuple[dict, ...], x: int, y: int) -> list[dict]:
    """The things at a point, the smallest first."""
    hit = [e for e in screen if e["x"] <= x < e["x"] + e["w"] and e["y"] <= y < e["y"] + e["h"]]
    if any(e.get("layer") for e in hit):
        hit = [e for e in hit if e.get("layer")]  # what lies on top gets the click
    return sorted(hit, key=lambda e: e["w"] * e["h"])


def _click(cmd: Command, now: Now, screen: tuple[dict, ...], task: str) -> Verdict:
    if cmd.args.get("button") == "right":
        return GO  # its menu comes up, and nothing in it is pressed yet
    if cmd.args.get("button") == "middle" and not now.home:
        return check(f"Click here in {now.where}?")
    hit = [e for e in under(screen, cmd.args["x"], cmd.args["y"]) if element_role(e) != "document"]
    # A label lies in its button, and a button in its row. The label only
    # counts where there is nothing else.
    solid = [e for e in hit if element_role(e) in PRESSES | LEADS_ON]
    found = [_thing(cmd, e, now, screen, task) for e in solid or hit]
    if found:
        return max(found, key=lambda v: _STRICT.index(v.do))
    return GO if now.home else check(f"Click here in {now.where}?", "There is no name on it.")


def _drag(cmd: Command, now: Now, screen: tuple[dict, ...]) -> Verdict:
    end = under(screen, cmd.args["x2"], cmd.args["y2"])
    if any(re.match(r"(?:trash|bin)\b", element_name(e), re.I) for e in end):
        start = [plain(element_name(e)) for e in under(screen, cmd.args["x1"], cmd.args["y1"])]
        what = quoted(start[0]) if start and start[0] else "this"
        return ask(f"Move {what} to the trash?")
    return GO if now.home else check(f"Drag something in {now.where}?")


# ----------------------------------------------------------------- typing
def _field(f: Focus) -> str:
    name = f.name or f.about
    return quoted(name) if name else "this field"


def _type(text: str, now: Now) -> Verdict:
    f = now.focus
    if f and f.secret:
        return ask(f"Type a password in {now.where}?")
    if now.home:
        return GO
    if not now.known:
        return refuse("the app didn't say what has the keyboard, so nothing was typed. Look again.")
    if f is None or not f.writes:
        return refuse(f'no text field has the keyboard in {now.where}. Use type #N "..." with the field\'s number.')
    if _breaks(text) and not (f.lines and not f.web) and not _searches(f.name, f.about, f.web):
        return ask(f"Type more than one line in {_field(f)}?", "Some apps send every line at once.")
    return GO


def _breaks(text: str) -> bool:
    return "\n" in text or "\r" in text


def _searches(name: str, about: str, web: bool) -> bool:
    """A search field, or the address line of the browser itself."""
    words = f"{name} {about}"
    return bool(SEARCHES.search(words)) or not web and bool(re.search(r"\baddress\b", words, re.I))


def _type_into(cmd: Command, now: Now, screen: tuple[dict, ...], task: str) -> Verdict:
    el = cmd.args["element"]
    name, role = plain(element_name(el)), element_role(el)
    if secure_field(el):
        return ask(f"Type a password in {now.where}?")
    if role not in FIELDS | {"combobox"}:
        return refuse(f"#{cmd.args['el']} is a {role}, and nothing can be typed into it")
    if now.home:
        return GO
    if why := _always(cmd, el, screen, task):
        return ask(f"Type in {quoted(name)}?" if name else f"Type here in {now.where}?", why)
    if _breaks(cmd.args["text"]) and not _searches(name, "", True):
        field = quoted(name) if name else "this field"
        return ask(f"Type more than one line in {field}?", "Some apps send every line at once.")
    return GO


# ------------------------------------------------------------------- keys
def _press(cmd: Command, now: Now, screen: tuple[dict, ...], task: str) -> Verdict:
    keys = {k.removeprefix("right") if k.removeprefix("right") in MODIFIERS else k for k in cmd.args["keys"]}
    with_, rest = keys & MODIFIERS, sorted(keys - MODIFIERS)
    key = rest[0] if len(rest) == 1 else ""
    if "cmd" in with_ or {"control", "option"} <= with_:
        return refuse('those keys belong to the desktop. To go to another app use open "Name".')
    if "option" in with_ and key in ("tab", "escape", "space", "f1", "f2"):
        return refuse('that key belongs to the desktop. To go to another app use open "Name".')
    if not key or "fn" in with_:
        return refuse("press takes one key, with ctrl, alt or shift before it if needed")
    if key in ("delete", "forwarddelete"):
        return _delete(with_, now, screen)
    if key == "return":
        return _return(with_, now)
    if (with_ == {"option"} and key == "f4") or ("control" in with_ and key in ("w", "q")):
        what = "this tab" if key == "w" and with_ == {"control"} else now.where
        return GO if now.home or CLOSES.search(task) else ask(f"Close {what}?", f"In {now.where}.")
    f = now.focus
    if key == "space" and not with_:
        if f and f.role in PRESSES | {"link"}:
            return _named(f.name or f.about, f.role, now, now.asks)
        return GO
    if len(key) == 1 and not with_ & {"control", "option"}:
        return _type(key, now)
    if now.home or key in MOVES or "control" in with_ and key in KNOWN_SHORTCUTS:
        return GO
    if "control" in with_ and key in ("v", "x") and f and f.writes:
        return GO
    return check(f"Press {_combo(cmd)} in {now.where}?")


def _combo(cmd: Command) -> str:
    said = {"control": "Control", "option": "Alt", "shift": "Shift"}
    return "-".join(said.get(k, k.upper() if len(k) == 1 else k.capitalize()) for k in cmd.args["keys"])


def _delete(with_: set[str], now: Now, screen: tuple[dict, ...]) -> Verdict:
    f = now.focus
    if with_ == {"control", "shift"}:
        # Browsers clear the history with this.
        return ask(f"Press Control-Shift-Delete in {now.where}?", "This often clears the history.")
    if f and f.writes:
        return GO
    if now.app not in FILES or now.panel:
        return ask(f"Press Delete in {now.where}?", f"Chosen: {listed(now.chosen)}." if now.chosen else "")
    if not now.chosen:
        return ask("Press Delete in Files?", "I can't tell what is chosen.")
    return _throws_away("shift" in with_, now, screen)


def _throws_away(for_good: bool, now: Now, screen: tuple[dict, ...]) -> Verdict:
    """The question before Files deletes what is chosen."""
    what = listed(now.chosen)
    if for_good or any(map(_in_trash, screen)):
        return ask(f"Delete {what} for good?", "This can't be undone.")
    if any(map(_elsewhere, screen)):
        return ask(f"Delete {what} for good?", "What is only in your Drive can't be brought back.")
    return ask(f"Delete {what}?", "It goes to the trash." if len(now.chosen) == 1 else "They go to the trash.")


def _in_trash(el: dict) -> bool:
    """Files shows the trash itself, where deleting is for good."""
    name = plain(element_name(el)).lower()
    here = name == "trash" and element_role(el) in ("row", "tab") and el.get("value") == "selected"
    return here or EMPTIES.match(name) is not None


def _elsewhere(el: dict) -> bool:
    """Something is chosen in Files that may only be in Miracle Drive, which has no trash."""
    chosen = el.get("value") == "selected" and element_role(el) == "row"
    return chosen and ELSEWHERE.search(plain(el.get("label") or "")) is not None


def _return(with_: set[str], now: Now) -> Verdict:
    f = now.focus
    if f and f.secret:
        return ask(f"Press Return in the password field of {now.where}?", "This signs you in.")
    if f and f.role in PRESSES | {"link"} and not with_:
        return _named(f.name or f.about, f.role, now, now.asks)
    if now.asks and _weighs("", now.asks):
        return ask("Press Return here?", f"It answers: {now.asks[0]}")
    if now.home:
        return GO
    if not now.known:
        return refuse("the app didn't say what has the keyboard, so Return was not pressed. Look again.")
    if "control" in with_:
        return ask(f"Press Control-Return in {now.where}?", "This often sends what was typed.")
    if f is None:
        return refuse(f"nothing has the keyboard in {now.where}. Press the field or the button first.")
    if f.role in ("cell", "row", "tab", "combobox") or f.role == "document" or f.writes and f.lines and not f.web:
        return GO
    if f.writes:
        if _searches(f.name, f.about, f.web):
            return GO
        return ask(f"Press Return in {_field(f)}?", "This may send what was typed.")
    return ask(f"Press Return in {now.where}?", "This may send something.")
