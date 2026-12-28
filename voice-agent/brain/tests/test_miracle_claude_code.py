"""Claude through the person's own Claude Code. A small program stands in for
it, with the lines that the real one (2.1.358) wrote in the same situations."""

import asyncio
import json
import os
import stat
import sys
from contextlib import aclosing

import pytest
from test_miracle_claude import PICTURE

from freefall.miracle import claude_code
from freefall.miracle.asking import Declined, NoLine, SignedOut, UsedUp, again_in, clock
from freefall.miracle.claude_code import ClaudeCode, Trouble, program, signed_in, surroundings

UNTIL = 1798484663
STAND_IN = r"""#!%s -I
import json, os, sys, time

args = sys.argv[1:]
if args[:2] == ["auth", "status"]:
    how = open(__file__ + ".auth").read()
    print(json.dumps({"loggedIn": how != "none", "authMethod": how}))
    sys.exit(how == "none")


def note(**what):
    with open(__file__ + ".log", "a") as f:
        f.write(json.dumps({"pid": os.getpid(), **what}) + "\n")


def say(**event):
    print(json.dumps(event), flush=True)


def stream(kind, **more):
    say(type="stream_event", event={"type": kind, **more}, api_message_id="msg_1")


def stop(reason):
    stream("message_delta", delta={"stop_reason": reason}, usage={"output_tokens": 20})
    stream("message_stop")


def result(status, kind=None, text="x"):
    more = {"api_error": kind} if kind else {}
    say(type="result", subtype="success", is_error=True, api_error_status=status, result=text, **more)
    sys.exit(1)


if "--permission-prompts" not in args or os.path.exists(__file__ + ".old"):
    sys.exit("error: unknown option '--permission-prompts'")
told = open(args[args.index("--system-prompt-file") + 1]).read()
note(args=args, env=dict(os.environ), at=os.getcwd(), told=told)
line = sys.stdin.readline()
if not line:
    note(unused=True)
    sys.exit()
note(asked=json.loads(line))
how = json.loads(line)["message"]["content"][-1]["text"].split()[0]
say(type="system", subtype="init")
limit = {"status": "rejected", "isUsingOverage": False}
if how == "plan":
    say(type="rate_limit_event", rate_limit_info={**limit, "resetsAt": %d, "rateLimitType": "five_hour"})
    result(429, "usage_limit_reached", "You've hit your limit")
if how == "often":
    say(type="rate_limit_event", rate_limit_info=limit)
    result(429)
if how == "busy":
    result(529, text="API Error: 529 Overloaded")
if how == "ended":
    result(403, text="Claude Code can't use your Claude subscription")
if how == "expired":
    result(401, text="Failed to authenticate")
if how == "credit":
    result(400, text="Credit balance is too low")
if how == "nobody":
    result(None, "no_credential", "Not logged in")
if how == "offline":
    result(None, "connection_failed", "API Error: Connection refused")
if how == "falls":
    sys.exit("Segmentation fault")
usage = {"input_tokens": 10, "output_tokens": 1, "cache_read_input_tokens": 4000, "cache_creation_input_tokens": 0}
stream("message_start", message={"usage": usage})
if how == "refuse":
    stop("refusal")
else:
    stream("content_block_start", index=0, content_block={"type": "thinking", "thinking": ""})
    stream("content_block_delta", index=0, delta={"type": "signature_delta", "signature": "abc"})
    for piece in ('open "Calc', 'ulator"\n'):
        stream("content_block_delta", index=1, delta={"type": "text_delta", "text": piece})
    if how == "breaks":
        stream("message_stop")
        result(None, "unexpected_response")
    stop("max_tokens" if how == "long" else "end_turn")
if how in ("refuse", "long"):
    # The real one goes on by itself. Nobody may hear that.
    time.sleep(0.05)
    stream("message_start", message={"usage": usage})
    stream("content_block_delta", index=0, delta={"type": "text_delta", "text": "press return\n"})
    time.sleep(20)
    note(stayed=True)
note(end=sys.stdin.read())
""" % (sys.executable, UNTIL)


@pytest.fixture
def code(tmp_path, monkeypatch):
    """A computer with Claude Code on it, for somebody who also has a key."""
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("PATH", "/usr/bin:/bin")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-of-somebody")
    file = tmp_path / ".local" / "bin" / "claude"
    file.parent.mkdir(parents=True)
    file.write_text(STAND_IN)
    file.chmod(0o755)
    (file.parent / "claude.auth").write_text("claude.ai")
    (tmp_path / "run").mkdir()
    return file


