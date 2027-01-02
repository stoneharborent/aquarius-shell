"""Who does the thinking: the choice, the conversation about it, and the end of it."""

import asyncio
import json
import stat
import time
from contextlib import contextmanager

import pytest
from test_miracle_chat import answer as chat_answer
from test_miracle_claude import answer as claude_answer
from test_miracle_claude import server
from test_miracle_claude_code import code  # noqa: F401
from test_miracle_openai import page, ring  # noqa: F401

from freefall.miracle import chatgpt, choose, claude_code, keyring
from freefall.miracle.asking import CHANGE, UsedUp
from freefall.miracle.chat import Chat
from freefall.miracle.chatgpt import ChatGPT, NotSignedIn
from freefall.miracle.choice import BY_ID, WAYS, Choice, NotReady, read, save, thinkers
from freefall.miracle.claude import Claude
from freefall.miracle.claude_code import ClaudeCode
from freefall.miracle.openai import OpenAI

HAIKU, LUNA = "claude-haiku-5-5", "gpt-6-luna"


# --------------------------------------------------------------- the choice
def test_it_is_kept_without_anything_secret(tmp_path, ring):  # noqa: F811
    ring.update(claude="sk-ant-old")
    other = Choice("other", "qwen3.5", address="https://openrouter.ai/api/v1")
    save(tmp_path, other)
    file = tmp_path / "thinks.json"
    assert json.loads(file.read_text()) == {
        "who": "other", "model": "qwen3.5", "address": "https://openrouter.ai/api/v1",
    }  # fmt: skip
    assert stat.S_IMODE(file.stat().st_mode) == 0o600
    assert read(tmp_path) == other and other.name == "openrouter.ai"


def test_a_key_from_before_there_was_a_choice(tmp_path, ring):  # noqa: F811
    assert read(tmp_path) is None
    ring.update(claude="sk-ant-old")
    assert read(tmp_path) == Choice("claude", HAIKU)
    # But nobody pays with it because a file is broken.
    for broken in ("", "[]", "{}", '{"who": "nobody", "model": "x"}', '{"who": "claude", "model": "x", "new": 1}'):
        (tmp_path / "thinks.json").write_text(broken)
        assert read(tmp_path) is None, broken


def test_who_thinks(tmp_path, ring, code, monkeypatch):  # noqa: F811
    def pair(who, model="m", **more):
        return thinkers(Choice(who, model, **more), tmp_path)

    for who in ("claude", "openai", "google"):
        with pytest.raises(NotReady, match=f"I have no key for {BY_ID[who].name} yet"):
            pair(who)
    with pytest.raises(NotReady, match="You aren't signed in to ChatGPT"):
        pair("chatgpt")
    ring.update(claude="sk-ant-1", openai="sk-2", google="g-3", chatgpt="{}", other="o-4")

    planner, checker = pair("claude")
    assert type(planner) is type(checker) is Claude and planner.key == "sk-ant-1"
    assert planner.base_url == "https://api.anthropic.com/v1" and planner.thinks and not checker.thinks
    planner, checker = pair("claude-plan")
    assert type(planner) is type(checker) is ClaudeCode and planner.command == str(code) and not planner.pretend
    assert planner.ahead and not checker.ahead and not hasattr(planner, "key")
    planner, _ = pair("openai")
    assert type(planner) is OpenAI and (planner.key, planner.base_url) == ("sk-2", "https://api.openai.com/v1")
    planner, checker = pair("chatgpt")
    assert type(planner) is ChatGPT and planner.passes is checker.passes and not planner.key
    planner, _ = pair("google", "gemini-3.8-flash")
    assert type(planner) is Chat and planner.key == "g-3" and planner.more == {"reasoning_effort": "minimal"}
    planner, _ = pair("other", address="http://192.168.1.20:11434/v1")
    assert (planner.name, planner.key) == ("192.168.1.20:11434", "o-4") and planner.more == {"reasoning_effort": "none"}
    (planner, _) = thinkers(Choice("other", "m", address="http://localhost:1234/v1"), tmp_path, key="")
    assert planner.key == "", "a key from before belongs to another address"

    code.unlink()
    monkeypatch.setattr(claude_code, "PLACES", ())
    with pytest.raises(NotReady, match="Claude Code isn't on this computer any more"):
        pair("claude-plan")


