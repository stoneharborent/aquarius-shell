# Our own browser

*The second app that belongs to MiracleOS itself. Royce asked for it on December 27, 2026.
It is the Linux side of Browse, the browser on the iPhone and the Mac, as planned on
December 6 in the repository `aquarius-browser` (`docs/specs/2026-12-06-box-sync.md`).*

**Where it stands on December 28, 2026:** all of it works, and was tried with a real Firefox
on a pretend screen. The window looks the way Royce picked it that morning: the open pages
stand on the left, like the places in Files. "Browse" is its name for now.

---

## What it is

Inside it is Firefox. The name, the start and the rules are ours, and it keeps itself in
step with Browse on the phone.

**Why Firefox?** Every browser needs a new version every two weeks, because somebody always
finds a new way to break in. MiracleOS gets Firefox from the makers of the system, together
with all other updates. We change nothing inside of it, so we never have to build a browser
ourselves, and nobody waits for us to be safe. Bitwarden works in it, and of the three
engines we measured it needs the least memory.

**Its icon is the planet.** It stands in your projects where Firefox used to be, and links from
other apps open in it.

**The normal Firefox stays as it is.** Ours has its own folder, its own data and its own
icon. You can have both open, and neither knows of the other. You find Firefox in the list
behind the plus in the bar at the top, and you can put it into a project from there. If you
would rather have your links open in Firefox, choose it in Settings, under "Projects and apps".

---

## Its window

| Where | What is there |
|---|---|
| The line at the top | The name of the project, the way back and forward, the address, and the buttons to share a page and to open a new one. A click on the name opens the menu with everything else. |
| The column on the left | Your favorites, the pages of this project, the other projects with the number of pages that are open there, downloads that are on their way, and Private. |
| A new page | Your favorites, and the field for an address or a search. You can type at once. |

**The address says where you really are.** "paypal.com.signin.example" belongs to
signin.example, and so that is the part in strong letters. A page that others can read along
says "Not secure". Click the lock to see what this one site may do: use the camera, the
microphone or your location, or load trackers. The size of its letters is there too. A page
without an address of its own can call itself whatever it likes, so there you see who made it:
the site that opened it, or an add-on.

**What you type is an address, or words to search for.** Return opens the address, or asks the
search engine from the settings, wherever you are. Under the field you see pages that you know, and
the answer to a sum like 24*60. Nothing of what you type goes to anybody before you press Return.

**The line shows at once where you are going,** also while the page in front is still busy, for
example because it saves something. The cross in the line stops that, and you stay.

**After a search your words are still there.** The line shows the search engine, as it shows every
other site. Click it, and the words are in the field again, so that you can change them.

**History, Downloads and Settings lie over the page.** The way back, Escape or Cmd W brings
the page back.

**Two fingers on the trackpad go back and forward.** An arrow comes in from the side. Once it is
in color, letting go takes you there. The buttons on the side of a mouse do the same.

**In the column** you can pull a page up or down, onto the favorites, or onto another project.
Among the favorites it lands right where you let go, and Escape puts it back. A finished
download can be pulled into a folder in Files. The middle button of a mouse closes a page, and
a click on the plus with the right button shows the ones that you closed last.

**A picture can be pulled out of a page,** into a folder in Files, for example for a mood board.
The folder gets the file itself, the way the site has sent it. For an editor, pull it into a
folder first. What goes from a page straight into another app is only kept until you close the
browser.

**A private window is always dark,** like Private on the phone. It has your favorites and no
projects, and it forgets everything when you close the last one.

**It gets light and dark together with the desktop,** and so do websites that have both.

