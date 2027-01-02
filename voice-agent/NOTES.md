# Notes for whoever goes on with this

What we found out while building the first test, December 28, 2026. GNOME Shell and Mutter 51, GTK 4, Quickshell 0.3.2,
Firefox, Python 3.15, in the image `aquarius-os-mac:miracle-testing` (desktop `bd5e325`) and on a test desktop, which also had
the newer desktop `484ee19`.

## Mouse and keyboard

- `org.gnome.Mutter.RemoteDesktop` gives a real mouse and keyboard without a dialog. A click needs a place in a stream of
  the screen (`org.gnome.Mutter.ScreenCast`). Nobody has to look at that stream, but it has to be there.
- The stream counts in dots, the desktop in points: 2 to 1 on the Neo.
- Press and release of a key have to go out together. With time between them, an app on a slow screen thinks that the key is
  held down and writes the letter again and again.
- Mutter drops letters that aren't on the keyboard layout. `InsertText` of the accessibility service takes any letter and puts
  a whole text in at once. Its length counts **bytes**. Firefox's fields don't take it, so they get keys.
- Keys typed while Control or Command is still held turn into shortcuts. So nothing starts before the talk key is let go.
- Popovers of GTK 4 open only with a real click, and so do rows and check boxes: they have no action to press.
- In a session without a screen and keyboard (rehearsals), a pretend keyboard and mouse have to exist all the time
  (`rehearsal/poke.py hold`), or apps never get the keyboard.

## What is on the screen

- Places come from the window's corner, because apps on Wayland don't know where they are. We add the window's own place.
- GTK 4 names roles differently than GTK 3. Go by the number of the role.
- Qt and Firefox stay silent until `toolkit-accessibility` is on, and Firefox also until `IsEnabled` says so.
- Quickshell is on the accessibility bus twice, and only one of the two knows about windows.
- While its menu is open, a GTK 4 menu button is named by everything in the menu.
- A page of a GTK stack passes on its own place as that of what it holds, so all of it is one margin off.
- A window that has just opened can change places for a moment, and a fresh Files window has nothing focused.
- A question takes the ACTIVE state away from the window behind it, and fades out for a moment after its answer.
- A busy app can take a Return more than a second late. The next picture then still shows the question, and a name written for
  it lands on the page behind, over everything that was there. So `surprise` in `loop.py` compares what was asking in the
  picture with what is asking now, before every line. The other way round, after Control-S nothing is typed until there is a
  field for a name.
- The hands say what a key would meet only once nothing moves any more, so that can be newer than the picture: Claude saw a
  save panel that had just closed. `changed_since` in their answer tells, and `look` in `loop.py` then takes one more.
- Which window has the keyboard: `zwlr_foreign_toplevel_manager_v1`. It also brings a window to the front.
- The save panel is a layer window of the desktop, not a window of the app.
- When a layer window takes the keyboard, that protocol goes on naming the window behind it (`activated`): on GitHub's slow
  machine for one to five seconds, and in 8 of 40 questions of our Files until the question was gone. The panel or question says
  ACTIVE itself, and at once. So `shown` in `elements.rs` believes that first.

## Our own Files

Learned from `miracleos-files` as it is in `484ee19`. Every other app of ours will be much the same.

- It is a process of its own, but on the accessibility bus it is called "quickshell" like the desktop. The app id of its window
  tells them apart (`miracleos-…`). Settings has one too and still belongs to the desktop.
- Its questions are layer windows of its own process that cover the screen, with the role of an alert. The desktop's save panel is
  one of the desktop's. So `panels` in `world.rs` looks for a question in the process of the app in front.
- It lists a question before that is on the screen and has the keyboard, on a slow computer a whole second before, and a
  moment longer than it is there. While the keyboard is in the window behind it, `look` in `world.rs` looks again.
- Files and folders are rows with "selected", places on the left are tabs. The files as a whole never have the focus.
- A line of its menu with a second list ignores a press through the accessibility service. A real click opens it.
- A new folder is there at once and gets its name in place. GNOME's asks for the name first.
- Nothing says by which heading the list is sorted. Downloads and the Trash begin with the newest first.
- Opening a folder always opens one more window, and that takes a moment. Whoever pulls "the" window of Files to the front in the
  meantime pulls an old one over the new one. So `arrival` in `world.rs` waits for the new one, and `bring` takes the one that
  was used last.
