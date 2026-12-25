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
| `quickshell-pin.env` | Which Quickshell is compiled for the trial |

GitHub runs it on every push to a `feat/mac-…` branch. The pictures are on the
run's page, under **Artifacts**. It shows whether the pieces attach and load. It
cannot show Apple's graphics, smoothness or battery life.
