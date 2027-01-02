#!/bin/bash
# Pretend ears, in the place of vane-dictate: what is "said" is in a file.
at="${XDG_RUNTIME_DIR}/ears"
mkdir -p "${at}"
case "${1:-}" in
    status) printf '{"phase":"%s"}\n' "$(cat "${at}/phase" 2> /dev/null || echo stopped)" ;;
    start) echo recording > "${at}/phase" ;;
    cancel) echo idle > "${at}/phase" ;;
    stop) echo transcribing > "${at}/phase"; sleep 0.5; echo idle > "${at}/phase"
          [ -s "${at}/speech" ] || exit 4; cat "${at}/speech" ;;
    *) echo idle > "${at}/phase"; exec sleep infinity ;; # its service
esac
