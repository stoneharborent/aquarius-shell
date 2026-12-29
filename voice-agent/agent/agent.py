"""What the talk key does, and the commands around it. ../miracle starts this."""
import asyncio
import compileall
import contextlib
import datetime
import glob
import importlib.machinery
import json
import os
import pathlib
import shutil
import signal
import subprocess
import sys
import time

import press

PARTS = pathlib.Path(__file__).resolve().parent
HERE = PARTS.parent
RUN = pathlib.Path(press.RUN)
DIARY = HERE / "diary.jsonl"
KEEPS = 200  # requests in the diary
CHOICE = HERE / "thinks.json"  # who does the thinking; the brain writes it
LISTENER = os.environ.get("AQ_DICTATE_LISTENER", "/usr/libexec/aquarius/vane-dictate")
ENGINE = os.environ.get("AQ_DICTATE_ENGINE", "/dev/accel/accel*")
EARS = "aquarius-dictate.service"
NO_SPEECH = 4
BRAIN = "miracle-agent-brain.service"
PYTHON = "/usr/bin/python3"
BRAINS = PYTHON, "-IS", PARTS / "brain.py"


class Trouble(Exception):
    """Something the person has to hear about: what is wrong, and what helps."""

    def __init__(self, title, body=""):
        super().__init__(title)
        self.title, self.body = title, body


class Stopped(Exception):
    """The key was pressed before anything was done."""


async def run(*command, wait=20):
    """(exit code, output, complaints). A missing or stuck program is a failure, not a crash."""
    pipe = asyncio.subprocess.PIPE
    try:
        p = await asyncio.create_subprocess_exec(
            *map(str, command), stdin=asyncio.subprocess.DEVNULL, stdout=pipe, stderr=pipe)
    except OSError as problem:
        return 127, "", str(problem)
    try:
        out, err = await asyncio.wait_for(p.communicate(), wait)
    except TimeoutError:
        with contextlib.suppress(ProcessLookupError):
            p.kill()
        await p.wait()
        return 124, "", f"{command[0]} took too long"
    return p.returncode, out.decode(errors="replace"), err.decode(errors="replace")


def last_line(text):
    return (text.strip().splitlines() or [""])[-1]


def write(file, text):
    """All at once, and for nobody else to read."""
    new = file.with_name(file.name + ".new")
    new.touch(mode=0o600)
    new.write_text(text, encoding="utf-8")
    new.replace(file)


class Key:
    """The later presses. A key that is held down repeats itself: first after half
    a second, then thirty times a second. So a press counts only after a pause.
    And if the pause was short, nothing may follow it: when the computer is busy,
    the first repetition comes late."""

    PAUSE, SURE, FOLLOWS = 0.7, 1.5, 0.2

    def __init__(self):
        self.pressed = asyncio.Event()
        self.last = time.monotonic()
        self.loop = asyncio.get_running_loop()
        self.perhaps = None
        self.loop.add_signal_handler(signal.SIGUSR1, self.again)

    def again(self):
        before, self.last = self.last, time.monotonic()
        self.forget()
        if self.last - before > self.SURE:
            self.pressed.set()
        elif self.last - before > self.PAUSE:
            self.perhaps = self.loop.call_later(self.FOLLOWS, self.pressed.set)

    def forget(self):
        if self.perhaps:
            self.perhaps.cancel()
            self.perhaps = None

    async def let_go(self):
        """What is typed while Control and Command are down turns into shortcuts."""
        while (left := self.last + self.PAUSE - time.monotonic()) > 0:
            await asyncio.sleep(left)

    async def once_more(self):
        """After the end: is the key pressed for another request? One that is
        still held down from the last time is not."""
        self.forget()
        self.pressed.clear()
        while (left := self.last + self.SURE - time.monotonic()) > 0:
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(self.pressed.wait(), left)
                self.pressed.clear()
                return True
        return False


