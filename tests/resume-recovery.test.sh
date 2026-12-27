#!/bin/sh
# Boot policy, supervisor recovery and wake handling against isolated fixtures.
set -eu
cd "$(dirname "$0")/.."
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
(
    export XRAY_VPN_BASE="$T" XRAY_VPN_TEST_SOURCE=1
    export XRAY_VPN_PROC="$T/proc" XRAY_VPN_HOOK="$T/hook"
    mkdir -p "$T/proc/sys/kernel/random" "$T/bin" "$T/config"
    printf boot-a > "$T/proc/sys/kernel/random/boot_id"
    printf '{}' > "$T/config/client.json"
    . ./backend/payload/xray-vpn
    # Stub only the launched child; real ensure and flock code runs.
    cat > "$SELF" <<'STUB'
#!/bin/sh
echo "$1" >> "$XRAY_VPN_BASE/launches"
STUB
    chmod 700 "$SELF"
    touch "$HOOK"; chmod 700 "$HOOK"
    echo boot-a > "$STATE/boot.id"
    ensure_service # Migration must not turn a manually disabled VPN on.
    [ ! -f "$STATE/enabled" ] && [ ! -f "$T/launches" ]
    # Same boot / standby preserves manual stop despite configured autostart.
    ensure_service
    [ ! -f "$STATE/enabled" ]
    echo boot-b > "$PROC/sys/kernel/random/boot_id"
    ensure_service
    for i in 1 2 3 4 5; do [ ! -s "$T/launches" ] || break; sleep 0.1; done
    [ -f "$STATE/enabled" ] && [ "$(cat "$T/launches")" = supervisor ]
    # A running supervisor is not duplicated; recycled PID is not accepted.
    mkdir "$PROC/42"
    echo 42 > "$STATE/supervisor.pid"
    printf '/bin/sh\000%s\000supervisor\000' "$SELF" > "$PROC/42/cmdline"
    ensure_service
    [ "$(wc -l < "$T/launches")" -eq 1 ]
    printf '/bin/sh\000unrelated\000supervisor\000' > "$PROC/42/cmdline"
    (
        exec 8>"$STATE/supervisor.lock"; flock -n 8
        ensure_service
    )
    [ "$(wc -l < "$T/launches")" -eq 1 ]
    ensure_service
    for i in 1 2 3 4 5; do [ "$(wc -l < "$T/launches")" -eq 2 ] && break; sleep 0.1; done
    [ "$(wc -l < "$T/launches")" -eq 2 ]
    cleanup(){ return 0; }
    stop_service
    ensure_service
    [ ! -f "$STATE/enabled" ] && [ "$(wc -l < "$T/launches")" -eq 2 ]
    rm "$HOOK"
    touch "$STATE/enabled"
    echo boot-c > "$PROC/sys/kernel/random/boot_id"
    ensure_service
    [ ! -f "$STATE/enabled" ]
    [ "$(cat "$STATE/status")" = DIRECT ]
    [ "$(wc -l < "$T/launches")" -eq 2 ]
    wake_gap 100 120
    wake_gap 120 100
    if wake_gap 100 103; then exit 1; fi
)
# Source real supervisor. Mock network, clock and sleep, never touch host routes.
for scenario in healthy unhealthy; do
    (
        export XRAY_VPN_BASE="$T/$scenario" XRAY_VPN_TEST_SOURCE=1 XRAY_VPN_NODE=/bin/true
        export XRAY_VPN_PROC="$T/proc"
        . ./backend/payload/xray-vpn
        touch "$STATE/enabled"
        echo 100 > "$STATE/clock"
        cleanup(){ set_state DIRECT; }
        network_signature(){ echo stable; }
        xray_alive(){ return 0; }
        notify_state(){ :; }
        refresh_public(){ :; }
        connect_vpn(){
            SIGNATURE=stable; set_state CONNECTED
            echo attempt >> "$STATE/attempts"
            if [ "$(wc -l < "$STATE/attempts")" -ge 2 ]; then rm -f "$STATE/enabled"; fi
        }
        date(){ if [ "$1" = +%s ]; then cat "$STATE/clock"; else command date "$@"; fi; }
        sleep(){
            if [ "$1" = 3 ]; then
                if [ -f "$STATE/woken" ]; then rm -f "$STATE/enabled"
                else echo 140 > "$STATE/clock"; touch "$STATE/woken"; fi
            fi
        }
        health(){ echo probe >> "$STATE/probes"; [ "$scenario" = healthy ]; }
        supervisor
    )
    [ "$(wc -l < "$T/$scenario/state/probes")" -eq 1 ]
    grep -q 'immediate health check' "$T/$scenario/log/watchdog.log"
    if [ "$scenario" = healthy ]; then
        [ "$(wc -l < "$T/$scenario/state/attempts")" -eq 1 ]
    else
        [ "$(wc -l < "$T/$scenario/state/attempts")" -eq 2 ]
        grep -q 'Resume health failed' "$T/$scenario/log/watchdog.log"
    fi
done
echo 'PASS: cold boot policy, manual stop, supervisor recovery/deduplication and immediate resume health (mock TV)'
