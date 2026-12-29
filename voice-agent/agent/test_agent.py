#!/usr/bin/env python3
"""Tests the talk key with stand-ins. Needs no Mac, no microphone and no Claude.

    python3 voice-agent/agent/test_agent.py

The stand-ins write down how they were called. The real hands and the real brain
have tests of their own, and rehearsal/agent.sh tries all of it together.
"""
import contextlib
import json
import os
import pathlib
import pty
import shutil
import signal
import socket
import stat
import subprocess
import tempfile
import time
import unittest

HERE = pathlib.Path(__file__).resolve().parent

# Keeps its phase in a file. No file means that the service isn't running.
LISTENER = """#!/bin/sh
echo "listener $*" >> "$T/calls"
[ -e "$T/phase" ] || { echo '{"phase":"stopped"}'; exit 3; }
case "$1" in
    status) echo "{\\"phase\\":\\"$(cat "$T/phase")\\"}" ;;
    start) [ ! -e "$T/no-microphone" ] || { echo "error: no microphone" >&2; exit 1; }
           echo recording > "$T/phase" ;;
    cancel) echo idle > "$T/phase" ;;
    stop) echo idle > "$T/phase"; [ -s "$T/speech" ] || exit 4; cat "$T/speech" ;;
esac
"""
SYSTEMCTL = """#!/bin/sh
echo "systemctl $*" >> "$T/calls"
case "$*" in *start*) echo idle > "$T/phase" ;; esac
"""
# Gives a new note a number, and one that is replaced keeps its own.
NOTIFY = """#!/bin/sh
printf '%s|' "$@" | tr '\\n' ' ' >> "$T/notes"; echo >> "$T/notes"
for word; do case "$word" in --replace-id=*) id="${word#*=}" ;; esac; done
[ "$id" != 0 ] || { id=$(($(cat "$T/last-note" 2> /dev/null || echo 40) + 1)); echo "$id" > "$T/last-note"; }
echo "$id"
"""
SYSTEMD_RUN = """#!/bin/sh
echo "systemd-run $*" >> "$T/calls"
[ ! -e "$T/no-brain" ] || { echo "Failed to start it" >&2; exit 1; }
cp "$T/brain" "$XDG_RUNTIME_DIR/miracle-agent/brain.json"
"""
TELLS = '#!/bin/sh\necho "$(basename "$0") $*" >> "$T/calls"\n'
WL_COPY = '#!/bin/sh\ncat > "$T/clipboard"\n'
# Ready, takes the words, then does what is in `events`. A number is a pause.
HANDS = """#!/usr/bin/env python3
import json, os, pathlib, signal, sys, time
here = pathlib.Path(os.environ["T"])
def tell(**event):
    print(json.dumps(event), flush=True)
def stop(*_):
    tell(event="end", state="stopped", why="")
    os._exit(0)
if sys.argv[2] == "look":
    sys.exit((here / "blind").read_text() if (here / "blind").exists() else 0)
if (here / "blind").exists():
    tell(event="end", state="failed", why=(here / "blind").read_text())
    sys.exit(1)
if not (here / "deaf").exists():
    signal.signal(signal.SIGUSR1, stop)
else:
    signal.signal(signal.SIGUSR1, signal.SIG_IGN)
tell(event="ready")
line = sys.stdin.readline()
if not line:
    sys.exit(0)
with open(here / "heard", "a") as file:
    file.write(json.loads(line)["text"] + "\\n")
(here / "owner").write_text(os.environ["FREEFALL_OWNER_TOKEN"] + " " + os.environ["FREEFALL_OWNER_BRAIN"])
for event in json.loads((here / "events").read_text()):
    if isinstance(event, dict):
        tell(**event)
    else:
        time.sleep(event)
"""
APPS = "print('{}')\n"
# Somebody is chosen by a word: "good", or the reason why they don't answer.
BRAIN = """import json, os, pathlib, sys
here = pathlib.Path(os.environ["T"])
what, home, folder = sys.argv[1], pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
with open(here / "calls", "a") as file:
    file.write(f"brain {what} {home} {folder}\\n")
assert folder.stat().st_mode & 0o777 == 0o700
choice = home / "thinks.json"
who = choice.read_text() if choice.exists() else ""
if what == "--try":
    if (here / "crash").exists():
        sys.exit("it fell over")
    print(json.dumps({"ok": True, "who": "Claude", "said": "Orange", "seconds": 0.8} if who == "good" else
                     {"ok": False, "who": "Claude", "why": who or "Nobody does the thinking yet.", "later": "used up" in who}))
elif what == "--choose":
    if not (os.access(os.environ["MIRACLE_HANDS"], os.X_OK) and os.path.exists(os.environ["MIRACLE_APPS"])):
        sys.exit("nobody can bring a page to the front")
    try:
        choice.write_text(input("Number: "))
    except KeyboardInterrupt:
        print("\\nStopped. Nothing has changed.")
        sys.exit(130)
elif (here / "locked").exists():
    sys.exit("the keyring is locked")
elif who:
    choice.unlink()
    print("Your key for Claude is gone from your keyring.")
"""
SETTINGS = """import os, pathlib, sys
here = pathlib.Path(os.environ["T"])
with open(here / "calls", "a") as file:
    file.write(f"settings {sys.argv[1]}\\n")
if (here / "stubborn").exists():
    sys.exit("no settings here")
print({"on": "", "off": "The shortcut is gone.", "status": "yes the key works\\nyes your apps talk"}[sys.argv[1]])
"""
DONE = [{"event": "app", "name": "Files"}, {"event": "did", "ok": True, "error": None}, {"event": "picture", "ms": 90},
        {"event": "say", "text": "It is sorted by date."}, {"event": "end", "state": "done", "why": ""}]


