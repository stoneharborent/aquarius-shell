# Notes, our own app for thoughts

*The third app that belongs to MiracleOS itself, after Files and the browser.*

**There is no window yet.** How Notes looks is Royce's choice, from three drawings. What is here
so far is the part nobody sees: where notes are kept, that none of them ever gets lost, and what the
keys do in one. It is the same for all three drawings.

---

## Where a note is

A note is a plain text file, with the ending `.md`. You can open it in Writer, in Obsidian or in
any other text editor, on any computer. Nothing about it is secret, and nothing has to be exported.

| Which note | Where it is |
|---|---|
| One in a project | In the project's own folder, in `Notes` |
| One in a project that has no folder yet | In `Documents/Notes`, in a folder with the project's name. Once the project gets a folder, its notes move there. |
| A loose idea that belongs to no project | In `Documents/Notes` |

- **The file is called like the first words** of the note. Change them, and the file gets the new
  name once you go to another note. A name that you gave to it yourself stays.
- **Pictures, clips and sounds** that you add stay where they are if they are in the project's
  folder already. Everything else is copied to `Notes/Media`. Only a clip of more than 200 MB from
  somewhere else isn't copied. The note then just knows where it is.

## What it promises about your words

- **You never have to save.** What you type goes into the note as soon as you rest for a moment, and
  at the latest after three seconds. If the computer goes off, at most the last six seconds are gone.
- **You can write on the couch.** If the project is on a drive, this computer keeps a copy of its
  notes. Without the drive you can read, change, add and throw away. As soon as you plug it in,
  both sides are the same again.
- **Two people, or two computers, can write in the same note.** If they changed different lines, both
  changes are in it. If they changed the same line, you keep yours, and the other one is beside it
  as a second note that ends with `.conflict`. That also holds while you type, and even if both
  write in the same moment.
- **Changed here and thrown away there:** it stays.
- **It leaves everything alone that it doesn't know.** What other apps write at the top of a note,
  and signs that we have never heard of, stay as they were, letter for letter. That also holds for
  the paragraph you are typing in. A note that you only read isn't written at all.
- **If the computer or the program stops in the middle of it,** you have the old note or the new
  one, never half of one.
- **A full drive** doesn't cost you the note that is on it. The new words wait on this computer
  until there is room.
- **A drive that hangs** doesn't hold you up. If it says nothing for three seconds, it counts as not
  plugged in, until it does. Your words wait on this computer.
- **What you throw away goes to the Trash.**

## What the keys do

As in the Notes of a Mac. A row is a to-do beside its circle, a title, a picture, or some words.

| Key | What happens |
|---|---|
| Return in a to-do or a list | The next one begins. In an empty one the list ends. |
| Shift Return | A line of plain words below it |
| Tab and Shift Tab in a list | One step deeper, and back |
| Backspace in front of the first word | A to-do or a title becomes plain words. Once more, and they go to the end of the line above. |
| Backspace below a picture | The picture is only selected. It goes the second time. The same with a sound, a clip or a page. |
| `[]` and a space at the beginning of a line | A to-do |
| The arrow keys, also with Shift | From one row into the next |
| Pasting several lines into a list | Each line is one more of it |
| Cmd Z, and Shift Cmd Z | What you did is taken back, and comes again. Words that somebody else wrote in the meantime stay. |

## Voice notes

You can also say it instead of typing it. The sound is a file of its own in `Notes/Media`, called
like the moment when you began, for example `Voice 2026-12-28 18.31.m4a`. Every phone and every
computer can play it. An hour takes about 60 MB. The note has a row that shows it.

- **If the headset is pulled out,** what you said until then is saved. If you plug one in, the
  recording goes on with that.
- **If you close the window in the middle of it,** the recording ends, and it is in your note.
- **If the computer goes off,** all but the last few seconds is still there. Notes puts it into the
  note where you began it, the next time you open it.
- **Is the drive full, or not plugged in?** Then the recording waits on this computer, like a note.
- **The computer doesn't fall asleep** while you talk.

---

## How it is made

| File | What is in it |
|---|---|
| `apps/notes/note.js` | What a note is: its pieces, links, to-dos, its name, and finding words in it. Plain rules, the window will use them too. |
| `apps/notes/both.js` | One note in two places: which one goes where, and how two versions become one. The window will use it, too, for the field that you type in. |
| `apps/notes/pen.js` | What somebody is typing, until it is in its note. The window will use this, whatever it looks like. |
| `apps/notes/keys.js` | What the keys do in a note, and what Cmd Z brings back. The window will use this, too. |
| `apps/notes/worker.js` | The helper, a small program of its own that does everything with files. At its top is a list of all it understands and says. |
| `apps/notes/shelf.js` | The notes of one project, and what somebody does with them. |
| `apps/notes/couch.js` | A project on a drive: the copy on this computer, and bringing both sides together. |
| `apps/notes/disk.js` | Reading and writing, so that a file is always whole. |
| `apps/notes/ear.js` | The recorder, a program of its own. A microphone that hangs can't take the notes with it. |
| `apps/notes/voice.js` | Looks after a recording, from the first word until it is in its note. |
| `apps/notes/sound.js` | How long a sound is, and its wave. |

The copies are in `~/.local/state/miracleos/notes`. Nobody has to look there. If a project is
removed, its copy stays for a month, and what still waits for the drive goes to it before that.

### How it decides