- GNOME's Files stays installed beside it. `apps.py` leaves out GNOME's where ours is shown, or "Files" would mean two apps.
- Before it deletes for good or empties the Trash, it asks itself. Whoever has just said yes to our question would hear the same
  one twice. So `asks_again` in `rules.py` lets that one press through, only with these words and only as the next line.

## Miracle Drive

Tried in the Mac image with the desktop as it is in `00a9496`, with somebody who is only pretended to be signed in
(`harness/mac-engine/pretend-drive.mjs`). No test version has its service yet, and nothing of it shows without that.

- It is a part of Files, and a page in Settings that is only there together with the service. `apps.py` looks for that service in
  the same way. "Miracle Drive" opens the folder, because in `apps.rs` a folder comes before a page of Settings. The page is
  "Miracle Drive settings", and also the short name as long as there is no folder.
- Where a file is stands in the label of its row: "In your Drive, not here yet", "3 files only in your Drive", "On its way here".
  "Not in your Drive yet" means that it is here.
- There is no trash for what is only in the Drive, and Files says that in a question of its own. Ours has to be right as well, so
  `ELSEWHERE` in `rules.py` knows these words. Whoever changes them in Files (`Words.stands`) has to change them there too.
- Its main folders belong to all devices. When one is thrown away, Files asks "Delete “Films” on all devices?", and ours
  before that only spoke of the trash. So this one doesn't count as the same, and the person hears both.
- Its sign-in is in Settings and in Files. A password there can be read while a new one is typed, or once somebody presses the
  eye, and the field still says that it is one for passwords. So the hands make every such field black in the picture.
- GNOME by itself has no layer windows, so on a test desktop without our engine these questions never come up.

## Browse, our own browser

Tried in test version 8, the first one that has it: all orders of `hands.sh`, all sentences of `agent.sh`, and every way to
think in `choices.sh`.

- It is Firefox with a start-up file of ours. The app id of its windows is `miracleos-browser`, and on the accessibility bus it
  is called "Firefox". What is said about Firefox here is true for it too.
- "The web" is whatever opens links, so `apps.py` finds it by itself. Firefox stays on the list under its own name.
- A private window has the app id and the process of the others. Only the end of its title tells: "private window", and in
  Firefox "Private Browsing". Out of that `app_of` in `desk.rs` makes an app of its own, which is left alone, so the way back to
  a normal window is the way to any other app. In other languages the title ends in other words, and those aren't there yet.
- With `/etc/firefox/policies/policies.json` it leaves its own rules aside. So the rehearsals write that file only for Firefox.

## Projects

Tried in test version 9, with five apps that are open in two projects at once.

- The desktop puts the windows of every other project away. For the engine they are the same as one that somebody has put away
  with Command-H (or Command-M, from version 9 on).
- The desktop doesn't notice when somebody else brings such a window up. It then stands in the wrong project, its icon there has
  no dot, and it goes along to the next project too. Up to December 29, 2026 the agent did just that with "open Text Editor".
- So `bring` in `world.rs` first takes a window that shows. If none does, `miracleos-desktop status` tells how many of them
  belong here. Are there some here and some elsewhere, the desktop picks the right one (`miracleos-desktop project KEY APP`,
  from version 8 on). Up to version 9 it can't do that before somebody has clicked or pressed a key in the desktop itself:
  Quickshell's `activate()` needs to know a mouse or keyboard, and without one it says nothing.
- `miracleos-desktop` ends with 0 whatever happens. It says "Function not found." for a word that it doesn't know, in the place
  where the answer would be. Qt's complaint about a locale without UTF-8 comes in the same place, so we ask with `C.UTF-8`.
- Two windows can have the same name, "Calculator" here and "Calculator" there. Only one that shows may be picked by its name.
- An app that is only open elsewhere is started once more, and Calculator, Files and Browse then open a second window. Text
  Editor only brings up its old one, and without a click not even that. So `apps.py` looks for the line `new-window` in the
  desktop entry, as GNOME does it. An app that never has more than one window comes over after four seconds after all. Of 14
  apps that come with GNOME, eight are like that.
- From test version 10 on the desktop does all of this by itself: `miracleos-desktop open APP` is a click on the app's icon.
  So if none of its windows shows, the agent asks for that first. A window that the desktop fetches belongs to this project
  from then on, and an app that it starts has a scope with its name, where the permissions window looks for it. When that word
  is in every version in use, `more` in `apps.py` and most of `way` can go.
- An address goes to the browser's window of this project. If that one is put away it stays so, because nobody has clicked. It
  has another title then (`Which::New`), and if it doesn't, any is brought after four seconds. Both times the desktop picks the
  one of this project: the browser of another project can get a new title at that moment, too.
