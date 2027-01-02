# MiracleOS Installer

The app that puts MiracleOS next to macOS, on the same Mac. It is a Mac app,
because that is where you are when you start.

It is **Aurora Installer** with our window on it: everything at once, the disk as
a ring on the left, four checks and one button on the right. Aurora Installer is
made by the Aurora Silicon and Asahi Linux contributors, under the MIT license.
Changing the size of macOS safely, and getting a Mac to start something else, is
their work of years. We don't copy that and we don't change it.

## What it can do today

It can be looked at. The app that `build.sh` makes only pretends: a test disk
instead of yours, a password it can't use, and no package to install. It has never
been on a real Mac, and it doesn’t go on one without a clear yes first.

## Files

| | |
| --- | --- |
| `upstream.env` | which Aurora Installer it is made from |
| `overlay/` | our own files, added next to theirs |
| `prepare.py` | the few lines of theirs that have to know about ours, one by one. It stops if one of them has changed |
| `art/` | the app's icon and the star |
| `build.sh` | all of it, into one app. Needs a Mac with Xcode 26 |

`.github/workflows/mac-installer.yml` builds it on one of GitHub's Macs and puts a
picture of every page on the branch `mac-installer-results`.

## Ours and theirs

Ours: the window while it looks at the disk, while you choose, while it installs,
and when it is ready. Also its colors, its texts, and the checks for a backup and
the battery.

Theirs, in our colors: the password, other systems on the disk, finishing in
Recovery, everything that can go wrong, and taking the system off again. The app
doesn't ask for, or send, the report that Aurora collects about installations.

## Before it can install anything

1. A package of MiracleOS that this kind of installer can put on a disk, and a
   place to download it from.
2. A key of our own to sign it, so that nobody else can offer one in our name.
3. A start-up part (`aura`) that finds our system, tried on a Mac we can spare.
4. The first start has to take over from the installer.
5. An Apple developer signature. Without it macOS refuses to open the app.
