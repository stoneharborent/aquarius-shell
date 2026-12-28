# Our own browser

*The second app that belongs to MiracleOS itself. Royce asked for it on December 27, 2026.
It is the Linux side of Browse, the browser on the iPhone and the Mac, as planned on
December 6 in the repository `aquarius-browser` (`docs/specs/2026-12-06-box-sync.md`).*

**Where it stands on December 28, 2026:** everything behind the window works, and was tried
with a real Firefox. The window itself still looks like Firefox: Royce picks its look from
drawings first. "Browse" is its name for now.

---

## What it is

Inside it is Firefox. The name, the start and the rules are ours, and it keeps itself in
step with Browse on the phone.

**Why Firefox?** Every browser needs a new version every two weeks, because somebody always
finds a new way to break in. MiracleOS gets Firefox from the makers of the system, together
with all other updates. We change nothing inside of it, so we never have to build a browser
ourselves, and nobody waits for us to be safe. Bitwarden works in it, and of the three
engines we measured it needs the least memory.

**The normal Firefox stays as it is.** Ours has its own folder, its own data and its own
icon. You can have both open, and neither knows of the other.

---

## The same on the phone and here

| What | How it works |
|---|---|
| Open pages and tab groups | What you open on the phone is here too. It loads when you look at it, so twenty pages from the phone don't slow anything down. |
| Favorites | The same ones, in the same order. |
| History | A page you saw on the phone is found here when you type a piece of its name. |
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
can add it yourself, from `addons.mozilla.org`.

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

When you start the browser, only the project you are in has a window. With two screens, open
it once more on the other one.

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
| `firefox.settings.services.mozilla.com`, `shavar.services.mozilla.com` | the lists of trackers, and of certificates that don't count any more |
| `safebrowsing.googleapis.com` | the list of dangerous sites. The browser compares addresses with its own copy. Only when one looks like a match does it ask Google, and then with a short code that stands for many addresses. |
| `aus5.mozilla.org`, `ciscobinary.openh264.org` | the part that plays the video in calls |
| `update.googleapis.com`, and the server of Google's that it names, like `dl.google.com` or `www.google.com` | the part that plays protected video, once. On a Mac there is none yet. |

A normal Firefox also talks to Mozilla's servers for ads, for your location, for messages,
and for reports about how you use it. All of that is off.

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
| `apps/browser/name/` | Its name, and the picture it has instead of Firefox's logo. Mozilla's rules say that a Firefox somebody changed must have neither the name nor the logo. |
| `apps/browser/records.mjs` | The rules for two devices that changed the same thing. **The phone and the box follow the same ones, so nothing in here can be changed on this side alone.** |
| `apps/browser/pages.mjs`, `favorites.mjs`, `visits.mjs`, `settings.mjs` | What stands between Firefox and those rules: the open pages, the favorites, the history, the settings. |
| `apps/browser/projects.mjs` | Which project is open, and which group belongs to it. It only reads what the desktop writes down, and asks the desktop when somebody wants to go to another one. |
| `apps/browser/shown.mjs` | What there is to show in a window: its pages, the other projects, the favorites. Not a word in it on how that looks. |
| `apps/browser/store.mjs` | Keeps what it knows on this computer. |
| `apps/browser/parts.mjs` | The way to the parts of Firefox that we use. Firefox moves some of its parts to other folders with every version, and this one finds them again by their names. |
| `apps/browser/sync.mjs`, `account.mjs` | The way to the box, and who is signed in there. |
| `apps/browser/passwords.mjs` | Brings Bitwarden, and tells it where the passwords are. Bitwarden asks for that only once, when it is installed, so it must not come before there is an answer. |

**If our part breaks, the browser still opens.** It is a Firefox with our settings then, and
the open pages are still there. A new version of Firefox can do that, because its own parts
change now and then. That is what the checks below are for.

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

If something goes wrong, look for lines with `MiracleOS:` in the log:
`journalctl --user --since today | grep MiracleOS:`

### The checks

| Check | What it tries | Where it runs |
|---|---|---|
| `node tests/browser-tests.mjs` | The rules in `records.mjs` | anywhere with Node |
| `node tests/browser-firefox-tests.mjs /usr/lib64/firefox/firefox` | The browser, a pretend box and a pretend phone: pages, groups, favorites, history and settings go to and fro | Linux with Firefox |
| `node tests/browser-projects-tests.mjs /usr/lib64/firefox` | A day with projects: links from other apps, windows that close and come back, also beside a private one, and what somebody does on the phone meanwhile | Linux with Firefox |
| `node tests/browser-shown-tests.mjs /usr/lib64/firefox` | What a window gets to show, the way to another project, adding and removing favorites, and the history: searching it, and clearing it | Linux with Firefox |
| `node tests/browser-app-tests.mjs /usr/lib64/firefox` | The whole browser: its name and its picture, its promises, who it talks to, when Bitwarden comes and what it gets to know, and whether this Firefox still has every part that we use | Linux with Firefox |

None of them needs the internet, and none touches your own Firefox. One after the other they
take about a minute and a half.

The checks use a small stand-in with Bitwarden's name, because Firefox only takes add-ons
that Mozilla has signed. **The real one was tried by hand** on December 28, 2026: version
2026.11.1, built from its source, with a real Vaultwarden 1.38.0 as the place for the
passwords. It came by itself after the sign-in, kept a password in the box, filled it in
again, also in a private window, and made a passkey.

**Not tried yet:** a real Mac and a real box.