- The desktop counts a browser's private windows as well, and it could pick one. So with those around it is only asked at the
  very end. The table for all of this is `way` in `world.rs`.
- GNOME 51's engine remembers of a window that it was put away when it ended, and Firefox asks for that when it starts again
  (`widget.wayland.session-management.enabled`). So Browse can come back without being seen. The agent brings it, and from
  version 10 on the desktop does.

## The line in the Terminal

- The first thing that happened on a real Neo (December 28, 2026) was `Could not resolve host: codeload.github.com`. So
  `fetch.txt` tries twice in the usual way, and then has curl ask 1.1.1.1 or 8.8.8.8 over https for the address (`--doh-url`).
- With a name server that never answers, curl says nothing for two minutes. With `--connect-timeout 8` it is through after 19
  seconds.
- Tried in the image with no lookup at all, with GitHub's address blocked, with a name server that never answers, and without
  a network.
- Only the package comes in that way. Claude Code, the sign-in and the agent itself need a lookup that works.

## Apps

- Start them in a scope of their own (`systemd-run --user --scope`), or they end together with whoever started them.
- Firefox's very first start shows a welcome and swallows what is typed.
- A Firefox that was open before the setup, even behind another window, tells about its pages as soon as it is in front.
  Tried with 162. Nobody has to start it again.
- Freefall's parser takes `open "Settings: Sound"` for a link. Our pages are called "Sound settings".
- Freefall has its key names from the Mac, where Delete is what is called Backspace here. We send the real Delete.

## The desktop around it

- Our notes leave the bar after six seconds, urgent ones too, because `take()` in `miracle/Notices.qml` starts the clock for
  every new one. A note changed with `--replace-id` changes in place, but isn't shown again. So we send a new note as critical,
  then normal, then critical again: turning critical stops the clock. The desktop does both by itself from `e34f6e9` on, and
  the way around does no harm there. It can go when no older one is in use.
- A shortcut that is held down fires again after half a second, then every 30 ms. On a busy computer the first of these can
  come much later, and then it looks like a new press. `Key` in `agent.py` tells them apart by what follows.
- The engine's idle time (`org.gnome.Mutter.IdleMonitor`) starts again with each of these repetitions, so it can't tell a held
  key from a new press either.
- A shortcut's command gets `DCONF_PROFILE`, `XDG_SESSION_DESKTOP`, `XDG_RUNTIME_DIR` and `WAYLAND_DISPLAY`.
- The keyring opens with the password at the login (`pam_oo7`). In a session without one it stays locked and asks.
- `Gcr.SystemPrompt` asks our Yes or No in front of everything, and no app can answer it. Return is yes, Escape is no.
- A page that a command in Terminal opens stays behind Terminal when the browser is open already, because nobody has clicked on
  anything. Our bar says so with a note, up to test version 7 only the first time (`feat/mac-waiting-window` mends that). So
  `hands miracle page` runs beside the two sign-ins: it brings the page to the front, once, and Terminal back at the end. In
  the rehearsals `front.py` does the same for the windows that a click opens.
- Up to test version 8, our extension's door on GNOME Shell (`Pictures`) answers nobody after about one of fourteen unlockings,
  until the next one: "No such method". #22 mends that. So the hands ask for the windows before they say that they are ready,
  while one is still speaking, and the note says what helps.
- A title has room for about 40 letters in the bar and 28 in the list behind the bell. The text below it is cut after a few
  words in the bar, and the list shows three lines of it. So what somebody should do is the title.
- While the screen is locked our extension is off, so its door is shut then too. The hands ask `org.gnome.ScreenSaver` which
  of the two it is. That one says "locked" only when the lock screen has come all the way down, a third of a second late.
- At the lock screen GNOME also ends every mouse and keyboard of our kind and gives out no new ones
  (`inhibit_remote_access`), except on a computer without a screen (`is_headless`). So a rehearsal can't show that. It was
  tried on a test desktop by hand, with a pretend login manager, because GNOME has no lock screen without one.

## Freefall

- The brain closes a connection on which no `session.create` arrives within 10 seconds. So the hands connect when the words
  are there, not when the key is pressed.
- Driving needs the owner's secret word: `FREEFALL_OWNER_TOKEN` together with `FREEFALL_OWNER_BRAIN` for the client.
- Its own loop asks for a new plan after each step and has a second model check it. That took too long, so ours
  (`brain/miracle/loop.py`) lets Claude write a few lines at once, runs each one as soon as it is written, and asks a second
  model only where a button's name doesn't settle it.
