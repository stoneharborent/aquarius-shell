#!/usr/bin/python3 -IS
"""The first and only program on the pretend Mac of pages.sh. There is no systemd
and no shell around it, only what the voice agent needs.

It starts every part of the agent that isn't a script, and says on the console
how that went. Then it switches the computer off.
"""

import contextlib
import ctypes
import fcntl
import json
import os
import pathlib
import socket
import struct
import subprocess
import time

PACKAGE = pathlib.Path("/miracle-agent")
PARTS = PACKAGE / "parts"
HOME = pathlib.Path("/run/home")
PORT = 8090
linux = ctypes.CDLL(None, use_errno=True)
wrong = 0


def say(text=""):
    print(text, flush=True)


def check(good, text):
    global wrong
    wrong += not good
    say(f"  {'OK  ' if good else 'FAIL'}  {text}")


def turn_on():
    """What systemd does otherwise: the kernel's own folders, and the way to oneself."""
    for kind, where in ("proc", "/proc"), ("sysfs", "/sys"), ("devtmpfs", "/dev"), ("tmpfs", "/run"), ("tmpfs", "/tmp"):
        os.makedirs(where, exist_ok=True)
        if linux.mount(kind.encode(), where.encode(), kind.encode(), 0, None):
            say(f"  ({where}: {os.strerror(ctypes.get_errno())})")
    os.makedirs("/dev/shm", exist_ok=True)
    linux.mount(b"tmpfs", b"/dev/shm", b"tmpfs", 0, None)
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as any_socket:
        # SIOCGIFFLAGS, SIOCSIFFLAGS and IFF_UP
        flags, = struct.unpack("16xH14x", fcntl.ioctl(any_socket, 0x8913, struct.pack("16s16x", b"lo")))
        fcntl.ioctl(any_socket, 0x8914, struct.pack("16sH14x", b"lo", flags | 1))


def turn_off():
    os.sync()
    linux.reboot(0x4321FEDC)  # RB_POWER_OFF


def run(*command, seconds=240, **more):
    """How it ended, what it said, and after how long."""
    begun = time.monotonic()
    try:
        done = subprocess.run(command, capture_output=True, text=True, timeout=seconds, check=False, **more)
        how, said = done.returncode, (done.stdout + done.stderr).strip()
    except subprocess.TimeoutExpired as late:
        how, said = "no end", b"".join(filter(None, (late.stdout, late.stderr))).decode(errors="replace")
    except OSError as error:
        how, said = "no start", str(error)
    return how, said, time.monotonic() - begun


def ended(how):
    if isinstance(how, int) and how < 0:
        return f"it was stopped by signal {-how}"
    return f"it ended with {how}"


def chip():
    """What the kernel says that the chip can do, as every program is told at its start."""
    with open("/proc/cpuinfo") as file:
        features = next((line.split(":")[1].split() for line in file if line.startswith("Features")), [])
    return ", ".join(sorted(f for f in features if f.startswith(("sve", "sme")))) or "neither SVE nor SME"


def claude_code(claude):
    how, said, took = run(claude, "--version", env={"HOME": str(HOME), "PATH": "/usr/bin"})
    check(how == 0 and "Claude Code" in said, f"Claude Code starts: {said[-300:]} ({took:.1f} seconds, {ended(how)})")

    # And now with a question: the agent starts it, it asks, and an answer comes back.
    test, runs = HOME / "miracle-agent", pathlib.Path("/run/agent")
    test.mkdir()
    runs.mkdir(mode=0o700)
    sees = {"HOME": str(HOME), "PATH": f"{pathlib.Path(claude).parent}:/usr/bin", "MIRACLE_PRETEND": f"http://127.0.0.1:{PORT}"}
    brain = "/usr/bin/python3", "-IS", str(PARTS / "brain.py")
    how, said, took = run(*brain, "--choose", str(test), str(runs), input="1\n", env=sees)
    say("\n".join("        " + line for line in said.splitlines()[-4:]))
    check(how == 0 and "It works: Claude answered" in said, f"and it asks for the agent ({took:.1f} seconds, {ended(how)})")
    with contextlib.suppress(OSError):
        check(json.loads((test / "thinks.json").read_text())["who"] == "claude-plan", "the choice is kept")


def libraries():
    """Every library of the brain, by loading it."""
    found = sorted(PARTS.joinpath("brain").rglob("*.so*"))
    for file in found:
        how, said, _ = run("/usr/bin/python3", "-IS", "-c", "import ctypes, sys; ctypes.CDLL(sys.argv[1])", str(file))
        if how != 0:
            check(False, f"{file.relative_to(PARTS)}: {said[-200:]} ({ended(how)})")
    check(bool(found), f"{len(found)} libraries of the brain")


def main():
    say()
    say("== a computer with the memory of a Mac")
    size = os.sysconf("SC_PAGE_SIZE")
    check(size == 16384, f"pages of {size} bytes, Linux {os.uname().release}")
    say(f"        its chip has {chip()}")
    say("== the agent on it")
    HOME.mkdir()
    libraries()
    how, said, took = run(str(PARTS / "hands"), "--help")
    check(how == 0 and "usage" in said, f"the hands start ({took:.1f} seconds, {ended(how)})")
    pretend = subprocess.Popen(["/usr/bin/python3", "-I", "/tools/thinkers.py", str(PORT), "--first", "0.1"])
    for _ in range(300):
        with contextlib.suppress(OSError), socket.create_connection(("127.0.0.1", PORT), 1):
            break
        time.sleep(0.2)
    claude_code("/usr/local/bin/claude")
    pretend.terminate()


if __name__ == "__main__":
    turn_on()
    try:
        main()
    except Exception as error:  # nobody else is there who could tell
        check(False, f"{type(error).__name__}: {error}")
    say(f"== the pretend Mac is done, {wrong} problem(s)")
    turn_off()
