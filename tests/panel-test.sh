#!/bin/sh
set -eu
D=$(mktemp -d)
P=
trap 'if [ -n "$P" ]; then kill "$P" 2>/dev/null || true; fi; rm -rf "$D"' EXIT
cd "$(dirname "$0")/.."
U="$D/ui"
mkdir -p "$U/www"
cp app/index.html "$U/www/"
printf '#!/bin/sh\ncat >/dev/null\nif [ "$1" = restart ]; then sleep 2; fi\nprintf "{\\"state\\":\\"CONNECTED\\"}"\n' > "$U/control"
chmod 700 "$U/control"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1 -keyout "$U/tls.key" -out "$U/tls.crt" >/dev/null 2>&1
TOKEN=0123456789abcdef0123456789abcdef
node -e 'console.log(JSON.stringify({ip:"127.0.0.1",wan:"lo",token:process.argv[1],expires:Date.now()+60000}))' "$TOKEN" > "$U/panel-auth.json"
# Real HTTPS, no source substitutions. Simulate the interface address via a test executable.
cp backend/panel.js backend/http-common.js backend/status.js "$U/"
node -p "require('./app/appinfo.json').version" > "$U/release"
printf '#!/bin/sh\necho "inet 127.0.0.1/8"\n' > "$U/ip"
chmod 700 "$U/ip"
node -e 'var f=require("fs"),p=process.argv[1],j=JSON.parse(f.readFileSync(p));j.ipcmd=process.argv[2];f.writeFileSync(p,JSON.stringify(j))' "$U/panel-auth.json" "$U/ip"
XRAY_VPN_UI="$U" XRAY_VPN_REQUEST_TIMEOUT=200 node "$U/panel.js" > "$U/log" 2>&1 & P=$!
sleep 1
URL=https://127.0.0.1:8766
req(){ curl -sS --cacert "$U/tls.crt" -o "$U/out" -w '%{http_code}' "$@"; }
[ "$(req "$URL/")" = 200 ]
[ "$(req -H 'Content-Type: application/json' -d '{"action":"status"}' "$URL/api")" = 401 ]
[ "$(req -H 'Content-Type: application/json' -H "X-Xray-Token: $TOKEN" -H 'Origin: https://example.org' -d '{"action":"status"}' "$URL/api")" = 403 ]
[ "$(req -H 'Content-Type: application/json' -H "X-Xray-Token: $TOKEN" -d '{"action":"shell"}' "$URL/api")" = 400 ]
[ "$(req -H 'Content-Type: application/json' -H "X-Xray-Token: $TOKEN" -d '{"action":"status"}' "$URL/api")" = 200 ]
grep -q DIRECT "$U/out"
[ "$(req "$URL/style.css")" = 404 ]
[ "$(req "$URL/")" = 200 ]
[ "$(req -H 'Content-Type: application/json' -H "X-Xray-Token: $TOKEN" -d '{"action":"restart"}' "$URL/api")" = 504 ]
[ "$(req -H 'Content-Type: application/json' -H "X-Xray-Token: $TOKEN" -d '{"action":"stop"}' "$URL/api")" = 409 ]
[ "$(req -H 'Content-Type: application/json' -H "X-Xray-Token: $TOKEN" -d '{"action":"status"}' "$URL/api")" = 200 ]
grep -q '"busy":true' "$U/out"
sleep 3
[ "$(req -H 'Content-Type: application/json' -H "X-Xray-Token: $TOKEN" -d '{"action":"status"}' "$URL/api")" = 200 ]
echo 'PASS: TLS trusted test certificate, token, Origin, action whitelist, mocked controller'
