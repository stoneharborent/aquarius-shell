# Files, our own file manager

*The first app that belongs to MiracleOS itself. Royce asked for our own apps on
December 27, 2026 and picked the drawing: places on the left, the project first.*

On MiracleOS, the Files icon on the bar opens this app. So does "Show in folder" in
other apps, and so does any app that wants to show a folder. GNOME keeps its own file
manager, and nothing about it changes.

---

## What it does

**On the left are the places.** First comes the project you are working in, with the
folders inside it and how many files are in each. Then this computer: Home, Documents,
Downloads, what you pinned there, and the Trash. Then what is plugged in: drives and
camera cards, with how much room is left. Hover over one and click the eject sign before
you pull it out.

**In the middle is the folder.** Clips show a picture and how long they are. At the top
you choose between the grid, the list and the columns. When something new has arrived in
the folder, it is chosen and in view, so you see right away where it went.

**On the right is the clip you chose:** its picture, how long it is, its size in pixels,
the frame rate, the camera, and which of your edits use it. Ctrl+I hides that part and
brings it back. (On a Mac keyboard, Cmd does what Ctrl does here.)

| You want to | Do this |
|---|---|
| Open something | Double click it, or press Return |
| Look at it quickly | Press Space. The arrow keys go to the next clip, Space closes it again. F2 and Delete work there too. |
| Find something in this folder | Ctrl+F, and type. After Return the arrow keys go through what was found, and Escape ends it. |
| Choose several | Drag a frame around them, or hold Ctrl or Shift and click |
| Copy, cut, paste | Ctrl+C, Ctrl+X, Ctrl+V |
| Move something | Drag it there. Hold it over a folder for a moment and the folder opens, so you can go deeper. On another drive it is always a copy. |
| Copy it with the mouse | Hold Ctrl while you drag. You can also press it on the way. |
| Put a copy beside it | Ctrl+D |
| Give it another name | F2 |
| Throw it away | Delete. It goes to the Trash. |
| Take back what you just did | Ctrl+Z, and Ctrl+Shift+Z to do it again after all |
| Make a new folder | Ctrl+Shift+N |
| Open another window | Ctrl+N |
| Change to the grid, the list or the columns | Ctrl+1, Ctrl+2, Ctrl+3 |
| See hidden files | Ctrl+H. On a Mac keyboard it is Shift Cmd . as in the Finder, because Cmd H puts the window away. |
| Read the folder again | Ctrl+R. Only a drive on the network needs that. |

Everything else is in the menu: click the name of the folder at the top of the window, or
click a file with the right button.

### Columns, like on a Mac

Click "Columns" at the top, or press Ctrl+3. Now the folders stand beside each other.

- **Click a folder,** and what is in it opens in the next column. Nothing closes, so you
  always see the way you came. When there are more columns than fit, the first ones slide out
  on the left. Two fingers on the touchpad bring them back.
- **Click a clip,** and at the end you see it large, with everything about it and the
  buttons to open, play and share it.
- **With the keys:** up and down go through a column, right goes into the folder, left goes
  back. Type the beginning of a name to jump to it.
- **Drag a file** from one column to another to move it. Hold it over a folder, and the folder
  opens. Hold it at the edge, and the columns or a long folder move on.
- **Pull the line between two columns** to make one wider. Hold Alt, and all of them get as
  wide. Double click the line, and the column gets as wide as its longest name. Files
  remembers it.
- **A name that is too long** has "..." in the middle. Rest the mouse on it for a moment, and
  you can read all of it.

The grid and the list belong to a folder: Files remembers for each one how you like to see
it. The columns belong to the window, because they show several folders at once. A new window
begins the way the last one was.

### A project gets a folder

A project knows its own folder. If it doesn't have one yet, the left side says "Give it a
folder". Files then makes a new one with Footage, Sound, Scripts and Exports in it, or uses
the folder you are looking at.

If that folder is on a drive that isn't plugged in, the left side says which drive to plug
in, and everything comes back by itself when you do.

### Miracle Drive

It has a part of its own on the left, with the folders in it. They are the same on all of your
devices, and what you do in them happens on all of them. Nothing else changes: it is a folder on
your computer, and every app can use it.

**Signing in.** As long as nobody is signed in, that part says "Sign in". Click it, and there are
two ways:

- Type the email and the password of your Drive.
- Or point the camera of your phone at the code, tap what it shows, and say yes there. Then
  nothing has to be typed on this computer.

It finds your Drive at home by itself. If there are two, or if yours is somewhere else, click
"Change" and pick it, or type its address.

**You have no account yet?** Click "Create an account". You get a place of your own on that Drive,
and nobody sees the other's files. The owner of the Drive says yes to it first, on a phone or a
computer. You don't have to wait for that: your Drive comes by itself after the yes, even if you
restart the computer in between.