| Keys | What they do |
|---|---|
| Cmd T, Cmd W, Shift Cmd T | A new page, close this one, bring back the last one that was closed |
| Cmd N, Shift Cmd N | A new window, a private window |
| Cmd 1 to Cmd 8, Cmd 9 | The first eight pages of the column, and the last one |
| Cmd L | To the address |
| Tab, Shift Tab | From the address through the links and fields of the page, and back to the address |
| Cmd [, Cmd ], Cmd R | Back, forward, load the page again |
| Cmd D | Make this page a favorite, or stop that |
| Cmd F | Find something on this page |
| Cmd Y, Shift Cmd Y, Cmd , | History, Downloads, Settings |
| Cmd +, Cmd -, Cmd 0 | Larger, smaller, the usual size |
| Control Cmd F, F11 | The page alone, on the whole screen |

On a keyboard without Cmd it is Ctrl, and Ctrl H for the history. Cmd H puts the window away, as
on a Mac. On the whole screen the bar comes while the mouse is at the top, and the square in it gives
the window back.

**Every button has a name of its own.** Somebody who has the screen read aloud hears "Allow:
Camera" and "Close: Night permit", not just "Allow" and "Close". Our own voice agent finds its
way by the same names, and it knows a private window by the words "private window" at the end
of its title.

**It wears the colors of your desktop,** by day and by night, with the accent you picked. That
is so for everything that comes from the browser itself: menus, questions, a page that can't be
found, the reader for PDFs. A website keeps its own colors, and doesn't get to know yours.

---

## The same on the phone and here

| What | How it works |
|---|---|
| Open pages and tab groups | What you open on the phone is here too. It loads when you look at it, so twenty pages from the phone don't slow anything down. |
| Favorites | The same ones, in the same order. |
| History | A page you saw on the phone is found here when you type a piece of its name. Some pages give themselves another address as soon as they are there, and every search with DuckDuckGo does. Then only the last address is written down, so that the page isn't there twice. |
| Settings | The search engine, whether trackers are blocked, the sites where you let them in, the zoom you gave a site, and Enhanced Security. |
| Passwords | They are in Bitwarden, and Bitwarden keeps them in your box. The browser itself never saves one. |

**It goes through your own box, and through nobody else.** You sign in once, for your
Drive, and the browser goes along with that. If the box can't be reached, everything still
works, and the news is exchanged later. Without a box it is a browser like any other, and
all of this stays on this computer.

**Bitwarden comes by itself,** as soon as you are signed in and your box has a place for
passwords. It knows the address of your box from its first moment on, so you only type your
e-mail and your master password. It is there in private windows too, and it keeps passkeys.
If you don't want it, remove it like any other add-on, and it stays away. Without a box you
can add it yourself, from `addons.mozilla.org`. Its button is beside the address, as every
add-on's is.

**This never leaves the computer:** private pages, downloads, what you allowed a site (like
the camera), and files that you open from your own disk.

If you change the same thing in two places, the later change wins. A page you closed on one
device closes on the others. Only when you are in the middle of writing something in it, it
stays open.

---

## It goes along with your projects

A project on MiracleOS has its own windows. In the browser it has its own pages too.

- **In Short film you see the pages of Short film.** On the phone they are in a tab group
  with that name. If the phone has such a group already, the project takes that one. If it
  has none, it gets one as soon as you open a page.
- **A link from another app opens in the project you are in,** not in a window of another
  project, where you wouldn't see it. If the browser has no window there yet, it opens one.
- **Go to another project in the browser, and the whole desktop goes there,** with the
  browser in front. A group without a project, like one you made on the phone, is shown in
  the same window.
- **Closing a window closes no page.** Its pages go to sleep, and the sound in them stops.
  Open the browser in that project again and they are back, with the same one in front, the
  way back, and what you had started to type. That is so when only a private window is left,
  too. To get rid of a page, close the page itself.
- **Give a project another name, and its group takes that name too,** unless you gave the
  group a name of its own on the phone.
- **If you delete a project, its pages stay** in their group.
- **If you delete the group on the phone,** its pages close here as well. The project gets a
  new one with the next page you open in it.
- **A project without a name** has the group that is called Tabs on the phone. It keeps that
  one, also when you give it a name later.

A project that you never gave a name is called "My project" here, as it is on the desktop.

When you start the browser, only the project you are in has a window. The pages of the others
sleep in it until you open the browser there, and what you had typed in them is still there.
With two screens, open it once more on the other one.