class TalkKey(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.here = pathlib.Path(folder.name)
        self.bin, self.agent, run = self.here / "bin", self.here / "miracle-agent", self.here / "run"
        parts = self.agent / "parts"
        for one in (self.bin, parts, run):
            one.mkdir(parents=True)
        run.chmod(0o700)
        self.run = run / "miracle-agent"
        shutil.copy(HERE / "miracle", self.agent)
        shutil.copy(HERE / "README.txt", self.agent)
        for name in ("press.py", "agent.py"):
            shutil.copy(HERE / name, parts)
        for name, text in {"apps.py": APPS, "brain.py": BRAIN, "settings.py": SETTINGS, "hands": HANDS, "ask.js": ""}.items():
            (parts / name).write_text(text)
        (parts / "hands").chmod(0o755)
        for name, text in {"listener": LISTENER, "systemctl": SYSTEMCTL, "notify-send": NOTIFY, "systemd-run": SYSTEMD_RUN,
                           "gdbus": TELLS, "journalctl": '#!/bin/sh\necho "turn 1: looked 0.1 s"\n', "wl-copy": WL_COPY}.items():
            (self.bin / name).write_text(text)
            (self.bin / name).chmod(0o755)
        self.put("accel0")
        self.put("phase", "idle")
        self.put("speech", "Sort it by date")
        self.put("events", json.dumps(DONE))
        # A line that somebody listens on, and a program that hears the knock.
        door = socket.create_server(("127.0.0.1", 0))
        self.addCleanup(door.close)
        self.sleeper = subprocess.Popen(["sh", "-c", 'trap "echo knock >> $T/knocks" USR1; while :; do sleep 0.05; done'],
                                        env={"PATH": "/usr/bin:/bin", "T": str(self.here)})
        self.addCleanup(self.sleeper.wait)
        self.addCleanup(self.sleeper.kill)
        self.put("brain", json.dumps({"port": door.getsockname()[1], "word": "w" * 64, "pid": self.sleeper.pid}))
        self.started = []
        self.addCleanup(lambda: [p.kill() for p in self.started if p.poll() is None])

    def put(self, name, text="x"):
        (self.here / name).write_text(text)

    def get(self, name):
        path = self.here / name
        return path.read_text().strip() if path.exists() else None

    def env(self):
        return {"PATH": f"{self.bin}:/usr/bin:/bin", "T": str(self.here), "XDG_RUNTIME_DIR": str(self.run.parent),
                "XDG_SESSION_DESKTOP": "miracleos", "HOME": str(self.here),
                "AQ_DICTATE_LISTENER": str(self.bin / "listener"), "AQ_DICTATE_ENGINE": str(self.here / "accel*")}

    def start(self, *words):
        p = subprocess.Popen([self.agent / "miracle", *words], env=self.env(), text=True,
                             stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.started.append(p)
        return p

    def ends(self, p, code=0):
        out, err = p.communicate(timeout=20)
        self.assertEqual(p.returncode, code, out + err)
        self.assertEqual(err, "")
        return out

    def do(self, *words, code=0):
        return self.ends(self.start(*words), code)

    def until(self, what, within=8):
        end = time.monotonic() + within
        while not what():
            self.assertLess(time.monotonic(), end, "this never happened")
            time.sleep(0.02)

    def listen(self):
        """The first press, until it listens and the finger has left the key."""
        p = self.start()
        self.until(lambda: self.get("phase") == "recording" and "Listening" in (self.get("notes") or ""))
        time.sleep(0.8)
        return p

    def hold(self, p):
        """What a key does that stays down for another half a second. Gives the
        time when it was heard last: on a busy computer everything else is late."""
        for _ in range(16):
            os.kill(p.pid, signal.SIGUSR1)
            time.sleep(0.03)
        return time.monotonic()

    def sleep_until(self, when):
        time.sleep(max(0, when - time.monotonic()))

    def notes(self):
        """(number it replaces, urgency, title, text) of each."""
        found = []
        for line in (self.get("notes") or "").splitlines():
            words = line.rstrip("|").split("|")
            options = dict(w[2:].split("=", 1) for w in words if w.startswith("--") and "=" in w)
            title, *text = words[words.index("--") + 1:]
            found.append((int(options["replace-id"]), options["urgency"], title, "".join(text)))
        return found

    # -------------------------------------------------------------- the key
    def test_two_presses_do_what_was_said(self):
        first = self.listen()
        self.do()
        self.assertIn("It is sorted by date.", self.ends(first))
        self.assertEqual(self.get("heard"), "Sort it by date")
        self.assertEqual(self.get("phase"), "idle")
        words = "“Sort it by date”"
        self.assertEqual(self.notes(), [
            (0, "critical", "Listening…", "Same keys when you're done"),
            (41, "normal", "Listening…", "Same keys when you're done"),
            (41, "critical", "Listening…", "Same keys when you're done"),
            (41, "critical", "One moment…", ""),
            (41, "critical", words, "One moment…"),
            (41, "critical", words, "Working in Files…"),
            (41, "normal", "It is sorted by date.", ""),
        ])

    def test_only_our_hands_get_the_word(self):
        self.do("--text", "Sort it")
        word, where = self.get("owner").split()
        self.assertEqual(word, "w" * 64)
        self.assertTrue(where.startswith("ws://127.0.0.1:"))
        self.assertEqual(stat.S_IMODE(self.run.stat().st_mode), 0o700)
        self.assertNotIn(word, self.get("calls") + self.get("miracle-agent/diary.jsonl"))

    def test_a_key_held_down_is_one_press(self):
        first = self.start()
        self.until(lambda: self.get("phase") == "recording")
        for _ in range(12):
            self.do()
            time.sleep(0.05)
        self.assertEqual(self.get("phase"), "recording")
        self.assertIsNone(self.get("heard"))
        time.sleep(0.8)
        self.do()
        self.ends(first)
        self.assertEqual(self.get("heard"), "Sort it by date")

    def test_a_key_held_down_on_a_busy_computer(self):
        first = self.start()
        self.until(lambda: self.get("phase") == "recording")
        self.sleep_until(self.hold(first) + 1.1)
        self.sleep_until(self.hold(first) + 0.4)
        self.assertEqual(self.get("phase"), "recording")
        time.sleep(0.5)
        self.do()
        self.ends(first)
        self.assertEqual(self.get("heard"), "Sort it by date")

    def test_nothing_is_done_while_the_key_is_down(self):
        first = self.listen()
        os.kill(first.pid, signal.SIGUSR1)
        time.sleep(0.5)
        for _ in range(3):
            self.hold(first)
            self.assertIsNone(self.get("heard"))
        self.ends(first)
        self.assertEqual(self.get("heard"), "Sort it by date")

    def stopped(self):
        """At work, and then the stop key. Gives the time when that was pressed."""
        self.put("events", json.dumps([*DONE[:1], 30]))
        first = self.listen()
        self.do()
        self.until(lambda: "Working in Files" in self.get("notes"))
        time.sleep(1.6)
        self.do()
        pressed = time.monotonic()
        # Hands that don't hear it are stopped after three seconds.
        self.until(lambda: "Stopped" in self.get("notes"), within=1)
        self.assertEqual(self.notes()[-1], (41, "normal", "Stopped", "What is done so far stays."))
        return first, pressed

    def test_the_key_stops_the_work(self):
        first, pressed = self.stopped()
        # Held a little long: it may not start the next request.
        self.sleep_until(pressed + 1)
        self.hold(first)
        self.ends(first)
        self.assertEqual(self.get("phase"), "idle")
        self.assertEqual(self.get("calls").count("listener start"), 1)

    def test_a_press_soon_after_the_stop_is_the_next_request(self):
        first, pressed = self.stopped()
        self.put("events", json.dumps(DONE))
        self.sleep_until(pressed + 1)
        self.do()
        self.until(lambda: self.get("phase") == "recording")
        time.sleep(1)
        self.do()
        self.ends(first)
        self.assertEqual(self.get("calls").count("listener start"), 2)
        self.assertEqual(self.notes()[-1][2], "It is sorted by date.")

    def test_hands_that_do_not_stop_are_stopped(self):
        self.put("deaf")
        self.put("events", json.dumps([*DONE[:1], 30]))
        first = self.start("--text", "Sort it")
        self.until(lambda: "Working in Files" in (self.get("notes") or ""))
        time.sleep(0.8)
        self.do()
        self.ends(first)
        self.assertEqual(self.notes()[-1][2], "Stopped")

    def test_hands_that_stop_by_themselves(self):
        why = "Stopped by the lock screen"
        self.put("events", json.dumps([*DONE[:1], {"event": "end", "state": "stopped", "why": why}]))
        self.do("--text", "Sort it")
        self.assertEqual(self.notes()[-1][2:], (why, "What is done so far stays."))

    def test_silence(self):
        self.put("speech", "")
        first = self.listen()
        self.do()
        self.assertIn("I didn't hear any words", self.ends(first))
        self.assertIsNone(self.get("heard"))

    def test_the_key_of_dictation_takes_the_words(self):
        first = self.listen()
        self.put("phase", "transcribing")
        self.ends(first)
        self.assertIsNone(self.get("heard"))
        self.assertIn("CloseNotification 41", self.get("calls"))
        self.assertNotIn("listener stop", self.get("calls"))

    def test_words_that_dictation_is_recording(self):
        self.put("phase", "recording")
        self.assertIn("It is sorted by date.", self.do())
        self.assertEqual(self.get("heard"), "Sort it by date")

    def test_an_answer_too_long_for_a_title(self):
        long = "The newest firmware for the Nikon ZR is version 2.00, and it is from December."
        self.put("events", json.dumps([{"event": "say", "text": long}, DONE[-1]]))
        self.do("--text", "Look it up")
        self.assertEqual(self.notes()[-1], (41, "normal", "Miracle", long))

    def test_the_last_answer_leaves_when_a_new_request_comes(self):
        self.do("--text", "Sort it")
        self.do("--text", "Sort it again")
        self.assertIn("CloseNotification 41", self.get("calls"))
        self.assertEqual(self.notes()[-1][0], 42)

    # ------------------------------------------------------------- trouble
    def test_when_nobody_can_think_it_is_told_at_once(self):
        self.put("brain", '{"why": "I have no key for Claude yet"}')
        out = self.ends(self.start(), code=1)
        self.assertIn("I have no key for Claude yet", out)
        self.assertIn(f"In Terminal: {self.agent}/miracle brain", out)
        self.assertEqual(self.get("phase"), "idle")
        self.assertIn("listener cancel", self.get("calls"))

    def test_a_brain_that_does_not_start(self):
        self.put("no-brain")
        self.assertIn("Failed to start it", self.do("--text", "Sort it", code=1))

    def test_a_brain_that_is_awake_hears_the_knock(self):
        self.do("--text", "Sort it")
        self.do("--text", "Sort it")
        self.assertEqual(self.get("calls").count("systemd-run"), 1)
        self.until(lambda: self.get("knocks"))

    def test_a_brain_that_is_gone_is_started_again(self):
        self.run.mkdir(mode=0o700)
        (self.run / "brain.json").write_text('{"port": 1, "word": "old", "pid": 1}')
        self.do("--text", "Sort it")
        self.assertIn("systemctl --user stop miracle-agent-brain.service", self.get("calls"))
        self.assertEqual(self.get("heard"), "Sort it")

    def test_no_neural_engine(self):
        (self.here / "accel0").unlink()
        self.assertIn("Neural Engine", self.do(code=1))

    def test_a_microphone_that_does_not_work(self):
        self.put("no-microphone")
        self.assertIn("error: no microphone", self.do(code=1))

    def test_ears_that_sleep_are_woken(self):
        (self.here / "phase").unlink()
        first = self.listen()
        self.do()
        self.ends(first)
        self.assertIn("systemctl --user start aquarius-dictate.service", self.get("calls"))

    def test_windows_that_can_not_be_seen(self):
        self.put("blind", "no windows here")
        self.assertIn("I can't see your windows\nno windows here\n", self.do("--text", "Sort it", code=1))
        # There is room for a few words only, so what helps comes first.
        self.put("blind", "Lock and unlock\nThe search finds it.")
        self.do("--text", "Sort it", code=1)
        self.assertEqual(self.notes()[-1][2:], ("Lock and unlock", "The search finds it."))

    def test_hands_that_break_off(self):
        self.put("events", json.dumps(DONE[:1]))
        out = self.do("--text", "Sort it", code=1)
        self.assertIn("That didn't work", out)
        self.assertIn("I lost my hands", out)

    # ------------------------------------------------------ the other commands
    def test_check(self):
        self.put("miracle-agent/thinks.json", "good")
        out = self.do("check")
        self.assertEqual(out.count("  yes  "), 6, out)
        self.assertIn("  yes  Claude answers after 0.8 seconds", out)
        self.put("miracle-agent/thinks.json", "Claude didn't accept your key.")
        self.put("blind")
        out = self.do("check", code=1)
        self.assertEqual(out.count("  NO   "), 2, out)
        self.assertIn("  NO   Claude didn't accept your key.", out)

    def test_a_plan_that_is_used_up_is_no_fault(self):
        self.put("miracle-agent/thinks.json", "Your Claude plan is used up until 3:40 PM.")
        self.assertIn("  wait Your Claude plan is used up until 3:40 PM.", self.do("check"))

    def test_a_brain_that_falls_over_at_the_question(self):
        self.put("crash")
        self.assertIn("  NO   it fell over", self.do("check", code=1))

    def in_terminal(self, *command, typed):
        """What the person sees, with what they type at each question."""
        ours, theirs = pty.openpty()
        # In a terminal of its own, so that Control-C arrives as there.
        p = subprocess.Popen(["setsid", "--ctty", self.agent / "miracle", *command], env=self.env(),
                             stdin=theirs, stdout=theirs, stderr=theirs)
        self.started.append(p)
        os.close(theirs)
        seen, new = "", 0
        # It hangs up when it ends.
        with contextlib.suppress(OSError):
            while True:
                seen += os.read(ours, 4096).decode()
                if typed and typed[0][0] in seen[new:]:
                    new = len(seen)
                    os.write(ours, typed.pop(0)[1].encode() + b"\n")
        os.close(ours)
        self.assertEqual(typed, [], seen)
        return p.wait(timeout=20), seen

    def test_somebody_else_does_the_thinking(self):
        for command in ("brain", "key"):  # the second one is how it was called at first
            (self.here / "calls").unlink(missing_ok=True)
            code, seen = self.in_terminal(command, typed=[("Number: ", command)])
            self.assertEqual(code, 0, seen)
            self.assertEqual(self.get("miracle-agent/thinks.json"), command)
            self.assertEqual(self.get("calls").splitlines(), [
                f"brain --choose {self.agent} {self.run}", "systemctl --user stop miracle-agent-brain.service"])

    def test_control_c_at_the_questions(self):
        code, seen = self.in_terminal("brain", typed=[("Number: ", "\x03")])
        self.assertEqual((code, seen.count("Stopped"), seen.count("Traceback")), (130, 1, 0), seen)
        self.assertNotIn("systemctl", self.get("calls"))

    def test_setup_only_where_it_can_work(self):
        self.assertIn("another version" if os.getuid() else "Without sudo", self.do("setup", code=1))
        self.assertIsNone(self.get("calls"))

    def test_report(self):
        self.do("--text", "Sort it by date")
        out = self.do("report")
        self.assertIn("“Sort it by date”", out)
        self.assertIn("done: It is sorted by date.", out)
        self.assertIn("turn 1: looked 0.1 s", out)
        self.assertIn("“Sort it by date”", self.get("clipboard"))
        self.assertEqual(stat.S_IMODE((self.agent / "diary.jsonl").stat().st_mode), 0o600)

    def test_remove_takes_everything_of_ours(self):
        self.put("miracle-agent/thinks.json", "good")
        self.do("--text", "Sort it")
        self.assertEqual(self.do("remove", "--yes").splitlines(), [
            "The shortcut is gone.", "Your key for Claude is gone from your keyring.", f"The folder {self.agent} is gone."])
        self.assertFalse(self.agent.exists())
        self.assertFalse(self.run.exists())
        self.assertIn("systemctl --user stop miracle-agent-brain.service", self.get("calls"))

    def test_remove_stops_when_the_keys_stay(self):
        self.put("locked")
        self.assertIn("the keyring is locked", self.do("remove", "--yes", code=1))
        self.assertTrue((self.agent / "miracle").exists())

    def test_remove_leaves_what_is_yours(self):
        (self.agent / "shot list.txt").write_text("wide, close")
        self.assertIn("something of yours", self.do("remove", "--yes"))
        self.assertEqual([one.name for one in self.agent.iterdir()], ["shot list.txt"])

    def test_remove_asks_first(self):
        code, seen = self.in_terminal("remove", typed=[("Type yes: ", "")])
        self.assertEqual(code, 0, seen)
        self.assertIn("Nothing changed.", seen)
        self.assertTrue((self.agent / "parts/hands").exists())

    def test_remove_stops_when_the_settings_stay(self):
        self.put("stubborn")
        self.assertIn("no settings here", self.do("remove", "--yes", code=1))
        self.assertTrue((self.agent / "parts/hands").exists())

    def test_remove_ends_what_is_going_on(self):
        self.put("events", json.dumps([*DONE[:1], 30]))
        first = self.start("--text", "Sort it")
        self.until(lambda: "Working in Files" in (self.get("notes") or ""))
        time.sleep(0.8)
        self.do("remove", "--yes")
        self.ends(first)
        self.assertFalse(self.agent.exists())

    def test_a_word_it_does_not_know(self):
        self.assertIn("miracle report", self.do("dance", code=2))
        self.assertIn("miracle report", self.do("--help"))


if __name__ == "__main__":
    # In the background of a script Control-C means nothing, also to whoever is started there.
    signal.signal(signal.SIGINT, signal.default_int_handler)
    unittest.main()