Right after signing in you choose what stays on this computer. You can leave that page and choose
later: "What stays here" is on the left until you have. If you don't want a Miracle Drive at all,
click "Sign in" with the right button and choose "Don't show this here". The same page is in
Settings, and on a new computer the first start asks for it too.

Not everything in it has to lie on this computer. What is only in your Drive looks a little
fainter and has a small arrow down. A ring shows how far something on its way has come, and
an arrow up says that it isn't in your Drive yet.

| You want to | Do this |
|---|---|
| Play a clip that isn't here | Press Space, or double click it. It plays from your Drive and isn't kept here. |
| Have it here, also without the internet | "Bring it here", on the right or in the menu |
| Make room on this computer | "Only in your Drive" in the menu. It leaves this computer, but no other one. |
| Stop what is coming | Click the × on the card below. What has come already stays. |
| Copy something out of your Drive | Drag it to another place. It is a copy, and the first one stays in your Drive. To really take it out, use Ctrl+X and Ctrl+V. |

**What stays on this computer** you choose in Settings, on the page "Miracle Drive". The bar at
the top is your disk. Switch a folder on, and you see at once how much of the disk it takes.
What doesn't fit can't be switched on, and a part of the disk always stays free. Nothing
happens until you leave the switches alone for a moment, so you can try things out. Further
down you can sign out, or move your whole Drive to another disk.

What it promises:

- **Nothing leaves your Drive before all of it has arrived** in the other place. If something in
  it isn't on this computer, it is fetched first.
- **It never leaves out something silently.** If your Drive can't be reached, the copy says so.
- **Throwing something away throws it away on all of your devices.** Here it lies in the Trash, and
  Undo brings it back on all of them. What was only in your Drive has no Trash, so Files asks first.
- **It asks before a whole folder of the left side goes,** because that takes everything in it from
  all of your devices. Moved to another place, such a folder is only copied, and stays in your Drive.
- **"Only in your Drive" waits** until your Drive has every byte. If a file was changed here and
  hasn't been sent yet, it stays.
- **The folder of Miracle Drive itself can't be renamed, moved or thrown away.** Otherwise it
  wouldn't be found any more.

### What it promises about your files

- **It asks before it copies, not halfway.** If a file with the same name is there already,
  you decide first: skip it, replace it, or keep both.
- **You can copy the same card twice.** If a clip has the same name, size and time as the
  one that is there, Files suggests to skip it, and all others like it. So only what is
  new on the card arrives. A new clip with an old name is still asked about.
- **A copy only gets its real name when it is complete.** Until then it has a name that
  shows it isn't done. If the card is pulled out halfway, no half clip looks like a whole
  one.
- **"Replace" keeps the old one until the new one is there.** Stop it in the middle, and
  nothing has changed. After that the old one is in the Trash.
- **Moving to another drive deletes the first one last,** after the copy is there and has
  the right size. If you save a script again while the rest of its folder is still on the
  way, the newer one stays where it is, and Files tells you.
- **"You can unplug it now" means it.** Files only says so when everything is written. If a
  copy is still running, or another app still uses the card, it tells you that instead.
- **A card or a drive that is breaking** gives you everything that can still be read, and Files
  names what can't. On some cards, clips can even vanish from a folder without any app hearing
  of it. So after each copy, Files asks the system whether the drive had errors. If it had, Files
  says so and takes nothing off it, also when you wanted to move things.
- **A drive that was formatted on a Mac can only be read.** The system opens it that way,
  so you can copy from it, but nothing can be written on it. The right side says so when
  you click the drive. macOS itself, on the disk inside a Mac, isn't in the list at all.
- **The computer doesn't go to sleep** during a big copy, and you can close the window: the
  copying goes on, and a notification tells you when it's done.

---

## How it is made

There are two parts, and they talk to each other.

1. **The window** (`files.qml` and `apps/`) draws everything and listens to the mouse and
   the keys. It never touches a file itself.
2. **The helper** (`apps/files/worker.js`) does everything with files. It is a small
   program of its own that uses the same parts of the system as GNOME's file manager, so
   the Trash, drives, cameras and phones work the same way. The window writes one line to
   it for each thing it wants, and it answers in lines.

That is why the window never stands still while something big is copied.

**A drive that is asleep** needs up to ten seconds until it answers. Big ones stop turning when
nobody has used them for a while, and one on the network can take even longer. Only the folder on
that drive waits for it, and everything else goes on. Some parts of the system that the helper uses
would make all of it wait, for example the one that tells what changes in a folder. So the helper
knocks first (`knock()` in `folders.js`): it asks the drive for something small in a way that
nobody has to wait for, and does the rest once it has answered.