On a desktop without projects there are only groups. A new window goes on with the group of
the window before.

---

## Where you have been

Your history goes by day, like on the phone, and pages you saw there are in it too. A search
looks for every word in the names and the addresses.

You can throw away a single page, or everything of the last hour, of today, of today and
yesterday, or all there is. **It is gone on the phone too.** What sites have stored in that
time goes along with it, so you may have to sign in again here and there. Open pages and
favorites stay.

If you clear everything, sites also lose what you had allowed them, like the camera. What
you had set for a site stays: its zoom, and whether trackers are let in.

There is one difference. The phone loads the open pages again after that. Here they stay as
they are, because you may be in the middle of writing something.

---

## What it promises

These are the same promises Browse makes on the phone.

- **The secure page first.** Where a site has none, it asks before it shows the other one.
- **Trackers stay out.** If a site needs them, you can let them in for that site alone.
- **Links lose what follows you around.** The piece at the end that says who clicked an ad
  or a post is cut off. What the link needs stays.
- **Every site is told that it may not sell or share** what it learns about you.
- **What you type stays here** until you press Return. There are suggestions from your
  pages, favorites and history, and none from the internet.
- **A download is saved, and doesn't open by itself.**
- **Private pages leave nothing behind,** and the box doesn't hear of them either.

### Who it talks to by itself

A check opens the browser, writes down everybody it wants to talk to in its first quarter of
a minute, and fails if there is one that isn't in this list. What it usually does once a day,
it does at once for that check.

| Where | Why |
|---|---|
| your box | what is the same on every device |
| `addons.mozilla.org` | Bitwarden, once, when your box has a place for passwords, and its updates (`versioncheck-bg.addons.mozilla.org`) |
| `api.bitwarden.com` | Bitwarden itself, once, in the moment it is installed. After that it only asks your box. |
| `firefox.settings.services.mozilla.com`, and two that belong to it: `firefox-settings-attachments.cdn.mozilla.net` and `content-signature-2.cdn.mozilla.net`. Also `shavar.services.mozilla.com` | the lists of trackers, and of certificates that don't count any more |
| `safebrowsing.googleapis.com` | the list of dangerous sites. The browser compares addresses with its own copy. Only when one looks like a match does it ask Google, and then with a short code that stands for many addresses. |
| `aus5.mozilla.org`, `ciscobinary.openh264.org` | the part that plays the video in calls |
| `update.googleapis.com`, and the server of Google's that it names, like `dl.google.com` or `www.google.com` | the part that plays protected video, once. On a Mac there is none yet. |

A normal Firefox also talks to Mozilla's servers for ads, for your location, for messages,
and for reports about how you use it. All of that is off.

We also left it alone for eleven minutes, next to a normal Firefox, wrote down every call and
let none through. Ours called four of the places above in its first half minute, and nobody
after that. The normal one called ten, and didn't stop.

---

## What it doesn't do

- **Messages from a site whose page is closed.** For that, the browser would hold a line to
  Mozilla open all day. Browse doesn't do it either. While the page is open, they come.
- **Enhanced Security only for private pages.** On the phone, private pages always have it.
  Here it counts for the whole browser or not at all.
- **Netflix and other protected video on a Mac.** Not yet. Google doesn't offer the part
  that unlocks it for a Mac with Linux.
- **What Browse left out on purpose:** Reader, Reading List, profiles, AI, VPN. Firefox has
  some of these, and they are off.
- **A Mozilla account.** Your box does what that would do.

---

## How it is made

