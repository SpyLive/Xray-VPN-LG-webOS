#!/bin/sh
set -eu
umask 077
B=/media/developer/xray-vpn
APP=/media/developer/apps/usr/palm/applications/org.xrayvpn.lg
D="$B/ui"
[ "$(id -u)" = 0 ] || { echo 'Root required'; exit 1; }
[ -x /usr/bin/node ] && [ -x /usr/bin/flock ] || { echo 'Node/flock required'; exit 1; }
[ -c /dev/net/tun ] || { echo 'TUN unavailable'; exit 1; }
[ ! -L "$B" ] && [ ! -L "$D" ] || exit 1
mkdir -p "$B/bin" "$B/config" "$B/state" "$B/log" "$D/profiles" "$D/www"
chmod 700 "$B" "$B/config" "$B/state" "$D" "$D/profiles" "$D/www"
# Generate a per-device capability; never package or overwrite it on update.
ensure_api(){
    [ ! -L "$D/local-token" ] || exit 1
    if [ ! -s "$D/local-token" ]; then
        /usr/bin/node -e 'var f=require("fs"),c=require("crypto"),p=process.argv[1];f.writeFileSync(p+".new",c.randomBytes(32).toString("hex")+"\n",{mode:384});f.renameSync(p+".new",p);' "$D/local-token"
    fi
    chmod 600 "$D/local-token"
    mkdir -p /var/lib/webosbrew/init.d
    printf '#!/bin/sh\n%s start\n' "$D/local-service" > /var/lib/webosbrew/init.d/96-xray-vpn-api.new
    chmod 755 /var/lib/webosbrew/init.d/96-xray-vpn-api.new
    mv /var/lib/webosbrew/init.d/96-xray-vpn-api.new /var/lib/webosbrew/init.d/96-xray-vpn-api
    "$D/local-service" start 7>&- 8>&-
}
# One update per installed release. Do not restart the tunnel on every launch.
exec 8>"$D/install.lock"
/usr/bin/flock -w 60 8
if [ "$(cat "$D/release" 2>/dev/null)" = 1.1.1 ] && [ -x "$B/bin/xray" ] && [ -x "$D/control" ] && [ -x "$D/local-service" ] && [ -s "$D/local-api.js" ]; then ensure_api; echo UI_READY; exit 0; fi
if [ ! -x "$B/bin/xray" ]; then
    [ -s "$APP/backend/payload/xray" ] || { echo 'Missing ARMv7 Xray 26.10.21; install full package or supply existing binary'; exit 1; }
    echo "8a61913315449f3eca8ba0e8e7e4a3c36d764f42f8b7ebd62df7ea60de6d5d05  $APP/backend/payload/xray" | sha256sum -c - >/dev/null || { echo "Core checksum mismatch"; exit 1; }
    cp "$APP/backend/payload/xray" "$B/bin/xray.new"
    chmod 700 "$B/bin/xray.new"
    "$B/bin/xray.new" version | grep -q 'Xray 26\.10\.21 ' || { rm -f "$B/bin/xray.new"; exit 1; }
    mv "$B/bin/xray.new" "$B/bin/xray"
fi
"$B/bin/xray" version | grep -q 'Xray 26\.10\.21 ' || { echo 'Xray 26.10.21 required'; exit 1; }
/usr/bin/flock -o -w 2 "$D/control.lock" /bin/true
sh -n "$APP/backend/payload/xray-vpn"
if [ -s "$B/config/client.json" ]; then
    "$B/bin/xray" run -test -c "$B/config/client.json" > "$D/install.log" 2>&1 || { echo 'Existing config validation failed'; exit 1; }
    chmod 600 "$B/config/client.json"
    if [ ! -e "$D/profiles/original.json" ]; then
        /usr/bin/node -e 'var f=require("fs"),b=process.argv[1];var c=JSON.parse(f.readFileSync(b+"/config/client.json","utf8"));f.writeFileSync(b+"/ui/profiles/original.json",JSON.stringify({name:"Original",config:c}),{mode:384});f.writeFileSync(b+"/ui/active","original",{mode:384});' "$B"
    fi
fi
# Stop old API supervisor before replacing its code, then serialize against profile operations.
if [ -x "$D/local-service" ]; then "$D/local-service" stop; fi
if [ -x "$D/control" ]; then "$D/control" panel-stop >/dev/null 2>&1 || true; fi
exec 7>"$D/control.lock"
/usr/bin/flock -w 60 7
WAS=0
KEEP=0
if { [ "$(cat "$D/release" 2>/dev/null)" = 1.0.2 ] || [ "$(cat "$D/release" 2>/dev/null)" = 1.0.3 ] || [ "$(cat "$D/release" 2>/dev/null)" = 1.0.4 ] || [ "$(cat "$D/release" 2>/dev/null)" = 1.1.0 ] || [ "$(cat "$D/release" 2>/dev/null)" = 1.1.1 ]; } && cmp -s "$APP/backend/payload/xray-vpn" "$B/bin/xray-vpn"; then KEEP=1; fi
[ ! -f "$B/state/enabled" ] || WAS=1
if [ "$KEEP" = 0 ] && [ -x "$B/bin/xray-vpn" ]; then
    [ -e "$B/bin/xray-vpn.pre-1.2.0" ] || cp -p "$B/bin/xray-vpn" "$B/bin/xray-vpn.pre-1.2.0"
    "$B/bin/xray-vpn" stop >/dev/null || { echo 'Old service failed to stop'; exit 1; }
fi
for f in controller.js model.js panel.js runtime.js control local-api.js local-service QR-LICENSE.txt; do
    cp "$APP/backend/$f" "$D/$f.new"
    chmod 600 "$D/$f.new"
    mv "$D/$f.new" "$D/$f"
done
mkdir -p "$D/QRCode"
cp "$APP/backend/QRCode/"*.js "$D/QRCode/"
chmod 600 "$D/QRCode/"*.js
chmod 700 "$D/control" "$D/local-service"
for f in index.html style.css ui.js icon.png; do cp "$APP/$f" "$D/www/$f"; chmod 600 "$D/www/$f"; done
if [ "$KEEP" = 0 ]; then
    cp "$APP/backend/payload/xray-vpn" "$B/bin/xray-vpn.new"
    chmod 700 "$B/bin/xray-vpn.new"
    mv "$B/bin/xray-vpn.new" "$B/bin/xray-vpn"
fi
# Preserve prior autostart hook and enabled state. Fresh installation remains off until profile selection.
if [ "$KEEP" = 0 ] && [ "$WAS" = 1 ]; then
    "$B/bin/xray-vpn" start 7>&- 8>&- >/dev/null
fi
ensure_api
printf '%s\n' 1.1.1 > "$D/release"
echo UI_READY