def log(code):
    file = code.with_name("claude.log")
    return [json.loads(line) for line in file.read_text().splitlines()] if file.exists() else []


def asker(code, **kw):
    return ClaudeCode(str(code), "claude-haiku-5-5", code.parents[2] / "run", **kw)


async def ask(claude, *args, **kw):
    return [p async for p in claude.ask(*args, **kw)]


def test_what_is_asked_and_what_comes_back(code):
    async def run():
        c = asker(code, ahead=False)
        assert await ask(c, "the rules", "hello there", images=(PICTURE,)) == ['open "Calc', 'ulator"\n']
        assert (c.timing.input_tokens, c.timing.output_tokens, c.kept) == (4010, 20, 4000)
        assert c.timing.first_token_at >= c.timing.request_start and not c.timing.truncated
        await c.close()

    asyncio.run(run())
    begun, asked, ended = log(code)
    flags, env = begun["args"], begun["env"]
    assert begun["told"] == "the rules"
    assert flags[flags.index("--model") + 1] == "claude-haiku-5-5" and flags[flags.index("--effort") + 1] == "low"
    # No tools, and nothing of what the person has set up for themselves.
    assert flags[flags.index("--tools") + 1] == "" and flags[flags.index("--setting-sources") + 1] == ""
    assert {"--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"} <= set(flags)
    assert os.listdir(begun["at"]) == [] and begun["at"].startswith(str(code.parents[2] / "run"))
    # A key would be billed instead of the plan.
    assert "ANTHROPIC_API_KEY" not in env and "sk-ant" not in json.dumps(begun)
    assert env["HOME"] == str(code.parents[2]) and env["CLAUDE_CODE_MAX_RETRIES"] == "0"
    # Words on a web page, like @~/.ssh/id_ed25519, are words and no file to read.
    assert env["CLAUDE_CODE_DISABLE_ATTACHMENTS"] == "1"
    picture, text = asked["asked"]["message"]["content"]
    assert picture["source"]["media_type"] == "image/jpeg" and picture["source"]["data"] == PICTURE.b64()
    assert text == {"type": "text", "text": "hello there"}
    assert ended["end"] == "", "one question for each process"
    told = next((code.parents[2] / "run").glob("told-*.txt"))
    assert stat.S_IMODE(told.stat().st_mode) & 0o022 == 0


def test_the_next_one_waits_already(code):
    async def run():
        c = asker(code)
        await c.ready("the rules")
        await c.ready("the rules")  # pressed twice
        while len(log(code)) < 1:
            await asyncio.sleep(0.01)
        assert await ask(c, "the rules", "hello") == ['open "Calc', 'ulator"\n']
        while len([x for x in log(code) if "told" in x]) < 2:
            await asyncio.sleep(0.01)
        first, second = [x for x in log(code) if "told" in x]
        (question,) = [x for x in log(code) if "asked" in x]
        assert question["pid"] == first["pid"] != second["pid"]
        assert await ask(c, "the rules", "hello") == ['open "Calc', 'ulator"\n']
        assert [x["pid"] for x in log(code) if "asked" in x] == [first["pid"], second["pid"]]
        # Another app is on this computer now, so the rules are others.
        assert await ask(c, "other rules", "hello") == ['open "Calc', 'ulator"\n']
        last = [x["pid"] for x in log(code) if "asked" in x][-1]
        assert [x["told"] for x in log(code) if x["pid"] == last and "told" in x] == ["other rules"]
        await c.close()
        assert not c.leaving and c.waiting is None

    asyncio.run(run())
    for pid in {x["pid"] for x in log(code)}:
        with pytest.raises(ProcessLookupError):
            os.kill(pid, 0)


def test_one_that_has_died_while_it_waited(code):
    async def run():
        c = asker(code)
        await c.ready("the rules")
        while not log(code):
            await asyncio.sleep(0.01)
        _, begun = c.waiting
        p = await begun
        p.kill()
        await p.wait()
        assert await ask(c, "the rules", "hello") == ['open "Calc', 'ulator"\n']
        await c.close()

    asyncio.run(run())