| File | What is in it |
|---|---|
| `session/gnome/miracleos-browser` | The command that starts it. It says where your data is. |
| `apps/browser/app/make.sh` | Makes the folder it starts from: links to all of Firefox's files, and three files of ours. The image does that again with every new Firefox. |
| `apps/browser/app/miracle.cfg` | Our settings, each with its reason. You can change all of them in the browser. |
| `apps/browser/app/policies.json` | What stays off for good. |
| `apps/browser/start.mjs` | What runs first: the name and the picture, and then everything below. |
| `apps/browser/last.mjs` | What was open the last time. It puts the pages of all projects together before Firefox opens a window. So no other window comes and goes, and the one that comes has its own size right away. |
| `apps/browser/name/` | Its name, the picture it has instead of Firefox's logo, and everything that we say in other words than Firefox. Mozilla's rules say that a Firefox somebody changed must have neither the name nor the logo. |
| `apps/browser/app/words.py` | Puts our words into Firefox's own files when the folder is made. Firefox loses words when it has to look for some of them with us and for the others at home, so it gets whole files. A sentence that a new Firefox has changed too much stays as Firefox has it, and the image says which one. |
| `apps/browser/records.mjs` | The rules for two devices that changed the same thing. **The phone and the box follow the same ones, so nothing in here can be changed on this side alone.** |
| `apps/browser/pages.mjs`, `favorites.mjs`, `visits.mjs`, `settings.mjs` | What stands between Firefox and those rules: the open pages, the favorites, the history, the settings. |
| `apps/browser/projects.mjs` | Which project is open, and which group belongs to it. It only reads what the desktop writes down, and asks the desktop when somebody wants to go to another one. |
| `apps/browser/shown.mjs` | What there is to show in a window: its pages, the other projects, the favorites. Not a word in it on how that looks. |
| `apps/browser/coming.mjs` | Pages that are on their way. It knows from the first moment what a page is for, so the start page doesn't flash up before it, and the keys go to the page. |
| `apps/browser/typed.mjs` | What is typed at the top. Firefox's field can also belong to one other search engine for a while, or to the history alone, and this turns that off. Firefox also gives the keys to a page once it is there to see, and this waits for whoever went to the address before that. |
| `apps/browser/pulled.mjs` | A picture that somebody pulls out of a page. Firefox only tells other apps where it is in the web, and with this the file itself comes along. Other pages don't get it. |
| `apps/browser/window/window.mjs` | Our window. It puts the parts below into Firefox's window: `head.mjs` is the line at the top, `side.mjs` the column, `start-page.mjs` a new page, `site.mjs` the panel at the lock, `ask.mjs` a question. |
| `apps/browser/window/history.mjs`, `downloads.mjs`, `settings.mjs` | What lies over the page. `layer.mjs` opens and closes it. |
| `apps/browser/window/size.mjs` | A window comes back as large as you left it. Firefox does that by itself, but it counts the rim around a window twice now and then, and this takes it off again. |
| `apps/browser/window/look.mjs` | Takes the colors from the desktop, and gives them to everything. |
| `apps/browser/window/window.css`, `firefox.css` | How our parts look, and what becomes of Firefox's own ones: most are put away, and the field for the address stays. |
| `apps/browser/window/colors.css`, `inside.css`, `reader.css`, `hints.css` | The same colors for what Firefox shows by itself: its pages, its reader for PDFs, and the small hints at the mouse. |
| `apps/browser/window/glyphs.mjs`, `words.mjs` | The small drawings, and how sizes and times are written. Both are the same as on the desktop and in Files, and a check compares them. |
| `apps/browser/site.mjs`, `downloads.mjs` | What one site may do, and the files that somebody fetched. |
| `apps/browser/store.mjs` | Keeps what it knows on this computer. |
| `apps/browser/parts.mjs` | The way to the parts of Firefox that we use. Firefox moves some of its parts to other folders with every version, and this one finds them again by their names. |
| `apps/browser/sync.mjs`, `account.mjs` | The way to the box, and who is signed in there. |
| `apps/browser/complain.mjs` | Writes into the log of the computer what went wrong with our part. It leaves out every address, because where you were is nobody's business. |
| `apps/browser/passwords.mjs` | Brings Bitwarden, and tells it where the passwords are. Bitwarden asks for that only once, when it is installed, so it must not come before there is an answer. |