**A card with a bad spot** has three ways to lose something without a word, and all of them were
tried with a card that Linux pretends to have:

1. What can't be asked about, GNOME's part for files (GLib) simply leaves out of the list. That can
   be a whole folder with clips. So the helper reads the names a second time, and asks about each
   one that is missing by itself (`everything()` in `folders.js`).
2. On a card in the older format (FAT), Linux jumps over a part of a folder that can't be read. Of
   300 clips, 16 weren't there any more, and `ls`, `cp` and `rsync` all said that everything was
   fine. No app can see that. But the system writes down every error of a drive (`journalctl -k`), so
   the helper looks there after each copy (`doubt()` in `jobs.js`). Only an account that may change
   the system can read those notes. For anybody else, Files can't know.
3. When a folder like that is moved, it looks empty in the end, and deleting it would delete the clips
   that nobody saw. So nothing is taken off a drive that had errors.

| File | What is in it |
|---|---|
| `files.qml` | Where the app starts, and its windows. Must be in the top folder, because Quickshell only finds files below the one it starts with. |
| `apps/AppWindow.qml`, `AppFrame.qml`, `AppMenu.qml`, … | What every app of ours will need: the window, the title bar with the tools in it, the menus. The next apps start from these. |
| `apps/files/FilesView.qml` | What one window shows and can do, with all menus and keys. |
| `apps/files/Places.qml` | The left side. |
| `apps/files/Tiles.qml`, `Lines.qml` | The grid and the list. |
| `apps/files/Columns.qml` | The columns beside each other. `FileColumn.qml` is one of them, and `ColumnRow.qml` one row in it. |
| `apps/files/Listing.qml` | What is in one folder, and what changes there. Every column has one. |
| `apps/files/Details.qml` | The right side, and the end of the columns. |
| `apps/files/Load.qml` | What hangs from the mouse while you drag, and where it would go. `Landing.qml` marks one such place. |
| `apps/files/plan.js` | The rules without a picture: order, names, sizes, what fits where. |
| `apps/files/worker.js` | The helper. Beside it: `jobs.js` copies and moves, `folders.js` reads folders and drives, `about.js` finds out what a clip says about itself (its small picture comes from `apps/pictures.js`), `edits.js` and `edits.py` look for the edits that use it. |
| `apps/files/cloud.js`, `keep.js` | The helper's part for Miracle Drive. A service of its own (`aquarius-sync`) carries the files to and fro, and `apps/cloud.js` is how a helper asks it. `cloud.js` finds out what is only in your Drive and how far things are, and `keep.js` brings files here or lets them go. In the code it is called "cloud", because a drive is something you plug in. |
| `apps/files/CloudSign.qml` | The small sign at the end of a row: an arrow, or the ring. |
| `miracle/SetDrive.qml`, `DriveRoom.qml` | The page "Miracle Drive" in Settings, and the bar and the switches on it. `Drive.qml` starts its helper, `drive.js`, and `drive-plan.js` works out what fits. |
| `miracle/DriveDoor.qml` | Where somebody signs in. Its helper is `drive-door.js`, and `door-plan.js` has its rules without a picture. `QrCode.qml` draws the code for the phone, and `qr.js` works out its squares. |
| `apps/files/CloudPage.qml`, `miracle/FirstDrive.qml` | The two halves, signing in and what stays here, in Files and in the first start. |
| `apps/files/door.js` | Listens when another app says "show me this file". |
| `session/gnome/miracleos-files` | The command that starts it. |

**The app is a program of its own.** If it ever crashes, the desktop stays, and the other
way round. So the files in `apps/` may use the look of the desktop (`Look`, `Glyph`, the
buttons), but not the parts that run it. A check in `tests/test-shell.sh` watches over that.

**The Trash of Miracle Drive** has two ways, and `jobs.js` knows both. If its folder is an ordinary
one, GNOME puts things into the Trash, as everywhere. In MiracleOS it is a part of the disk by
itself (a subvolume), so that the hourly snapshots don't keep what has left this computer. From
there GNOME puts nothing into the Trash. So Files asks the service of Miracle Drive to do it,
and for Undo it copies things back, which takes no room on that kind of disk. The main folders, the
ones on the left side, always go through the service: if one is only missing here, the service
brings it back.

---

## Trying it

On a computer with MiracleOS, open a terminal:

```
miracleos-files                 # your home folder, or the project's
miracleos-files ~/Downloads     # a certain folder
miracleos-files --show FILE     # the folder with that file chosen
```

Without MiracleOS, you can start it from this folder: `qs -p files.qml`.

If something goes wrong, `qs log -p files.qml` shows what it said last.

### The checks

