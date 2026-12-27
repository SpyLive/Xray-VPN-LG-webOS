#!/bin/sh
set -eu
umask 077
# Fixed marker: diagnostic only, never contains device data.
printf "XRAY_SETUP_BEGIN\n"
B=${XRAY_VPN_BASE:-/media/developer/xray-vpn}
APP=${XRAY_VPN_APP:-/media/developer/apps/usr/palm/applications/org.xrayvpn.lg}
D="$B/ui"
HOOK_DIR=${XRAY_VPN_HOOK_DIR:-/var/lib/webosbrew/init.d}
NODE=${XRAY_VPN_NODE:-/usr/bin/node}
TUN_DEVICE=${XRAY_VPN_TUN_DEVICE:-/dev/net/tun}
# Publish fixed phase identifiers for the launcher, never configuration or keys.
INSTALL_STAGE=root
setup_exit(){
    RC=$?
    if [ "$RC" != 0 ]; then printf 'XRAY_SETUP_ERROR:%s\n' "$INSTALL_STAGE"; fi
    exit "$RC"
}
trap setup_exit EXIT
[ "$(id -u)" = 0 ] || { echo 'Root required'; exit 1; }
INSTALL_STAGE=requirements
[ -x "$NODE" ] && [ -x /usr/bin/flock ] || { echo 'Node/flock required'; exit 1; }
INSTALL_STAGE=manifest
VERSION=$("$NODE" -e 'var v=require(process.argv[1]).version;if(!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(v))process.exit(1);console.log(v)' "$APP/appinfo.json")
INSTALL_STAGE=tun
[ -c "$TUN_DEVICE" ] || { echo 'TUN unavailable'; exit 1; }
INSTALL_STAGE=directories
[ ! -L "$B" ] && [ ! -L "$D" ] || exit 1
mkdir -p "$B/bin" "$B/config" "$B/state" "$B/log" "$D/profiles" "$D/www"
chmod 700 "$B" "$B/config" "$B/state" "$D" "$D/profiles" "$D/www"
# Generate a per-device capability; never package or overwrite it on update.
ensure_api(){
    INSTALL_STAGE=api
    [ ! -L "$D/local-token" ] || exit 1
    if [ ! -s "$D/local-token" ]; then
        "$NODE" -e 'var f=require("fs"),c=require("crypto"),p=process.argv[1];f.writeFileSync(p+".new",c.randomBytes(32).toString("hex")+"\n",{mode:384});f.renameSync(p+".new",p);' "$D/local-token"
    fi
    chmod 600 "$D/local-token"
    mkdir -p "$HOOK_DIR"
    printf '#!/bin/sh\n%s start\n' "$D/local-service" > "$HOOK_DIR"/96-xray-vpn-api.new
    chmod 755 "$HOOK_DIR"/96-xray-vpn-api.new
    mv "$HOOK_DIR"/96-xray-vpn-api.new "$HOOK_DIR"/96-xray-vpn-api
    "$D/local-service" start 7>&- 8>&-
}
# One update per installed release. Do not restart the tunnel on every launch.
INSTALL_STAGE=lock
exec 8>"$D/install.lock"
/usr/bin/flock -w 60 8
if [ "$(cat "$D/release" 2>/dev/null)" = "$VERSION" ] && [ -x "$B/bin/xray" ] && [ -x "$D/control" ] && [ -x "$D/local-service" ] && [ -s "$D/local-api.js" ]; then ensure_api; echo UI_READY; exit 0; fi
INSTALL_STAGE=core
if [ ! -x "$B/bin/xray" ]; then
    [ -s "$APP/backend/payload/xray" ] || { echo 'Missing ARMv7 Xray 26.10.21; install full package or supply existing binary'; exit 1; }
    echo "8a61913315449f3eca8ba0e8e7e4a3c36d764f42f8b7ebd62df7ea60de6d5d05  $APP/backend/payload/xray" | sha256sum -c - >/dev/null || { echo "Core checksum mismatch"; exit 1; }
    cp "$APP/backend/payload/xray" "$B/bin/xray.new"
    chmod 700 "$B/bin/xray.new"
    "$B/bin/xray.new" version | grep -q 'Xray 26\.10\.21 ' || { rm -f "$B/bin/xray.new"; exit 1; }
    mv "$B/bin/xray.new" "$B/bin/xray"
fi
"$B/bin/xray" version | grep -q 'Xray 26\.10\.21 ' || { echo 'Xray 26.10.21 required'; exit 1; }
INSTALL_STAGE=lock
/usr/bin/flock -o -w 2 "$D/control.lock" /bin/true
INSTALL_STAGE=config
sh -n "$APP/backend/payload/xray-vpn"
if [ -s "$B/config/client.json" ]; then
    "$B/bin/xray" run -test -c "$B/config/client.json" > "$D/install.log" 2>&1 || { echo 'Existing config validation failed'; exit 1; }
    chmod 600 "$B/config/client.json"
    if [ ! -e "$D/profiles/original.json" ]; then
        "$NODE" -e 'var f=require("fs"),b=process.argv[1];var c=JSON.parse(f.readFileSync(b+"/config/client.json","utf8"));f.writeFileSync(b+"/ui/profiles/original.json",JSON.stringify({name:"Original",config:c}),{mode:384});f.writeFileSync(b+"/ui/active","original",{mode:384});' "$B"
    fi
