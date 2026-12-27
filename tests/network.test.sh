#!/bin/sh
# Actual connect_vpn, cleanup, health and network_signature against a fake kernel.
# No root, real routes, DNS, mounts, or external traffic.
set -eu
cd "$(dirname "$0")/.."
T=$(mktemp -d)
trap 'if [ -f "$T/state/xray.pid" ]; then kill "$(cat "$T/state/xray.pid")" 2>/dev/null || true; fi; rm -rf "$T"' EXIT
export XRAY_VPN_BASE="$T" XRAY_VPN_TEST_SOURCE=1
export XRAY_VPN_PROC="$T/proc" XRAY_VPN_SYS="$T/sys"
export XRAY_VPN_DNS_TARGET="$T/dns" XRAY_VPN_RESOLV="$T/resolv"
export XRAY_VPN_NODE="$T/node"
mkdir -p "$T/bin" "$T/config" "$T/proc/sys/net/ipv6/conf/wlan0" "$T/proc/sys/kernel/random" "$T/sys/class/net/wlan0"
echo boot-a > "$T/proc/sys/kernel/random/boot_id"
echo 0 > "$T/proc/sys/net/ipv6/conf/wlan0/disable_ipv6"
echo 1 > "$T/sys/class/net/wlan0/carrier"
echo 'nameserver 127.0.0.1' > "$T/dns"
ln -s "$T/dns" "$T/resolv"
touch "$T/proc/mounts"
echo 192.168.10.170 > "$T/address"
printf '#!/bin/sh\nif [ "$2" = endpoint ]; then echo "192.168.10.33 443"; else if [ "$2" = runtime ]; then echo "{}" > "$6"; fi; fi\n' > "$T/node"
printf '#!/bin/sh\nif [ "$2" = -test ]; then exit 0; fi\nexec sleep 300\n' > "$T/bin/xray"
chmod 700 "$T/node" "$T/bin/xray"
. ./backend/payload/xray-vpn
# Process identity substituted only in fake kernel.
xray_alive(){ [ -s "$STATE/xray.pid" ] || return 1; P=$(cat "$STATE/xray.pid"); kill -0 "$P" 2>/dev/null; }
ip(){
    case "$*" in
        '-4 route show default') echo 'default via 192.168.10.1 dev wlan0';;
        '-4 addr show dev wlan0') echo "inet $(cat "$T/address")/24";;
        '-4 route get 192.168.10.33') echo '192.168.10.33 dev wlan0';;
        '-4 route get 1.1.1.1'|'-4 route get 8.8.8.8') [ -f "$T/half2" ] && echo 'dev xray0' || echo 'dev wlan0';;
        '-4 route show') [ ! -f "$T/half1" ] || echo '0.0.0.0/1 dev xray0'; [ ! -f "$T/half2" ] || echo '128.0.0.0/1 dev xray0'; return 0;;
        '-4 route add 0.0.0.0/1 dev xray0') touch "$T/half1";;
        '-4 route add 128.0.0.0/1 dev xray0') [ ! -f "$T/fail-route" ] || return 1; touch "$T/half2";;
        '-4 route del 0.0.0.0/1 dev xray0') rm -f "$T/half1";;
        '-4 route del 128.0.0.0/1 dev xray0') rm -f "$T/half2";;
        '-6 route show default') :;;
        'link show xray0') xray_alive;;
        *) echo "Unexpected ip $*" >&2; return 1;;
    esac
}
mount(){
    [ ! -f "$T/fail-mount" ] || return 1
    cp "$T/dns" "$T/dns-old"; cp "$3" "$4"
    printf 'fake %s ext4 rw 0 0\n' "$4" > "$PROC/mounts"
}
umount(){
    [ ! -f "$T/fail-unmount" ] || return 1
    cp "$T/dns-old" "$T/dns"; : > "$PROC/mounts"
}
curl(){ [ ! -f "$T/fail-health" ]; }
sleep(){ command sleep 0.04; }
boot_state
connect_vpn
[ "$(cat "$STATE/status")" = CONNECTED ]
grep -q '"state":"CONNECTED"' "$STATE/status.json"
[ -f "$T/half1" ] && [ -f "$T/half2" ] && dns_mounted
[ "$(cat "$IPV6")" = 1 ]
local_health
echo 192.168.10.171 > "$T/address"
[ "$(network_signature)" != "$SIGNATURE" ]
touch "$T/fail-unmount"
if cleanup; then echo 'Expected unmount failure' >&2; exit 1; fi
[ "$(cat "$STATE/status")" = DEGRADED ] && [ -f "$STATE/dns-owned" ]
rm "$T/fail-unmount"
cleanup
assert_direct(){
    [ "$(cat "$STATE/status")" = DIRECT ]
    [ ! -f "$T/half1" ] && [ ! -f "$T/half2" ]
    [ ! -f "$STATE/dns-owned" ] && [ ! -f "$STATE/routes-owned" ]
    [ ! -f "$STATE/xray.pid" ]
    [ "$(cat "$T/proc/sys/net/ipv6/conf/wlan0/disable_ipv6")" = 0 ]
    grep -q '^nameserver 127.0.0.1$' "$T/dns"
}
assert_direct
for fault in fail-route fail-mount fail-health; do
    touch "$T/$fault"
    if connect_vpn; then echo "Expected failure $fault" >&2; exit 1; fi
    cleanup
    assert_direct
    rm "$T/$fault"
done
# Stale ownership markers from a previous boot must not affect a fresh network.
touch "$STATE/routes-owned" "$STATE/dns-owned" "$STATE/ipv6.previous" "$STATE/server-route.owned"
echo boot-b > "$PROC/sys/kernel/random/boot_id"
boot_state
for marker in routes-owned dns-owned ipv6.previous server-route.owned; do [ ! -e "$STATE/$marker" ]; done
# Real supervisor reconnects on a changed Wi-Fi address and restores on stop.
(
    touch "$STATE/enabled"
    sleep(){
        if [ "$1" = 3 ] && [ "$(cat "$STATE/status")" = CONNECTED ]; then
            if [ ! -f "$T/changed" ]; then
                touch "$T/changed"; echo 192.168.10.172 > "$T/address"
            else
                rm -f "$STATE/enabled"
            fi
        fi
        command sleep 0.04
    }
    supervisor
)
assert_direct
grep -q 'Network changed' "$LOG/watchdog.log"
[ "$(grep -c 'VPN connected successfully' "$LOG/watchdog.log")" -ge 3 ]
echo 'PASS: real connect/cleanup functions, TUN halves, DNS, IPv6, network signature, partial failures, retry cleanup and boot markers (mock kernel)'
