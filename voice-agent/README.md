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
3. **Brain.** `brain/miracle/` asks a small, quick model what to do next and gets
   lines like `open "Files"` or `press #12`. It sends the words, the picture, the
   list of buttons and the names of the apps. Nothing is sent before the key.
4. **Hands.** The same client presses and types, through the door of the engine
   that GNOME's own remote login uses. Then it looks again, up to 12 turns or two
   minutes.

## What keeps it harmless

- It asks with GNOME's own system question before it sends, deletes, pays,
  installs, overwrites or logs out (`brain/miracle/rules.py`). No app can answer
  that question, and the default is no.
- Password fields are refused, and black in the picture. Password managers,
  terminals and the private windows of a browser are left out: no picture, no
  list, no key (`PRIVATE` in `client/miracle/world.rs`, `UNTOLD` in `desk.rs`).
- It stops when the key is pressed, when you go to another app, and when anything
  about the window is not as expected.
- It can open only what is on the list that `agent/apps.py` makes.
- The brain listens on this computer only and wants a secret word, which it gives
  to nobody but our own hands.
- Keys and sign-ins are in the keyring, in no file and on no command line. Claude
  Code keeps its own, and we never look at it.

## Who does the thinking

The person chooses at the setup, and later with `miracle brain`. A choice counts
once it has answered a question with a picture. It is kept in `thinks.json`
beside the test, without anything secret in it.

| Choice | How | File |
| --- | --- | --- |
| A Claude plan | Starts the person's own Claude Code, with `-p` and without tools | `claude_code.py` |
| A key for Claude | Anthropic's Messages API | `claude.py` |
| A ChatGPT plan | OpenAI's "Sign in with ChatGPT" for programs on one's own computer | `chatgpt.py` |
| A key for OpenAI | OpenAI's Responses API | `openai.py` |
| A key for Google, or any other address | Chat Completions, which OpenRouter, Ollama and LM Studio speak too | `chat.py` |

All of them are a `Thinker` (`asking.py`): one picture and one text go in, lines
come out, and every failure gets words that a person can do something with. For a
new one write such a class, and add it to `WAYS` and `thinkers()` in `choice.py`.
`choose.py` is the conversation in the Terminal.

Two rules that we keep. Claude's plans may be used by other programs only through
Claude Code as it is, with the person signed in there. So we start the real program
and never read, copy or keep its sign-in. And we never change over by ourselves
from a plan to something that costs money.

## What is in here

| Folder or file | What it is |
| --- | --- |
| `agent/` | The talk key, its setup and remover, the question, the list of apps |
| `brain/miracle/` | Our part of the brain: the loop, the words for the model, the rules, everybody who can do the thinking, `serve.py` that starts it |
| `client/miracle/` | Our part of the hands and eyes, in Rust |
| `patches/` | The few changes to Freefall's own files |
| `fetch.txt` | The one line for the Terminal that fetches the package and starts the setup. In the place of `COMMIT` comes a commit of the branch `voice-agent-package`. If the Mac can't look up GitHub's address, it asks Cloudflare or Google |
| `freefall.pin` | Which Freefall, down to the last byte |
| `build.sh` | Fetches Freefall, puts ours on top, builds the program |
| `package.sh`, `wheels.txt`, `licenses.py`, `pages.py` | Everything a Mac needs in one folder, with fixed checksums, all licenses, and a check that a Mac can load it |
| `rehearsal/` | The real image in a container, with a pretend voice and somebody who pretends to do the thinking |

## Trying a change

    voice-agent/build.sh /tmp/source
    cd /tmp/source && PYTHONPATH=src:tests python3 -m pytest tests/test_miracle_*.py
    cd /tmp/source/clients && cargo test -p freefall-linux --lib miracle
    python3 voice-agent/agent/test_agent.py

Then push it to a branch, and GitHub's ARM machine tries it in the real Mac
image. The results, with every picture, land on the branch `voice-agent-results`.
After a try that failed, `hands.sh` also keeps the whole screen (`NAME-screen.png`)
and which windows there were, the one in front first (`NAME-screen.txt`).

| Branch | What runs |
| --- | --- |
| `try/voice-agent-agent` | `agent.sh`: the whole test, from the command in the Terminal to the remover, with a key for Claude and with a Claude plan. When it passes, that package goes to `voice-agent-package` |
| `try/voice-agent-choices` | `choices.sh`: all other ways to get the thinking done, and changing over |
| `try/voice-agent-update` | `update.sh`: the new package over the last one that people have |
| `try/voice-agent-pages` | `pages.sh`: the kernel of the Mac image in a pretend computer, to see that Claude Code and our own programs get along with the memory of a Mac |
| `try/voice-agent-hands` | `hands.sh`: eyes and hands through written orders, in every app of the test |
| `try/voice-agent-probe` | `probe.sh`: how the image behaves around notes, shortcuts and the keyring |
| `try/voice-agent-look` | `look.sh`: what the image holds |

With `-2` at the end (`try/voice-agent-agent-2`) the same one runs beside the
first, and its results have a folder of their own. With `-next` at the end it runs
with the newest desktop of `feat/mac-miracle-look` in the place of the one in the
image: that is how to find out early what a new app of ours changes for the agent.
`try/voice-agent-agent-next` puts its package on `voice-agent-package` as well.

`thinkers.py` pretends to be everybody who can do the thinking, each in its own
language, and knows the ten sentences by heart. So a rehearsal proves that
everything around the model works. Whether the model makes good choices, only a
test with a real one can tell. Claude Code is the real program there, fetched from
Anthropic, and only the one it talks to is pretend.

## Good to know

- Up to `bd5e325` our desktop takes a note out of the bar after six seconds, even
  one marked as urgent. `Note.say` in `agent.py` works around that.
- A shortcut that is held down fires thirty times a second. `Key` in `agent.py`
  counts a press only after a pause.
- Mutter drops letters that no key of the layout has, so text goes in through the
  accessibility service where a field allows it.
- `MIRACLE_PRETEND=http://127.0.0.1:PORT` points the brain at `thinkers.py`, for all
  of them. Other addresses are ignored.
