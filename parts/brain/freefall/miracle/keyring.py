"""The person's keyring: the only place for keys and sign-ins. They are in no
file, on no command line and in no log.
"""

from __future__ import annotations

import subprocess

OURS = ("service", "miracle-agent", "account")


class Locked(Exception):
    """It took nothing. The words say why."""


def get(account: str) -> str:
    """Empty when there is nothing. A locked keyring asks for its password first."""
    try:
        found = subprocess.run(["secret-tool", "lookup", *OURS, account], capture_output=True, text=True, timeout=90)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return found.stdout.strip()


def put(account: str, secret: str, about: str) -> None:
    """`about` is what the person reads in an app that shows the keyring."""
    try:
        done = subprocess.run(
            ["secret-tool", "store", f"--label=Miracle: {about}", *OURS, account],
            input=secret, capture_output=True, text=True, timeout=120,
        )  # fmt: skip
    except (OSError, subprocess.TimeoutExpired) as error:
        raise Locked(f"The keyring didn't take it: {error}") from None
    if done.returncode:
        raise Locked(f"The keyring didn't take it: {done.stderr.strip()[-200:]}")


def drop(account: str) -> None:
    subprocess.run(["secret-tool", "clear", *OURS, account], capture_output=True, timeout=90)