def test_the_pretend_ones_can_only_be_on_this_computer(tmp_path, ring, code, monkeypatch):  # noqa: F811
    ring.update({way.account: "k" for way in WAYS if way.account})
    monkeypatch.setenv("MIRACLE_PRETEND", "https://example.com")
    assert thinkers(Choice("claude", "m"), tmp_path)[0].base_url == "https://api.anthropic.com/v1"
    monkeypatch.setenv("MIRACLE_PRETEND", "http://127.0.0.1:9")
    for who, path in (("claude", "/v1"), ("openai", "/v1"), ("chatgpt", "/v1"), ("google", "/v1beta/openai")):
        assert thinkers(Choice(who, "m"), tmp_path)[0].base_url == "http://127.0.0.1:9" + path
    assert thinkers(Choice("claude-plan", "m"), tmp_path)[0].pretend == "http://127.0.0.1:9"
    assert thinkers(Choice("chatgpt", "m"), tmp_path)[0].passes.auth == "http://127.0.0.1:9"


# ----------------------------------------------------- the conversation
@pytest.fixture
def talk(tmp_path, ring, monkeypatch):  # noqa: F811
    """What the person types, one after the other, and how a try ends."""

    class Talk:
        types: list = []
        tries: list = []  # (choice, key) of each try
        ends: list = []  # of the tries; when there is none left it works
        ran: list = []  # commands
        front = False  # whether somebody brings a page to the front now
        home, run = tmp_path / "test", tmp_path / "test-run"

        def __call__(self, *types):
            self.types = list(types)
            return choose.choose(self.home, self.run)

    t = Talk()
    t.types, t.tries, t.ends, t.ran = [], [], [], []
    t.home.mkdir()
    t.run.mkdir()

    async def attempt(which, folder, key=None):
        t.tries.append((which, key))
        return {"who": which.name, **(t.ends.pop(0) if t.ends else {"ok": True, "said": "Orange.", "seconds": 1.2})}

    def types(question=""):
        assert t.types, f"nothing is left to answer: {question}"
        print(question)
        return t.types.pop(0)

    @contextmanager
    def page_in_front():
        t.front = True
        yield
        t.front = False

    monkeypatch.setenv("COLUMNS", "1000")  # one line for each sentence
    monkeypatch.setattr(choose, "page_in_front", page_in_front)
    monkeypatch.setattr(choose, "attempt", attempt)
    monkeypatch.setattr(choose, "input", types, raising=False)
    monkeypatch.setattr(choose, "getpass", types)
    monkeypatch.setattr(choose.subprocess, "run", lambda command, **kw: t.ran.append(command))
    return t


NO = {"ok": False, "why": f"Claude didn't accept your key. For a new one, in Terminal: {CHANGE}"}


def test_it_fits_into_a_small_window(talk, ring, monkeypatch, capsys):  # noqa: F811
    monkeypatch.setenv("COLUMNS", "80")
    ring.update(claude="sk-ant-1")
    talk("")
    lines = capsys.readouterr().out.splitlines()
    assert max(map(len, lines)) <= 80 and lines.index("Number: ") < 24, "a new terminal has 80 columns and 24 lines"


def test_the_list(talk, capsys):
    assert talk("0", "seven", "2", "sk-ant-1") == 0
    out = capsys.readouterr().out
    assert [line for line in out.splitlines() if line.startswith("  ") and line[2].isdigit()] == [
        "  1  Claude, with your Claude plan, through Claude Code",
        "  2  Claude, with a key",
        "  3  ChatGPT, with your ChatGPT plan",
        "  4  OpenAI, with a key",
        "  5  Google Gemini, with a key",
        "  6  Another one",
    ]
    assert out.count("A number from 1 to 6, please.") == 2 and "Only Return" not in out
    assert "It works: Claude answered after 1.2 seconds." in out and "sk-ant-1" not in out