class Note:
    """One note that changes, instead of a pile of them. It stays as long as
    something goes on, and the last word goes away by itself."""

    file = RUN / "note"

    def __init__(self):
        self.id = 0
        self.said = None

    async def say(self, title, body="", stays=True):
        if self.said == (title, body, stays):
            return
        self.said = title, body, stays
        print(title, body, sep="\n" if body else "")
        before = self.id
        # A new one has to be urgent, or nobody sees it while they want quiet.
        # And even an urgent one leaves our bar after six seconds, unless it
        # turns urgent while it is there.
        await self.send("critical" if stays or not before else "normal", title, body)
        if self.id != before:
            for urgency in ("normal", "critical") if stays else ("normal",):
                await self.send(urgency, title, body)
            if last := before or self.last():
                await self.close(last)
            write(self.file, str(self.id))

    async def send(self, urgency, title, body):
        _, out, _ = await run("notify-send", "--app-name=Miracle", "--icon=audio-input-microphone-symbolic", "--print-id",
                              f"--replace-id={self.id}", f"--urgency={urgency}", "--", title, body, wait=5)
        if out.strip().isdigit():
            self.id = int(out)

    async def away(self):
        if self.id:
            await self.close(self.id)

    @classmethod
    def last(cls):
        try:
            return int(cls.file.read_text())
        except (OSError, ValueError):
            return 0

    @staticmethod
    async def close(number):
        await run("gdbus", "call", "--session", "--dest", "org.freedesktop.Notifications",
                  "--object-path", "/org/freedesktop/Notifications",
                  "--method", "org.freedesktop.Notifications.CloseNotification", number, wait=5)


class Diary:
    """What was said, which steps came of it and how long they took, for `miracle
    report`. No pictures, and nothing of what was in a window."""

    def __init__(self, words):
        self.start = time.monotonic()
        self.page = {"at": datetime.datetime.now().isoformat(" ", "seconds"), "said": words, "steps": []}

    def took(self):
        return round(time.monotonic() - self.start, 2)

    def add(self, event):
        if event["event"] != "picture":
            what = {k: v for k, v in event.items() if k != "event" and v not in (None, "")}
            self.page["steps"].append([self.took(), event["event"], what])

    def close(self, end, answer):
        self.page |= {"took": self.took(), "end": end, "answer": answer}
        with contextlib.suppress(OSError):
            write(DIARY, "\n".join([*self.pages(), json.dumps(self.page, ensure_ascii=False)][-KEEPS:]) + "\n")

    @staticmethod
    def pages():
        try:
            return DIARY.read_text(encoding="utf-8").splitlines()
        except OSError:
            return []


# ------------------------------------------------------------------ its ears
async def phase():
    """idle, recording, transcribing, error, or stopped when nothing answers."""
    try:
        return json.loads((await run(LISTENER, "status", "--json", wait=5))[1])["phase"]
    except (ValueError, KeyError):
        return "stopped"


async def open_ears():
    if not glob.glob(ENGINE):
        raise Trouble("I can't hear you", "This Mac's Neural Engine isn't available.")
    if await phase() == "stopped":
        await run("systemctl", "--user", "start", EARS)
        for _ in range(50):
            if await phase() != "stopped":
                break
            await asyncio.sleep(0.1)
        else:
            raise Trouble("I can't hear you", "Dictation doesn't answer. In Terminal: aquarius-dictate --check")
    code, _, err = await run(LISTENER, "start")
    if code:
        raise Trouble("I can't hear you", last_line(err))


async def done_talking(key, hands):
    """False when somebody else ended it: dictation's own key, or its five
    minutes. Trouble with the rest is told now and not after a long speech."""
    pressed = asyncio.ensure_future(key.pressed.wait())
    waiting = {pressed, hands}
    try:
        while True:
            done, waiting = await asyncio.wait(waiting, timeout=1, return_when=asyncio.FIRST_COMPLETED)
            if hands in done:
                hands.result()
            if pressed in done:
                return True
            if not done and await phase() != "recording":
                return False
    finally:
        pressed.cancel()


