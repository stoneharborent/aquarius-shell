"""Who answers the talk key.

The first press starts a request and stays with it until it is over. Every later
one only tells it, and ends. This part is small on purpose: a key that is held
down starts it thirty times a second.
"""
import fcntl
import os
import signal

RUN = os.path.join(os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}", "miracle-agent")
# Open as long as this program runs: that is what holds the lock.
lock = None


def first():
    """True when nobody is at work, and from then on it is us. Otherwise whoever
    is at work hears about the press."""
    global lock
    os.makedirs(RUN, mode=0o700, exist_ok=True)
    file = os.open(os.path.join(RUN, "lock"), os.O_RDWR | os.O_CREAT, 0o600)
    try:
        fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        try:
            os.kill(int(os.read(file, 20)), signal.SIGUSR1)
        except (ValueError, ProcessLookupError):
            pass  # it has only just come, or is just leaving
        os.close(file)
        return False
    os.ftruncate(file, 0)
    # A press before we listen for it means nothing.
    signal.signal(signal.SIGUSR1, signal.SIG_IGN)
    os.write(file, str(os.getpid()).encode())
    lock = file
    return True