| Check | What it tries | Where it runs |
|---|---|---|
| `node tests/files-tests.mjs` | The rules in `plan.js` | anywhere with Node |
| `node tests/files-worker-tests.mjs /dev/shm` | The helper, with real files: copies that are stopped, cards that are pulled out, names that are taken | Linux with `gjs` |
| `node tests/files-dying-tests.mjs /dev/shm` | A card or a drive that is dying, with pretended errors, and names that can't be opened | Linux with `gjs` |
| `node tests/pictures-tests.mjs` | The small pictures, with a pretended maker of them: a clip that changes while its picture is made | Linux with `gjs` |
| `node tests/files-card-tests.mjs` | The same with a card reader that Linux itself pretends to have, and a card with a bad spot | on GitHub, "Mac engine". It needs `sudo` and the module `scsi_debug` |
| `MIRACLE_DRIVES="ciopfs -o use_ino" node tests/files-worker-tests.mjs /dev/shm` | The same, and also a drive that falls asleep. `ciopfs` is a small program that pretends to be a drive, and it can be stopped. | the same, as root |
| `node tests/files-cloud-tests.mjs`, and the same with `-jobs`, `-safe`, `-keep` and `-trash` before `-tests` | The helper with a Miracle Drive that is pretended (`tests/pretend-cloud.mjs`): what is shown, copying and moving what isn't here, what happens when it breaks off, bringing files here or letting them go, and throwing away and Undo. That last one runs a second time with `/dev/shm` behind it, on a disk where GNOME has no Trash | Linux with `gjs` |
| `node tests/drive-plan-tests.mjs` | What the bar in Settings shows, and what fits | anywhere with Node |
| `node tests/drive-helper-tests.mjs` | The switches in Settings, with the same pretended Miracle Drive | Linux with `gjs` |
| `node tests/drive-door-tests.mjs` | Signing in: with a password, with a phone, with a new account, and with a Drive that isn't there | Linux with `gjs` |
| `node tests/door-plan-tests.mjs`, `node tests/qr-tests.mjs` | How good a password is and what an address looks like, and whether a phone can read the code | anywhere with Node |
| `harness/mac-engine/check.sh miracle-apps` | The whole app on the Mac version's own window manager, with a real mouse and real keys. It takes pictures. | in the container, see `harness/mac-engine/README.md` |
| `harness/mac-engine/installed.sh` | The app on an installed MiracleOS: "Show in folder", two windows, and that GNOME keeps its own | on GitHub, "Installed session" |

---

### When something looks odd

- **A double click opens the wrong app.** Click the file with the right button, choose
  "Always open with", and pick the right one. If the system knows no app for it at all,
  clips open in Editor and scripts in Writer.
- **A clip shows a small camera instead of a picture.** It is still being exported or
  copied there. The picture comes when that is done.
- **A folder says "No answer yet. A drive may be waking up."** Give it ten seconds, and the files come
  by themselves. If they still aren't there after a minute, and nothing is being copied to that drive,
  unplug it and plug it in again.
- **"… may be breaking."** The card or the drive had errors since you plugged it in, so the copy may lack
  something without anybody knowing what. Don't erase it. Unplug it, plug it in again with another cable
  or card reader, and copy it once more: skip what is there already. If it says so again, copy what
  matters, and don't use that card or drive any more.
- **"A name like that can't be opened on this computer."** Its name ends with a dot, like "Vol. 1.", and
  it is on a drive from a Mac or from Windows. Linux leaves out that dot and then finds nothing. Plug
  the drive into the Mac once, and give it a name without the dot at the end.
- **A clip in Miracle Drive has a small orange "!".** Then it can't be in your Drive, for example
  because of its name. Click it, and the right side says why. An orange arrow down means that
  there is no room for it on this computer.
- **"Offline" beside Miracle Drive** means that your Drive can't be reached now. You can use
  everything that is here, and what you change is sent later.
- **The quick look freezes when you close it.** Wait a few seconds, then it goes away by
  itself. It is GNOME's own program (`sushi`), and it can get stuck with clips that are
  very small. Files asks it every second whether it still answers. If it doesn't, and
  doesn't work on anything either, Files ends it.

---

## What nobody has tried yet

- **A real camera.** What Files says about the camera, the frame rate and the pieces of a
  clip was tried with clips made for the test, never with a real clip from the Nikon ZR or
  a RED.
- **A real memory card.** Ejecting was tried with files that pretend to be drives, and a bad spot
  with a card reader that Linux pretends to have.
- **A real drive that is asleep.** That was tried with a program that pretends to be one.
- **A real Mac.** So far it only ran without a graphics chip, on a screen that isn't there.

## Ideas for later

- Move the mouse over a clip to skim through it.
- Play a clip inside the window.
- Give many files new names at once.
- Open a camera's card at its clips, and not at the empty folders around them.
- While you drag, say in words where the files would go, and whether they are copied or
  moved.
