#!/bin/bash
# lookup.sh IMAGE: every line-*.txt in four kinds of network
image="$1"; host="$(awk '/^nameserver/ {print $2; exit}' /run/systemd/resolve/resolv.conf)"
root() { podman exec -i mac "$@"; }
boot() {
    podman run -d --name mac --privileged --pids-limit=-1 --systemd=always --dns 192.0.2.1 "${image}" /sbin/init > /dev/null || exit 1
    for _ in $(seq 60); do case "$(root systemctl is-system-running 2> /dev/null)" in running|degraded) break;; esac; sleep 2; done
    root bash -c 'id tester 2> /dev/null || useradd --create-home tester'
    root curl --version | head -n 1; root grep '^hosts' /etc/nsswitch.conf; root systemctl is-active systemd-resolved; root cat /etc/resolv.conf
}
try() {
    local line start; for line in line-*.txt; do
        root rm -rf /home/tester/miracle-agent; start="$(date +%s.%N)"
        timeout 150 podman exec -i --user tester -w /home/tester -e HOME=/home/tester mac bash -ic "$(cat "${line}")" < /dev/null 2>&1 | grep -v 'job control\|ioctl for device' | head -n 6 | sed 's/^/      | /'
        printf '  %s  %s: %.1f s, there now: %s\n' "$1" "${line}" "$(echo "$(date +%s.%N) - ${start}" | bc)" "$(root bash -c 'ls /home/tester/miracle-agent | tr "\n" " "')"
    done
}
boot
echo "== The usual error, with the first line of the steps"; time podman exec -i --user tester -w /home/tester -e HOME=/home/tester mac bash -c 'mkdir -p ~/miracle-agent && curl -fsSL https://codeload.github.com/ | tar -xz' 2>&1 | head -n 5
echo "== Nobody answers questions about names"; try "no answer"
echo "== The address book says no such thing for GitHub's downloads"
root bash -c "echo 'nameserver ${host}' > /etc/resolv.conf; cp /etc/hosts /tmp/hosts; echo '0.0.0.0 codeload.github.com' >> /etc/hosts"; try "blocked"
echo "== All is well"; root bash -c 'cat /tmp/hosts > /etc/hosts'; try "well"
echo "== No network at all"; root bash -c 'for n in $(ls /sys/class/net | grep -v lo); do ip link set "$n" down; done'; try "none"
