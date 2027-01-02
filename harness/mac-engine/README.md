# Our shell on the Mac's window engine

The Aquarius Shell could never be the real bar on GNOME, because GNOME's window
engine (Mutter) does not let outside programs attach a bar or a dock. Aurora's
version of Mutter does, and that is the version in the AquariusOS Mac image.

This folder checks that claim by running it.

| File | What it does |
|---|---|
| `Containerfile` | Takes the finished Mac image and adds what our shell needs, in a throwaway copy |
| `make-bundle.sh` | Works out exactly which files a Mac is missing, and puts them in one folder |
| `check.sh` | Starts GNOME with no screen, starts our shell on top, and takes pictures |
| `hands.py` | A pretend mouse and keyboard, so the check can click and type |
| `radios.py` | A pretend Wi-Fi and Bluetooth, for the pages in the quick controls |
| `plain.js` | A window of one color, to see whether anything lies over it |
| `sizes.py` | How large the windows of an app are, now or all the time while it starts |
| `ask.js` | Asks for a password or a permission, the way an app would |
| `want.js` | A small app that wants to open or save a file, and takes what is dropped on it |
| `installed.sh` | Starts the whole system with our desktop installed, and logs in. The workflow "Installed session" runs it |
| `start.sh` | What a person runs on a real Mac: starts the trial, ends it, removes it |
| `quickshell-pin.env` | Which Quickshell is compiled for the trial |

The check runs in twelve passes. First with our bar and dock on top of GNOME as it is, then
with GNOME told to draw nothing (`session/gnome/`), so only our desktop shows.
The other ten do the same with the new MiracleOS desktop (`miracle.qml`), each
on a machine of its own to save time. `miracle.sh` is what they share.
`miracle-desk.sh` tries the bar, the list behind the plus, the wall of projects
and doing nothing. `miracle-panels.sh` tries notifications, quick controls, search,
sunset and day. `miracle-computer.sh` tries passwords, permissions, Wi-Fi and
Bluetooth, `miracle-record.sh` pictures and videos of the screen,
`miracle-files.sh` opening and saving a file from an app (`want.js`),
`miracle-first.sh` the first start and the notch of a MacBook,
`miracle-settings.sh` Settings, `miracle-screens.sh` two screens with a
project on each, `miracle-apps.sh` our own Files, and `miracle-browser.sh` our own
browser, made from the Firefox that the Mac gets.

GitHub runs it on every push to a `feat/mac-…` branch. The newest pictures and
logs are in the `mac-engine-results` branch, or for a branch on top of the
desktop's own in one that ends in its name. When everything passes, the run's
page has `aquarius-mac-trial` under **Artifacts**: the folder to try on a Mac.

It shows whether the pieces attach, open and can be used. It cannot show Apple's
graphics, smoothness or battery life.