For every note the computer remembers how it was when both sides were the same, as a number that
is made from its words. So it knows which side has changed since then. It never looks at the time
of a file, because some programs that carry files around change that.

### From the keys to the file

The window can't write files itself, it asks the helper. That usually takes some thousandths of a
second, but nobody can count on it, so `pen.js` keeps every word until the helper has said that it is
in the note.

- **No answer for two seconds:** then the words also go into a file of their own, in `.unsaved` beside
  the copies. The next time Notes starts, they go from there to their note, also if somebody has
  changed it since.
- **The helper falls over:** the window starts a new one and tells it again what the old one didn't
  answer. Some of that may have been done. The new one notices, so nothing is there twice.
- **You move a note or throw it away** while you are still typing in it: the last words go first.

### What a text field can't show

Qt's text fields don't hold every sign. A space that doesn't break ("Tower Bridge" stays on one line
with it) becomes an ordinary one, and so do the ends of lines that Windows writes. If the window just
took what the field says, opening a note and typing one letter would change all of them. So only what
is different in the field is changed in the note, line by line. If you tick three to-dos at once, what is
between them stays as it was.

It works the other way round as well. If somebody else's words arrive while you are typing, only those
lines are put into the field, and your cursor stays where it is.

### From one row to the next

A field only knows its own words, so `keys.js` decides everything that has to do with more than one row.
It gets the whole note with the place of the cursor, and gives back the next one. The window shows that.
This was tried with Qt's real fields and 54,000 real key presses, in a bare window without any look.
Whoever builds the real one has to know:

- **When the cursor moves, `field.text` can still say the old words.** `field.getText(0, field.length)`
  says the new ones.
- **A field that has just lost the keys still tells about its cursor.** Only listen to the one with
  `activeFocus`, and to none while the rows are being changed.
- **Never bind the words of a field.** A space in front of the first word of a to-do belongs to its sign, so
  the row's words stay as they were, and a binding doesn't notice that the field says more. Compare both
  after each key and set `text` if they differ.
- **What is selected can begin in another row.** So remember where, don't ask the field for it.
- **Only change the rows that are different,** and leave those above and below alone. A new row can
  take over the keys within the same key press.
- **Cmd Z has to be caught before the field gets it,** or it takes back something of its own.
- **Don't call the file `Keys` when you import it.** Qt has something with that name.

### Trying it without a window

The helper listens to lines, and answers in lines. This shows all loose ideas and makes a new one:

```
gjs -m apps/notes/worker.js
{"look": [""]}
{"make": "", "text": "Start with the sound of the radio", "tag": 1}
```

This records something, and saves it:

```
{"record": "", "tag": 2}
{"stop": true}
```

Press Ctrl+D to end it. The new note is in `Documents/Notes`. So is the recording, in a note of its
own, because no window has put it into another one.

### The checks

| Check | What it tries | Where it runs |
|---|---|---|
| `node tests/notes-tests.mjs` | The rules in `note.js`, also with 3,000 notes made of odd signs that have to stay as they are | anywhere with Node |
| `node tests/notes-both-tests.mjs` | The rules in `both.js`: 600 stories in which two sides change, throw away and rename notes. No word may be lost. And 3,000 times somebody types in a field that can't show all of the note. | anywhere with Node |
| `node tests/notes-pen-tests.mjs` | The rules in `pen.js`: 2,400 stories in which somebody types, goes from note to note, moves them and throws them away. The helper, a pretended one, is slow or falls over, the computer goes off, and somebody else writes in the same notes. Every word has to be there in the end, and only once. | anywhere with Node |
| `node tests/notes-keys-tests.mjs` | The rules in `keys.js`: each key in each kind of row. And 1,500 stories in which somebody presses any key at any time, while somebody else writes in the same note. No word may vanish, and Cmd Z has to find all the way back. | anywhere with Node |
| `node tests/notes-worker-tests.mjs` | The helper with real files. A drive goes and comes back, somebody else writes on it, the helper is ended in the middle of its work, and one drive is full, can only be read, or is taken out. And words that came too late have to be in their notes. | Linux with `gjs` |
| `node tests/notes-typing-tests.mjs` | Both together, from the keys to the real file: the same stories, and a drive that comes and goes as well. Here everything takes its real time, so it is only a few stories, eight seconds each. | Linux with `gjs` |
| `node tests/notes-voice-tests.mjs` | Recording for real, with a pretend microphone that hums. The window closes in the middle of it, the program dies, the drive is away or full, and the microphone is pulled out. Every sound has to be in a note after that. | Linux with `gjs`, GStreamer and `ffmpeg` |

A number behind one that tells stories makes others: `node tests/notes-worker-tests.mjs 7`. Behind the
ones about typing and about the keys a second number says how many stories, or how many seconds each takes.

Drives of a Mac, and most memory cards, take "Tower.md" and "tower.md" for the same name. With the
small program `ciopfs` the drives in the test do that, too, and one of them hangs for some seconds:

```
MIRACLE_DRIVES="ciopfs -o use_ino" node tests/notes-worker-tests.mjs
```

---

## What isn't done yet

- The window.
- **A real microphone.** So far only a pretend one was recorded, and with it everything that a
  headset can do: be pulled out, be plugged in, and not be there at all.
- **A real drive on a real Mac.** So far the drives were only pretended, or were files with a real
  file system in them (Linux's own, and the one of Windows).
- A picture stays in `Notes/Media` when the last note that shows it is thrown away.
