# Miracle's voice agent

Press Control-Command-M, say what you want, press the same keys again. Miracle
looks at the window in front, thinks, and presses the buttons for you. The same
keys once more stop it.

**This is a first test, not a part of the system.** It lives in one folder in
somebody's home folder (`~/miracle-agent`), changes two settings, and
`miracle remove` takes all of it off again. The brain and the base of the hands
come from [Freefall](https://github.com/walidboulanouar/freefall) (MIT, see
`LICENSE.freefall`). Freefall's name and logo stay theirs: ours has none yet.

## What happens with one request

1. **Ears.** `agent/agent.py` starts our dictation (`vane-dictate`) and takes the
   words at the second press. The voice never leaves the Mac.
2. **Eyes.** `client/miracle/` finds out what is in front: the window's picture
   from our engine extension (`Pictures`), its buttons and fields from the
   accessibility service. Only that one window, never the whole screen.
3. **Brain.** `brain/miracle/` asks Claude Haiku 5.5 what to do next and gets
   lines like `open "Files"` or `press #12`. It sends the words, the picture, the
   list of buttons and the names of the apps. Nothing is sent before the key.
4. **Hands.** The same client presses and types, through the door of the engine
   that GNOME's own remote login uses. Then it looks again, up to 12 turns or two
   minutes.

## What keeps it harmless

- It asks with GNOME's own system question before it sends, deletes, pays,
  installs, overwrites or logs out (`brain/miracle/rules.py`). No app can answer
  that question, and the default is no.
- Password fields are refused. Password managers and terminals are left out: no
  picture, no list, no key (`PRIVATE` in `client/miracle/world.rs`).
- It stops when the key is pressed, when you go to another app, and when anything
  about the window is not as expected.
- It can open only what is on the list that `agent/apps.py` makes.
- The brain listens on this computer only and wants a secret word, which it gives
  to nobody but our own hands.
- The key for Claude is in the keyring, in no file and on no command line.

## What is in here

| Folder or file | What it is |
| --- | --- |
| `agent/` | The talk key, its setup and remover, the question, the list of apps |
| `brain/miracle/` | Our part of the brain: the loop, the words for Claude, the rules, `serve.py` that starts it |
| `client/miracle/` | Our part of the hands and eyes, in Rust |
| `patches/` | The few changes to Freefall's own files |
| `freefall.pin` | Which Freefall, down to the last byte |
| `build.sh` | Fetches Freefall, puts ours on top, builds the program |
| `package.sh`, `wheels.txt`, `licenses.py`, `pages.py` | Everything a Mac needs in one folder, with fixed checksums, all licenses, and a check that a Mac can load it |
| `rehearsal/` | The real image in a container, with a pretend voice and a pretend Claude |

## Trying a change

    voice-agent/build.sh /tmp/source
    cd /tmp/source && PYTHONPATH=src:tests python3 -m pytest tests/test_miracle_*.py
    cd /tmp/source/clients && cargo test -p freefall-linux --lib miracle
    python3 voice-agent/agent/test_agent.py

Then push it to a branch, and GitHub's ARM machine tries it in the real Mac
image. The results, with every picture, land on the branch `voice-agent-results`.

| Branch | What runs |
| --- | --- |
| `try/voice-agent-agent` | `agent.sh`: the whole test, from the command in the Terminal to the remover. When it passes, that package goes to `voice-agent-package` |
| `try/voice-agent-hands` | `hands.sh`: eyes and hands through written orders, in every app of the test |
| `try/voice-agent-probe` | `probe.sh`: how the image behaves around notes, shortcuts and the keyring |
| `try/voice-agent-look` | `look.sh`: what the image holds |

With `-2` at the end (`try/voice-agent-agent-2`) the same one runs beside the
first, and its results have a folder of their own. With `-next` at the end it runs
with the newest desktop of `feat/mac-miracle-look` in the place of the one in the
image: that is how to find out early what a new app of ours changes for the agent.

The pretend Claude knows the ten sentences by heart. So a rehearsal proves that
everything around Claude works. Whether Claude makes good choices, only a test
with a real key can tell.

## Good to know

- Up to `bd5e325` our desktop takes a note out of the bar after six seconds, even
  one marked as urgent. `Note.say` in `agent.py` works around that.
- A shortcut that is held down fires thirty times a second. `Key` in `agent.py`
  counts a press only after a pause.
- Mutter drops letters that no key of the layout has, so text goes in through the
  accessibility service where a field allows it.
- `MIRACLE_CLAUDE=http://127.0.0.1:PORT/v1` points the brain at a pretend Claude.
  Other addresses are ignored.