def test_a_key(talk, ring, capsys):  # noqa: F811
    talk.ends = [NO]
    assert talk("2", "sk-or-v1-9", "sk-1", " sk-ant-1 \n", "sk-ant-2") == 0
    assert talk.tries == [(Choice("claude", HAIKU), "sk-ant-1"), (Choice("claude", HAIKU), "sk-ant-2")]
    assert ring == {"claude": "sk-ant-2"} and read(talk.home) == Choice("claude", HAIKU)
    out = capsys.readouterr().out
    assert out.count("That isn't a key for Claude. Try again.") == 2
    assert "Claude didn't accept your key.\nTry again." in out, "this is the command that it would send them to"
    assert "platform.claude.com, under API keys" in out

    # Later somebody wants OpenAI, but a key for Claude is no key for it.
    assert talk("4", "sk-ant-2", "sk-proj-1") == 0
    out = capsys.readouterr().out
    assert "  2  Claude, with a key  (now)" in out and "That isn't a key for OpenAI. Try again." in out
    assert ring == {"claude": "sk-ant-2", "openai": "sk-proj-1"} and read(talk.home) == Choice("openai", LUNA)
    # And back again, with the key that is still there.
    assert talk("2", "") == 0
    assert "Only Return takes the one from before." in capsys.readouterr().out
    assert talk.tries[-1] == (Choice("claude", HAIKU), None) and read(talk.home) == Choice("claude", HAIKU)
    # Return alone changes nothing.
    assert talk("") == 0 and len(talk.tries) == 4 and "It stays as it is." in capsys.readouterr().out


def test_nothing_changes_before_it_works(talk, ring, capsys):  # noqa: F811
    talk.ends = [NO] * 5
    assert talk("5", *["g-key"] * 5, "5", "", "2", "sk-ant-1") == 0
    out = capsys.readouterr().out
    assert out.count("Nothing has changed. Another number, or Control-C to do it later.") == 2
    assert ring == {"claude": "sk-ant-1"} and read(talk.home) == Choice("claude", HAIKU)


def test_a_plan_that_is_used_up_right_now_is_kept(talk, code, monkeypatch, capsys):  # noqa: F811
    monkeypatch.setattr(claude_code, "signed_in", lambda command, pretend="": "plan")
    why = f"Your Claude plan is used up until 3:40 PM. To use another one, in Terminal: {CHANGE}"
    talk.ends = [{"ok": False, "why": why, "later": True}]
    assert talk("1") == 0
    assert "used up until 3:40 PM.\nEverything else is right, so I keep it." in capsys.readouterr().out
    assert read(talk.home) == Choice("claude-plan", HAIKU, program=str(code)) and talk.ran == []


def test_claude_code_has_to_be_fetched_first(talk, code, monkeypatch, capsys):  # noqa: F811
    away = code.with_name("claude-away")
    code.rename(away)
    monkeypatch.setenv("PATH", "/usr/bin:/bin")
    monkeypatch.setattr(claude_code, "PLACES", ("~/.local/bin",))
    here = ["plan"]
    monkeypatch.setattr(claude_code, "signed_in", lambda command, pretend="": here[0])

    assert talk("1", "no", "2", "sk-ant-1") == 0 and talk.ran == [], "only after a yes"
    assert talk("1", "yes", "2", "") == 0
    assert talk.ran == [["bash", "-c", "curl -fsSL https://claude.ai/install.sh | bash"]]
    assert "Claude Code didn't arrive. Is the internet on?" in capsys.readouterr().out

    def runs(command, **kw):
        talk.ran.append(command)
        if command[0] == "bash":
            away.rename(code)
            here[0] = ""
        else:
            assert not any(k.startswith("ANTHROPIC") for k in kw["env"]) and talk.front
            here[0] = "plan"

    monkeypatch.setattr(choose.subprocess, "run", runs)
    talk.ran.clear()
    assert talk("1", " Yes ") == 0
    assert talk.ran[1:] == [[str(code), "auth", "login", "--claudeai"]]
    assert read(talk.home) == Choice("claude-plan", HAIKU, program=str(code))
    assert "Sign in with your Claude account now." in capsys.readouterr().out


def test_claude_code_with_a_key_would_cost_credit(talk, code, monkeypatch, capsys):  # noqa: F811
    monkeypatch.setattr(claude_code, "signed_in", lambda command, pretend="": "other")
    assert talk("1", "2", "sk-ant-1") == 0
    out = capsys.readouterr().out
    assert "signed in on this computer, but not with a plan, so it would cost credit." in out
    assert "You aren't signed in with your plan." in out and talk.ran == [[str(code), "auth", "login", "--claudeai"]]
    assert read(talk.home).who == "claude"