@pytest.mark.parametrize("how", ["refuse", "long"])
def test_what_it_adds_by_itself_is_not_heard(code, how):
    async def run():
        c = asker(code, ahead=False)
        if how == "refuse":
            with pytest.raises(Declined) as e:
                await ask(c, "s", "refuse this")
            assert again_in(e.value) is None and c.in_words(e.value).startswith("Claude won't help with this one.")
        else:
            assert await ask(c, "s", "long one") == ['open "Calc', 'ulator"\n']
            assert c.timing.truncated
        async with asyncio.timeout(3):
            await c.close()

    asyncio.run(run())
    assert not any("stayed" in x for x in log(code))


@pytest.mark.parametrize(
    ("how", "kind", "again", "words"),
    [
        ("plan", UsedUp, None, f"Your Claude plan is used up until {clock(UNTIL)}. To use another one, in Terminal:"),
        ("often", None, 1.0, "That was too much for your Claude account at once."),
        ("busy", None, 1.0, "Claude is very busy right now."),
        ("ended", None, None, "Claude says that your plan has ended"),
        ("expired", None, None, "You aren't signed in to Claude any more. In Terminal: ~/miracle-agent/miracle brain"),
        ("nobody", SignedOut, None, "You aren't signed in to Claude any more."),
        ("credit", None, None, "Claude Code uses credit instead of your plan"),
        ("offline", NoLine, 1.0, "I can't reach Claude. Is the internet on?"),
        ("breaks", None, 1.0, "Claude is very busy right now."),
        ("falls", None, 1.0, "Claude is very busy right now."),
    ],
)
def test_every_refusal_has_its_words(code, how, kind, again, words):
    async def run():
        c = asker(code, ahead=False)
        with pytest.raises(Exception) as e:
            await ask(c, "s", f"{how} please")
        assert kind is None or type(e.value) is kind
        assert again_in(e.value) == again
        assert c.in_words(e.value).startswith(words)
        await c.close()

    asyncio.run(run())


def test_an_old_program_and_none_at_all(code):
    async def run(words):
        c = asker(code)
        await c.ready("s")
        await asyncio.sleep(0.1)
        with pytest.raises(Trouble) as e:
            await ask(c, "s", "hello")
        assert again_in(e.value) is None and c.in_words(e.value).startswith(words)
        await c.close()

    code.with_name("claude.old").touch()
    asyncio.run(run("Claude Code on this computer is too old for this. In Terminal: claude update"))
    code.unlink()
    asyncio.run(run("Claude Code isn't on this computer any more. In Terminal: ~/miracle-agent/miracle brain"))


def test_a_stop_in_the_middle(code):
    async def run():
        c = asker(code, ahead=False)
        async with aclosing(c.ask("s", "long one")) as pieces:
            async for _ in pieces:
                break  # the person has pressed the key
        async with asyncio.timeout(3):
            await c.close()

    asyncio.run(run())
    assert not any("stayed" in x for x in log(code))


def test_where_it_is(code, monkeypatch, tmp_path):
    monkeypatch.setenv("PATH", "/nowhere")
    monkeypatch.setattr(claude_code, "PLACES", ("~/.local/bin",))
    assert program() == str(code)
    other = tmp_path / "claude"
    other.write_text("")
    assert program(str(other)) == str(code), "that one can't be started"
    other.chmod(0o755)
    assert program(str(other)) == str(other)
    code.unlink()
    assert program() == ""


@pytest.mark.parametrize(
    ("auth", "how"), [("claude.ai", "plan"), ("oauth_token", "plan"), ("api_key", "other"), ("none", "")]
)
def test_how_somebody_is_signed_in(code, auth, how):
    code.with_name("claude.auth").write_text(auth)
    assert signed_in(str(code)) == how
    assert signed_in(str(code.with_name("nothing"))) == ""


def test_a_pretend_claude_gets_a_pretend_pass(code, monkeypatch):
    monkeypatch.setenv("CLAUDE_CODE_OAUTH_TOKEN", "a real one")
    assert not {k for k in surroundings(str(code)) if k.startswith(("ANTHROPIC", "CLAUDE_CODE"))}
    env = surroundings(str(code), "http://127.0.0.1:9")
    assert env["ANTHROPIC_BASE_URL"] == "http://127.0.0.1:9" and env["CLAUDE_CODE_OAUTH_TOKEN"] == "pretend"