async def take_words():
    code, out, err = await run(LISTENER, "stop", "--print", wait=180)
    if code and code != NO_SPEECH:
        raise Trouble("I didn't get that", last_line(err))
    return "" if code else out.strip()


# ----------------------------------------------------------------- its brain
def known():
    try:
        return json.loads((RUN / "brain.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


async def is_there(facts):
    if "port" not in facts:
        return False
    try:
        _, line = await asyncio.wait_for(asyncio.open_connection("127.0.0.1", facts["port"]), 2)
    except (OSError, TimeoutError):
        return False
    line.close()
    return True


async def wake_brain():
    """Where it listens, and the word it wants to hear."""
    facts = known()
    if await is_there(facts):
        # Whoever does the thinking gets ready while the person still speaks.
        with contextlib.suppress(ProcessLookupError):
            os.kill(facts["pid"], signal.SIGUSR1)
        return facts
    if facts:
        await run("systemctl", "--user", "stop", BRAIN)
        (RUN / "brain.json").unlink(missing_ok=True)
    pretend = os.environ.get("MIRACLE_PRETEND", "")
    started, complaint, until = False, "", time.monotonic() + 8
    while not (facts := known()) and time.monotonic() < until:
        if not started:
            # Refused as long as another one has the name: it is on its way in or out.
            code, _, complaint = await run(
                "systemd-run", "--user", "--quiet", "--collect", f"--unit={BRAIN}", "--description=Miracle's brain",
                "-p", "PartOf=graphical-session.target", "-p", "NoNewPrivileges=yes", "-p", "UMask=0077", "-p", "TimeoutStopSec=5",
                f"--setenv=MIRACLE_APPS={RUN / 'apps.json'}", *([f"--setenv=MIRACLE_PRETEND={pretend}"] if pretend else []),
                *BRAINS, HERE, RUN)
            started = not code
        await asyncio.sleep(0.05 if started else 0.5)
    if why := facts.get("why"):
        raise Trouble(why, f"In Terminal: {HERE}/miracle brain")
    if "port" not in facts:
        raise Trouble("My brain doesn't start", last_line(complaint) or f"In Terminal: {HERE}/miracle report")
    return facts


async def list_apps():
    """Fresh each time: an app may be new. Without a new list the old one does."""
    code, out, err = await run(PYTHON, "-I", PARTS / "apps.py")
    if not code:
        write(RUN / "apps.json", out)
    elif not (RUN / "apps.json").exists():
        raise Trouble("I can't find your apps", last_line(err))


# ----------------------------------------------------------------- its hands
class Hands:
    """The program that sees the window and moves the mouse, for one request."""

    def __init__(self, process):
        self.p = process

    @classmethod
    async def get(cls):
        facts, _ = await asyncio.gather(wake_brain(), list_apps())
        where = f"ws://127.0.0.1:{facts['port']}/v1/session"
        pipe = asyncio.subprocess.PIPE
        try:
            hands = cls(await asyncio.create_subprocess_exec(
                PARTS / "hands", "miracle", "run", "--apps", RUN / "apps.json", "--ask", PARTS / "ask.js", "--brain", where,
                stdin=pipe, stdout=pipe, stderr=asyncio.subprocess.DEVNULL, limit=1 << 20,
                env={**os.environ, "FREEFALL_OWNER_TOKEN": facts["word"], "FREEFALL_OWNER_BRAIN": where}))
        except OSError as problem:
            raise Trouble("I can't move the mouse", str(problem)) from None
        try:
            first = await asyncio.wait_for(hands.next(), 15)
            if first["event"] != "ready":
                # The bar has room for a few words only: what helps comes first, and how to do it after that.
                helps, _, how = first["why"].partition("\n")
                raise Trouble(helps, how) if how else Trouble("I can't see your windows", helps)
        except TimeoutError:
            await hands.close()
            raise Trouble("I can't see your windows", "The desktop doesn't answer.") from None
        except BaseException:
            await hands.close()
            raise
        return hands

    async def next(self):
        while line := await self.p.stdout.readline():
            with contextlib.suppress(ValueError):
                return json.loads(line)
        return {"event": "end", "state": "failed", "why": "I lost my hands. Try it once more."}

    def do(self, words):
        self.p.stdin.write(json.dumps({"text": words}).encode() + b"\n")

    async def stop_at(self, key):
        await key.pressed.wait()
        self.tell(signal.SIGUSR1)
        await asyncio.sleep(3)
        self.tell(signal.SIGKILL)

    def tell(self, what):
        with contextlib.suppress(ProcessLookupError):
            self.p.send_signal(what)

    async def close(self):
        """It lets go of everything when its line closes."""
        self.p.stdin.close()
        try:
            await asyncio.wait_for(self.p.wait(), 2)
        except TimeoutError:
            self.tell(signal.SIGKILL)
            await self.p.wait()


# --------------------------------------------------------------- one request
async def sooner(work, key):
    """What `work` gives, unless the key is pressed first."""
    pressed = asyncio.ensure_future(key.pressed.wait())
    try:
        await asyncio.wait({work, pressed}, return_when=asyncio.FIRST_COMPLETED)
        if key.pressed.is_set():
            raise Stopped
        return work.result()
    finally:
        pressed.cancel()


async def carry_out(hands, words, note, key):
    """How it ended, and what to say about it."""
    diary, answer = Diary(words), ""
    stopper = asyncio.ensure_future(hands.stop_at(key))
    try:
        hands.do(words)
        while (event := await hands.next())["event"] != "end":
            diary.add(event)
            if event["event"] == "app":
                await note.say(f"“{words}”", f"Working in {event['name']}…")
            elif event["event"] == "say":
                answer = event["text"]
    finally:
        stopper.cancel()
    end = event["state"]
    if end != "done":
        answer = event["why"]
        if key.pressed.is_set():
            end, answer = "stopped", ""
    diary.close(end, answer)
    return end, answer


async def last_word(note, end, answer):
    if end == "failed":
        await note.say("That didn't work", answer, stays=False)
    elif end == "stopped":
        await note.say(answer or "Stopped", "What is done so far stays.", stays=False)
    elif len(answer) <= 60:
        await note.say(answer or "Done.", stays=False)
    else:
        await note.say("Miracle", answer, stays=False)


async def talk(words=""):
    """One request, and more of them as long as the key is pressed again."""
    key = Key()
    while True:
        code = await request(key, words)
        if not await key.once_more():
            return code
        words = ""


async def request(key, words):
    """From the first press to the answer."""
    note, hands, listening = Note(), None, False
    try:
        if not words:
            # Recording already: dictation's key was first, and this one says
            # where the words go.
            if await phase() != "recording":
                await open_ears()
                listening = True
                hands = asyncio.ensure_future(Hands.get())
                await note.say("Listening…", "Same keys when you're done")
                if not await done_talking(key, hands):
                    listening = False
                    await note.away()
                    return 0
            await note.say("One moment…")
            words = await take_words()
            listening = False
            if not words:
                await note.say("I didn't hear any words", stays=False)
                return 0
        # An impatient press while the words were written down means nothing.
        key.pressed.clear()
        await note.say(f"“{words}”", "One moment…")
        hands = hands or asyncio.ensure_future(Hands.get())
        ready = await sooner(hands, key)
        await key.let_go()
        end, answer = await carry_out(ready, words, note, key)
        await last_word(note, end, answer)
        return int(end == "failed")
    except Stopped:
        await note.say("Stopped", stays=False)
        return 0
    except Trouble as t:
        await note.say(t.title, t.body, stays=False)
        return 1
    finally:
        if listening:
            await run(LISTENER, "cancel")
        if hands:
            hands.cancel()
            with contextlib.suppress(asyncio.CancelledError, Trouble):
                await (await hands).close()


# ------------------------------------------------------------------ the rest
async def try_it():
    """One small question for whoever does the thinking."""
    code, out, err = await run(*BRAINS, "--try", HERE, RUN, wait=60)
    try:
        return json.loads(out)
    except ValueError:
        return {"ok": False, "why": last_line(err) or f"The question ended with {code}."}


async def setting(what):
    return await run(PYTHON, "-I", PARTS / "settings.py", what)


async def check():
    """A yes or a no for each part."""
    fine = True

    def tell(good, yes, no):
        nonlocal fine
        print("  yes  " + yes if good else "  NO   " + no)
        fine = fine and bool(good)

    RUN.mkdir(mode=0o700, exist_ok=True)
    code, _, err = await run(PARTS / "hands", "miracle", "look", wait=30)
    tell(not code, "I see your windows", f"I can't see your windows: {last_line(err)}")
    for line in (await setting("status"))[1].splitlines():
        good, _, text = line.partition(" ")
        tell(good == "yes", text, text)
    tell(glob.glob(ENGINE) and os.access(LISTENER, os.X_OK), "I can hear you", "I can't hear you: dictation isn't on this computer")
    try:
        await asyncio.gather(wake_brain(), list_apps())
        tell(True, "my brain is awake", "")
    except Trouble as t:
        tell(False, "", f"{t.title}. {t.body}")
    answer = await try_it()
    if answer.get("later"):  # nothing is missing, it only takes time
        print("  wait " + answer["why"])
    else:
        tell(answer["ok"], f"{answer.get('who')} answers after {answer.get('seconds')} seconds", answer.get("why"))
    return 0 if fine else 1


def choose():
    """Who does the thinking. The brain asks that itself."""
    RUN.mkdir(mode=0o700, exist_ok=True)
    # The hands bring the page to the front where one signs in.
    with contextlib.suppress(Trouble):
        asyncio.run(list_apps())
    env = {**os.environ, "MIRACLE_HANDS": str(PARTS / "hands"), "MIRACLE_APPS": str(RUN / "apps.json")}
    with subprocess.Popen([*BRAINS, "--choose", HERE, RUN], env=env) as questions:
        # Control-C is for the questions, and they say so.
        signal.signal(signal.SIGINT, signal.SIG_IGN)
        code = questions.wait()
    signal.signal(signal.SIGINT, signal.default_int_handler)
    if not code:
        # One that is awake still asks somebody else.
        asyncio.run(run("systemctl", "--user", "stop", BRAIN))
    return code


def still_good():
    """Somebody was chosen before, and still answers."""
    if not CHOICE.exists():
        return False
    RUN.mkdir(mode=0o700, exist_ok=True)
    answer = asyncio.run(try_it())
    if not answer["ok"]:
        print(answer["why"])
    return answer["ok"] or answer.get("later")


def setup():
    """What the one command does after the download. A second time does no harm."""
    if os.geteuid() == 0:
        print("Without sudo, please. This is only for your own account.")
        return 1
    if os.environ.get("XDG_SESSION_DESKTOP") != "miracleos":
        print("This needs the MiracleOS desktop. Choose it with the gear at the login screen, then do this again.")
        return 1
    if not (PARTS / ("brain/PIL/_imaging" + importlib.machinery.EXTENSION_SUFFIXES[0])).exists():
        print("This was made for another version of MiracleOS. Tell me about it, and I make a new one.")
        return 1
    print("One moment…")
    compileall.compile_dir(PARTS, quiet=2)
    code, _, err = asyncio.run(setting("on"))
    if code:
        print(last_line(err))
        return 1
    # One that still runs may be from before.
    asyncio.run(run("systemctl", "--user", "stop", BRAIN))
    if not still_good():
        print()
        if choose():
            print(f"To go on, in Terminal: {HERE}/miracle setup")
            return 1
    print()
    if asyncio.run(check()):
        print("\nSomething is missing. Copy these lines into our chat, and we find out what.")
        return 1
    print("\nReady. Press Control-Command-M, say what you want, press the same keys again.")
    return 0


async def report():
    """For whoever helps: the last requests, and what the brain noted."""
    lines = [f"Miracle's test, {datetime.datetime.now():%Y-%m-%d %H:%M}"]
    with contextlib.suppress(OSError):
        lines.append((PARTS / "version").read_text().strip())
    for page in map(json.loads, Diary.pages()[-30:]):
        lines += ["", f"{page['at']}  “{page['said']}”"]
        lines += [f"  {at:6.2f}  {kind}  " + ", ".join(f"{k}: {v}" for k, v in what.items()) for at, kind, what in page["steps"]]
        lines.append(f"  {page['took']:6.2f}  {page['end']}: {page['answer']}")
    _, out, _ = await run("journalctl", "--user", "-b", "-u", BRAIN, "-n", "80", "-o", "cat", "--no-pager")
    text = "\n".join([*lines, "", "The brain:", out.strip()]) + "\n"
    print(text)
    # wl-copy stays behind to serve the clipboard, so it may not hold our pipes.
    nothing = asyncio.subprocess.DEVNULL
    try:
        p = await asyncio.create_subprocess_exec("wl-copy", stdin=asyncio.subprocess.PIPE, stdout=nothing, stderr=nothing)
        await asyncio.wait_for(p.communicate(text.encode()), 5)
    except (OSError, TimeoutError):
        return 1
    if not p.returncode:
        print("All of this is on your clipboard now. Paste it into our chat.")
    return p.returncode


def remove(sure):
    if not sure and input("Take Miracle's test off this computer? Type yes: ").strip().lower() != "yes":
        print("Nothing changed.")
        return 0
    code, out, err = asyncio.run(setting("off"))
    if code:
        print(f"I couldn't put your settings back, so I stop here: {last_line(err)}")
        return 1
    print(out.strip())
    # One that is at work stops at the next press, and leaves when no other follows.
    for _ in range(30):
        if press.first():
            break
        time.sleep(Key.SURE + 0.3)

    async def clear():
        await run("systemctl", "--user", "stop", BRAIN)
        if last := Note.last():
            await Note.close(last)
        return await run(*BRAINS, "--forget", HERE, RUN, wait=120)

    code, out, err = asyncio.run(clear())
    if code:
        print(f"I couldn't look for your keys, so I stop here: {last_line(err)}")
        return 1
    if out.strip():
        print(out.strip())
    shutil.rmtree(RUN, ignore_errors=True)
    for ours in (HERE / "miracle", HERE / "README.txt", DIARY, CHOICE):
        ours.unlink(missing_ok=True)
    shutil.rmtree(PARTS)
    try:
        HERE.rmdir()
        print(f"The folder {HERE} is gone.")
    except OSError:
        print(f"{HERE} holds something of yours, so I left that there.")
    return 0


def main(args, about):
    os.umask(0o077)
    # Line by line, also when somebody sends it into a file.
    sys.stdout.reconfigure(line_buffering=True)
    try:
        match args:
            case []:
                return asyncio.run(talk())
            case ["--text", words]:
                return asyncio.run(talk(words))
            case ["setup"]:
                return setup()
            case ["check"]:
                return asyncio.run(check())
            case ["brain"] | ["key"]:
                return choose()
            case ["report"]:
                return asyncio.run(report())
            case ["remove"] | ["remove", "--yes"]:
                return remove("--yes" in args)
    except (KeyboardInterrupt, EOFError):
        print("\nStopped.")
        return 130
    print(about)
    return 0 if args in (["help"], ["--help"], ["-h"]) else 2