fi
# Stage and validate all replaceable code before stopping any service.
INSTALL_STAGE=stage
FILES="controller.js model.js panel.js runtime.js status.js storage.js http-common.js control local-api.js local-service QR-LICENSE.txt QRCode www"
TX=$(mktemp -d "$B/.upgrade.XXXXXX")
mkdir "$TX/new" "$TX/old"
WAS=0
KEEP=0
API_STOPPED=0
VPN_STOPPED=0
SWAPPED=0
COMMITTED=0
HAD_HOOK=0
API_HOOK="$HOOK_DIR/96-xray-vpn-api"
VPN_HOOK="$HOOK_DIR/95-xray-vpn"
HAD_VPN_HOOK=0
rollback(){
    RC=$?
    if [ "$RC" != 0 ]; then printf 'XRAY_SETUP_ERROR:%s\n' "$INSTALL_STAGE"; fi
    trap - EXIT INT TERM HUP
    set +e
    if [ "$COMMITTED" = 0 ]; then
        FAILED=0
        if [ "$SWAPPED" = 1 ]; then
            # Stop any new API/VPN instance before restoring code.
            if [ -x "$D/local-service" ]; then "$D/local-service" stop || FAILED=1; fi
            if [ "$VPN_STOPPED" = 1 ] && [ -x "$B/bin/xray-vpn" ]; then "$B/bin/xray-vpn" stop >/dev/null || FAILED=1; fi
            for f in $FILES release; do
                rm -rf "$D/$f" || FAILED=1
                if [ -e "$TX/old/$f" ]; then cp -pR "$TX/old/$f" "$D/$f" || FAILED=1; fi
            done
            if [ "$KEEP" = 0 ]; then
                rm -f "$B/bin/xray-vpn" || FAILED=1
                if [ -e "$TX/old/service" ]; then cp -p "$TX/old/service" "$B/bin/xray-vpn" || FAILED=1; fi
            fi
            if [ "$HAD_VPN_HOOK" = 1 ]; then cp -p "$TX/old/vpn-hook" "$VPN_HOOK" || FAILED=1; fi
            if [ "$HAD_HOOK" = 1 ]; then cp -p "$TX/old/api-hook" "$API_HOOK" || FAILED=1
            else rm -f "$API_HOOK" || FAILED=1; fi
        fi
        if [ "$VPN_STOPPED" = 1 ] && [ "$WAS" = 1 ] && [ -x "$B/bin/xray-vpn" ]; then
            "$B/bin/xray-vpn" start 7>&- 8>&- >/dev/null || FAILED=1
        fi
        if [ "$API_STOPPED" = 1 ] && [ -x "$D/local-service" ]; then "$D/local-service" start 7>&- 8>&- || FAILED=1; fi
        if [ "$FAILED" = 1 ]; then echo "Upgrade rollback incomplete; backup: $TX" >&2; exit 1; fi
    fi
    rm -rf "$TX"
    exit "$RC"
}
trap rollback EXIT
trap 'exit 1' INT TERM HUP
for f in controller.js model.js panel.js runtime.js status.js storage.js http-common.js control local-api.js local-service QR-LICENSE.txt; do
    cp "$APP/backend/$f" "$TX/new/$f"
    chmod 600 "$TX/new/$f"
done
cp -R "$APP/backend/QRCode" "$TX/new/QRCode"
chmod 600 "$TX/new/QRCode/"*.js
mkdir "$TX/new/www"
for f in index.html style.css ui.js icon.png; do cp "$APP/$f" "$TX/new/www/$f"; chmod 600 "$TX/new/www/$f"; done
chmod 700 "$TX/new/control" "$TX/new/local-service"
cp "$APP/backend/payload/xray-vpn" "$TX/new/service"
chmod 700 "$TX/new/service"
printf '%s\n' "$VERSION" > "$TX/new/release"
# Stop the old API before taking the shared controller lock.
INSTALL_STAGE=upgrade
if [ -x "$D/local-service" ]; then API_STOPPED=1; "$D/local-service" stop; fi
if [ -x "$D/control" ]; then "$D/control" panel-stop >/dev/null 2>&1 || true; fi
exec 7>"$D/control.lock"
/usr/bin/flock -w 60 7
if cmp -s "$TX/new/service" "$B/bin/xray-vpn"; then KEEP=1; fi
[ ! -f "$B/state/enabled" ] || WAS=1
for f in $FILES release; do
    if [ -e "$D/$f" ]; then cp -pR "$D/$f" "$TX/old/$f"; fi
done
if [ -e "$B/bin/xray-vpn" ]; then cp -p "$B/bin/xray-vpn" "$TX/old/service"; fi
if [ -x "$VPN_HOOK" ]; then cp -p "$VPN_HOOK" "$TX/old/vpn-hook"; HAD_VPN_HOOK=1; fi
if [ -e "$API_HOOK" ]; then cp -p "$API_HOOK" "$TX/old/api-hook"; HAD_HOOK=1; fi
if [ "$KEEP" = 0 ] && [ -x "$B/bin/xray-vpn" ]; then
    VPN_STOPPED=1
    "$B/bin/xray-vpn" stop >/dev/null || { echo 'Old service failed to stop'; exit 1; }
fi
SWAPPED=1
for f in $FILES; do
    rm -rf "$D/$f"
    mv "$TX/new/$f" "$D/$f"
done
if [ "$KEEP" = 0 ]; then
    mv "$TX/new/service" "$B/bin/xray-vpn"
    if [ "$HAD_VPN_HOOK" = 1 ]; then
        printf '#!/bin/sh\n%s boot\n' "$B/bin/xray-vpn" > "$VPN_HOOK.new"
        chmod 755 "$VPN_HOOK.new"
        mv "$VPN_HOOK.new" "$VPN_HOOK"
    fi
fi
if [ "$KEEP" = 0 ] && [ "$WAS" = 1 ]; then
    "$B/bin/xray-vpn" start 7>&- 8>&- >/dev/null
fi
mv "$TX/new/release" "$D/release"
ensure_api
COMMITTED=1
echo UI_READY