def test_a_chatgpt_plan(talk, ring, monkeypatch, capsys):  # noqa: F811
    mine = dict(client="app_1", host="h", access="a", refresh="r", until=9e9)
    asked, out_again = [], []

    def sign_in(show, auth, before):
        asked.append((auth, before))
        if len(asked) == 1:
            raise NotSignedIn("You said no on ChatGPT's page.")
        show("https://auth.openai.com/page")
        assert talk.front
        return mine

    monkeypatch.setattr(chatgpt, "sign_in", sign_in)
    monkeypatch.setattr(chatgpt, "open_page", lambda url: None)
    monkeypatch.setattr(chatgpt, "sign_out", lambda mine, auth: out_again.append(mine["refresh"]) or True)
    monkeypatch.setattr(
        chatgpt, "models", lambda pass_, url: [("gpt-6-sol", ""), ("gpt-6-luna", ""), ("gpt-6.2-luna", "")]
    )
    assert talk("3", "3") == 0
    out = capsys.readouterr().out
    assert "You said no on ChatGPT's page.\n\nNothing has changed." in out
    assert "Continue with ChatGPT" in out and "https://auth.openai.com/page" in out
    assert asked == [("https://auth.openai.com", {})] * 2 and json.loads(ring["chatgpt"]) == mine
    assert read(talk.home) == Choice("chatgpt", "gpt-6.2-luna"), "the newest of the quick ones"
    # Chosen again: another account perhaps, so it asks again.
    assert talk("3") == 0 and asked[-1][1] == mine and len(asked) == 3
    # From somewhere else back to it: that sign-in is still good.
    assert talk("2", "sk-ant-1") == 0 and talk("3") == 0 and len(asked) == 3
    # A plan that isn't enough: no sign-in stays behind.
    ring.pop("chatgpt")
    talk.ends = [{"ok": False, "why": "OpenAI doesn't let me use your ChatGPT plan."}]
    assert talk("3", "2", "") == 0
    assert "chatgpt" not in ring and out_again == ["r"] and read(talk.home).who == "claude"


def test_the_hands_bring_the_page_to_the_front(tmp_path, monkeypatch):
    hands, log = tmp_path / "hands", tmp_path / "log"
    hands.write_text(f'#!/bin/sh\necho "$*" >> {log}\ncat\necho over >> {log}\n')
    hands.chmod(0o755)
    monkeypatch.setenv("MIRACLE_HANDS", str(hands))
    monkeypatch.setenv("MIRACLE_APPS", "/apps.json")
    with pytest.raises(KeyboardInterrupt), choose.page_in_front():
        while not log.exists() or not log.read_text():
            time.sleep(0.01)
        assert log.read_text() == "miracle page --apps /apps.json\n"
        raise KeyboardInterrupt
    assert log.read_text().endswith("\nover\n"), "it hears when the sign-in is over"
    # Without them the page is there all the same.
    for gone in ("/nowhere", ""):
        monkeypatch.setenv("MIRACLE_HANDS", gone)
        with choose.page_in_front():
            pass


def test_another_one(talk, ring, capsys):  # noqa: F811
    ring.update(other="for an address from before")
    talk.ends = [{"ok": True, "said": "I can't see it", "seconds": 1}]
    home = "http://192.168.1.20:11434/v1"
    assert talk("6", "192.168.1.20:11434/", "blind", "", "6", home, " gemma4 ", "") == 0
    assert "I showed it something orange, and it says “I can't see it”." in capsys.readouterr().out
    assert talk.tries == [(Choice("other", "blind", home), ""), (Choice("other", "gemma4", home), "")]
    assert read(talk.home) == Choice("other", "gemma4", home) and "other" not in ring
    assert talk("6", "openrouter.ai/api/v1/chat/completions", "qwen/qwen3-vl", "sk-or-1") == 0
    assert read(talk.home).address == "https://openrouter.ai/api/v1" and ring["other"] == "sk-or-1"
    assert talk("6", "http://example.com/v1", "6", "", "6", home, "", "") == 0  # not safe, no address, no model
    assert "Without https anybody on the way could read along." in capsys.readouterr().out
    assert read(talk.home).address == "https://openrouter.ai/api/v1"