**If our part breaks, the browser still opens.** If only the history or the settings break,
they close, and the window goes on without them. If the window itself breaks, it looks like
Firefox until the next start, a line at the top says so, and every page is still there. A new
version of Firefox can do that, because its own parts change now and then. That is what the
checks below are for.

**After an update you see the new words at once.** Firefox remembers how its windows were put
together, and it would go on showing the old ones until there is a new Firefox. So `make.sh`
writes a short code into the folder (`stamp`), made from all of our files. When it isn't the one
from the last start, the command that starts the browser tells Firefox to look again.

---

## Trying it

On a computer with MiracleOS, open a terminal:

```
miracleos-browser                      # a window
miracleos-browser example.com          # that page, in the window that is open
miracleos-browser --private-window     # a private window
```

Without MiracleOS, on any Linux computer with Firefox, from the folder of this repository:

```
apps/browser/app/make.sh /usr/lib64/firefox /tmp/our-browser "$PWD/apps/browser"
MIRACLE_BROWSER=/tmp/our-browser session/gnome/miracleos-browser
```

On some computers Firefox is in `/usr/lib/firefox` instead.

Your data is in `~/.local/share/miracleos/browser`. If you want to start from zero, close
the browser and give that folder another name. What the box has comes back by itself.

If something goes wrong, look for lines with `MiracleOS:` in what the browser has written into
the log. There is no address in them, so you can show them to somebody who helps you:

```
journalctl --user -t miracleos-browser --since today | grep MiracleOS:
```

### The checks

| Check | What it tries | Where it runs |
|---|---|---|
| `node tests/browser-tests.mjs` | The rules in `records.mjs`, and whether the browser draws and says things like the desktop and Files do | anywhere with Node |
| `python3 tests/test-browser-words.py` | Whether Firefox keeps all of its words when ours go in | anywhere with Python |
| `node tests/browser-firefox-tests.mjs /usr/lib64/firefox/firefox` | The browser, a pretend box and a pretend phone: pages, groups, favorites, history and settings go to and fro | Linux with Firefox |
| `node tests/browser-projects-tests.mjs /usr/lib64/firefox` | A day with projects: links from other apps, windows that close and come back, also beside a private one, and what somebody does on the phone meanwhile | Linux with Firefox |
| `node tests/browser-shown-tests.mjs /usr/lib64/firefox` | What a window gets to show, the way to another project, adding and removing favorites, and the history: searching it, and clearing it | Linux with Firefox |
| `node tests/browser-app-tests.mjs /usr/lib64/firefox` | The whole browser: its name and its picture, its promises, who it talks to, when Bitwarden comes and what it gets to know, and whether this Firefox still has every part that we use | Linux with Firefox |
| `node tests/browser-window-tests.mjs /usr/lib64/firefox` | The window, used with keys and a mouse: opening, closing and pulling pages, the address, the Tab key, a page that is slow to leave, favorites, history, settings, the lock, a download, a picture that is pulled out of a page, private and small windows, the windows of an add-on, links from other apps and from other pages, by day and by night, the names of the buttons, and what somebody sees when a part of it breaks | Linux with Firefox |

None of them needs the internet, and none touches your own Firefox. One after the other they
take about two minutes.

The checks use a small stand-in with Bitwarden's name, because Firefox only takes add-ons
that Mozilla has signed. **The real one was tried by hand** on December 28, 2026: version
2026.11.1, built from its source, with a real Vaultwarden 1.38.0 as the place for the
passwords. It came by itself after the sign-in, kept a password in the box, filled it in
again, also in a private window, and made a passkey. In the finished window all of that was
tried once more with version 2026.11.2, and signing in with that passkey, too.

**The whole browser was tried by hand on the test Mac,** several times, and lately with
internet: a search, Wikipedia, Vimeo, Google's sign-in, and pages with many ads. Bitwarden as
Mozilla has signed it came by itself from Mozilla's website, two seconds after the sign-in.
YouTube takes that test Mac for a robot, so nothing was played there.

**Not tried yet:** a real Mac and a real box.
