#!/bin/sh
# Exercise the real supervisory loop with unavailable endpoint and mock cleanup.
set -eu
cd "$(dirname "$0")/.."
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
# Source the real functions with an isolated state directory.
(
    export XRAY_VPN_BASE="$T" XRAY_VPN_TEST_SOURCE=1
    . ./backend/payload/xray-vpn
    touch "$STATE/enabled"
    # Oversized logs represent retained previous attempts.
    dd if=/dev/zero of="$LOG/watchdog.log" bs=1024 count=2300 2>/dev/null
    dd if=/dev/zero of="$LOG/console.log" bs=1024 count=2300 2>/dev/null
    NODE=/bin/true
    cleanup(){ return 0; }
    connect_vpn(){
        # Initial cleanup/rotation must already have happened.
        [ "$(stat -c %s "$LOG/watchdog.log")" -lt 300000 ] || exit 91
        dd if=/dev/zero of="$LOG/console.log" bs=1024 count=2300 2>/dev/null
        rm -f "$STATE/enabled"
        return 1
    }
    supervisor
)
[ "$(stat -c %s "$T/log/console.log")" -lt 300000 ]
[ "$(stat -c %s "$T/log/watchdog.log")" -lt 300000 ]
echo 'PASS: real retry loop trims logs before and after a failed connection (mock network)'