@pytest.mark.parametrize(
    ("typed", "address"),
    [
        ("localhost:1234", "http://localhost:1234/v1"),
        ("studio.local:11434", "http://studio.local:11434/v1"),
        ("100.101.102.103:11434", "http://100.101.102.103:11434/v1"),
        ("api.mistral.ai", "https://api.mistral.ai/v1"),
        (" https://openrouter.ai/api/v1/ ", "https://openrouter.ai/api/v1"),
        ("ftp://x/v1", ""), ("http://[abc", ""), ("https://", ""), ("localhost:http", ""), ("", ""),
    ],
)  # fmt: skip
def test_an_address_the_way_people_type_it(typed, address):
    assert choose.clean(typed) == address


def test_a_keyring_that_takes_nothing(talk, monkeypatch, capsys):
    def put(account, secret, about):
        raise keyring.Locked("The keyring didn't take it: locked")

    monkeypatch.setattr(keyring, "put", put)
    with pytest.raises(AssertionError, match="nothing is left to answer"):
        talk("2", "sk-ant-1")
    assert "The keyring didn't take it: locked\n\nNothing has changed." in capsys.readouterr().out
    assert read(talk.home) is None


# ------------------------------------------------------------- a real try
def test_a_try_shows_a_picture(tmp_path, ring, monkeypatch):  # noqa: F811
    async def run():
        async with server((200, {}, claude_answer("Orange"))) as (url, asked):
            monkeypatch.setenv("MIRACLE_PRETEND", url.removesuffix("/v1"))
            said = await choose.attempt(Choice("claude", HAIKU), tmp_path, "sk-ant-new")
            assert said["ok"] and said["said"] == "Orange" and said["who"] == "Claude" and said["seconds"] >= 0
            assert not (await choose.attempt(Choice("claude", HAIKU), tmp_path))["ok"], "there is no key in the keyring"
            assert (await choose.attempt(None, tmp_path))["why"] == "Nobody does the thinking yet."
        ((_, headers, body),) = asked
        assert headers["x-api-key"] == "sk-ant-new" and body["messages"][0]["content"][0]["type"] == "image"
        async with server((200, {}, chat_answer("Orange"))) as (url, _):
            assert (await choose.attempt(Choice("other", "m", address=url), tmp_path, ""))["said"] == "Orange"

    asyncio.run(run())


def test_a_try_with_a_plan(tmp_path, code):  # noqa: F811
    said = asyncio.run(choose.attempt(Choice("claude-plan", HAIKU, program=str(code)), tmp_path))
    assert said["ok"] and said["said"] == 'open "Calculator"'

    class Empty(ClaudeCode):
        async def ask(self, *_, **__):
            raise UsedUp("no more")
            yield

    c = Empty(str(code), HAIKU, tmp_path)
    said = asyncio.run(choose.one_question(c))
    assert not said["ok"] and said["later"] and said["why"].startswith("Your Claude plan is used up for now.")


# --------------------------------------------------------------- the end
def test_the_end_of_all_keys(talk, ring, monkeypatch, capsys):  # noqa: F811
    told = [False]
    monkeypatch.setattr(chatgpt, "sign_out", lambda mine, auth: told[0])
    save(talk.home, Choice("claude-plan", HAIKU, program="/x/claude"))
    ring.update(claude="sk-ant-1", chatgpt="{}", other="o")
    assert choose.forget(talk.home) == 0 and ring == {} and list(talk.home.iterdir()) == []
    out = capsys.readouterr().out
    assert "Your key for Claude is gone from your keyring." in out and "delete it there too: platform.claude.com" in out
    assert "Your sign-in for ChatGPT is gone from your keyring.\nI couldn't tell ChatGPT" in out
    assert "OpenAI" not in out and "Claude Code stays" in out
    ring.update(chatgpt="{}")
    told[0] = True
    assert choose.forget(talk.home) == 0
    assert capsys.readouterr().out == "Your sign-in for ChatGPT is gone from your keyring, and ChatGPT knows.\n"