- Its hands type only once they have a picture of the app, or they couldn't tell a password field from another. An `open`
  forgets the old pictures, and with an app that is open already the next line comes before the next picture. So ours take
  one on the spot (`types_into_secure` in `session.rs`).
- Ours talks to the models directly (`asking.py` and the files that it names), because we need the pictures, the caching and
  the thinking just so.
- It keeps the last three requests in memory for ten minutes, for "now make it bigger". Never on the disk.

## Claude Code as the one who thinks

- **It reads every file that a text names with an `@` in front** (`@/home/...`), also with `-p` and without tools, and sends
  what is in it. Such words can stand on any web page. `CLAUDE_CODE_DISABLE_ATTACHMENTS=1` stops that. The unit test and
  `agent.sh` both look for it.
- A second question in the same process brings the first one along. So each question gets a process of its own, and the next
  one is started ahead: then the first words come after 0.03 instead of 0.9 seconds, also after eleven minutes of waiting.
- After a refusal, a cut-off or a broken answer it goes on by itself and writes something new. So we read only up to the
  first `message_stop`, and end it if that wasn't the end of a whole answer.
- It takes an `ANTHROPIC_API_KEY` from its surroundings, and then the person pays. We hand on only what is on a list (`KEEPS`).
- It adds a short message of its own behind our question, with today's date. No switch leaves that out, and it does no harm.
- `MAX_THINKING_TOKENS=0` doesn't stop Haiku 5.5 from thinking.
- `API_TIMEOUT_MS` ends with the first line of an answer.

## A night with the lid closed

Tried with a server of our own and a line that goes dead without a word (`unshare -n`), not on a Mac.

- Claude Code makes a new connection for each question, so the first answer in the morning is as quick as any other.
- With a key, the brain knocks on the old one at the first press, and nobody answers. The question behind it doesn't wait for
  that and makes a new one: as quick as any other too.
- Only a question that was on its way when the line died hangs for a minute. Then the second try works.

## A ChatGPT plan

- A pass is good for an hour, and with it comes a second one that gets the next pair. Whoever shows that one twice loses the
  whole sign-in. So only one of our programs at a time gets new ones (`alone` in `chatgpt.py`).
- A plan refuses `max_output_tokens`, a key takes it.
- The browser brings the answer to a door on this computer. Any web page could knock there, so only an answer with our own
  `state` counts.

## The others

- Gemini and Qwen write places in a picture on a grid from 0 to 1000, all others in dots. The lines are put into dots as they
  come in, and what the model reads about its own lines stays as it wrote it (`as_written`).
- Google calls a wrong key a bad request (400), not a missing permission.

## GitHub's ARM machine

- It has no graphics chip. At the Neo's size (2408x1506) everything on the screen is slow there, so its times say nothing about
  the Neo.
- Its memory pages have 4 KB, those of a Mac 16 KB. A library linked for the small ones works there and not on a Mac.
  `package.sh` looks for that (`pages.py`), and `pages.sh` tries everything with the kernel of the Mac image in a pretend
  computer. Claude Code 2.1.358 gets along with it, also on a chip with SME and without SVE, like the Neo's.
- That kernel stops before its first program in QEMU 8.2, which Ubuntu has. Fedora's 11.1 runs it in 40 seconds.
- While one of our panels is open, painting it takes most of that machine's time, and everything else waits.
- It pulls the image in about two minutes. The whole rehearsal needs about ten.
- While it pulls, its disk is busy, and writing one small file can take a quarter of a second. One of the tests of the talk key
  counted a pause from the start of a program, and so it failed twice. A test has to count from a moment that it knows.
- A picture takes the engine longer than a tenth of a second there. Qt then believes that its window is hidden, and paints all
  of it again as soon as it is seen, without end. `QT_WAYLAND_FRAME_CALLBACK_TIMEOUT=0` switches that off. The desktop's own
  tests give it to the whole session, but what `podman exec` starts doesn't get it from there. So `slow` in `session.sh` does.
- Without it, two windows of Files kept the engine busy, and now and then Browse's first window after a login never showed (in
  5 of 33 logins). The engine enlarges a new window that takes more than 80 percent of the room, but only in a quiet moment,
  and hides it until then (`auto-maximize`, in Mutter 51 `idle_auto_maximize_cb`). Asking for the window again doesn't help.
  With a graphics chip there is time between two pictures.
