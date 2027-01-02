"""Starts the brain with what lies in the folder beside this file, and with
nothing else that is installed for Python on this computer.

    python3 -IS brain.py [--try | --choose | --forget] HOME RUN
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent / "brain"))

from freefall.miracle.serve import main

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
