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
        timeout 280 podman exec -i --user tester -w /home/tester -e HOME=/home/tester mac bash -ic "$(cat "${line}")" < /dev/null 2>&1 | grep -v 'job control\|ioctl for device' | head -n 6 | sed 's/^/      | /'
        printf '  %s  %s: %.1f s, there now: %s\n' "$1" "${line}" "$(echo "$(date +%s.%N) - ${start}" | bc)" "$(root bash -c 'ls /home/tester/miracle-agent | tr "\n" " "')"
    done
}
boot
root bash -c "echo 'nameserver ${host}' > /etc/resolv.conf"
drop() { root nft -f - <<'NFT'
table inet deaf {
  chain out {
    type filter hook output priority 0; policy accept;
    udp dport 53 drop
    tcp dport 53 drop
  }
}
NFT
}
drop || exit 1
root nft list table inet deaf; root systemctl restart systemd-resolved; sleep 1; root resolvectl dns eth0 "${host}" 168.63.129.16; root resolvectl dns | head -n 3
echo "== Questions about names vanish without an answer"
( time podman exec -i --user tester -w /home/tester mac curl -fsSL https://claude.ai/install.sh ) 2>&1 | grep -v '^$\|user\|sys' | sed 's/^/      claude.ai: /' &
try "vanish"
wait
