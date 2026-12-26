#!/bin/sh
set -eu
D=$(mktemp -d)
P=
trap 'if [ -n "$P" ]; then kill "$P" 2>/dev/null || true; fi; rm -rf "$D"' EXIT
cd "$(dirname "$0")/.."
mkdir "$D/www"
cp app/index.html "$D/www/"
printf '#!/bin/sh\ncat >/dev/null\nprintf "{\\"state\\":\\"CONNECTED\\"}"\n' > "$D/control"
chmod 700 "$D/control"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1 -keyout "$D/tls.key" -out "$D/tls.crt" >/dev/null 2>&1
TOKEN=0123456789abcdef0123456789abcdef
node -e 'console.log(JSON.stringify({ip:"127.0.0.1",wan:"lo",token:process.argv[1],expires:Date.now()+60000}))' "$TOKEN" > "$D/panel-auth.json"
# Adapt only test path and network watcher (not available on this host).
sed "s|/media/developer/xray-vpn/ui|$D|g;s|setInterval(function(){var r=cp.spawnSync.*|setTimeout(function(){server.close();process.exit(0);},60000);|" backend/panel.js > "$D/panel.js"
node "$D/panel.js" > "$D/log" 2>&1 & P=$!
sleep 1
URL=https://127.0.0.1:8766
req(){ curl -sS --cacert "$D/tls.crt" -o "$D/out" -w '%{http_code}' "$@"; }
[ "$(req "$URL/")" = 200 ]
[ "$(req -H 'Content-Type: application/json' -d '{"action":"status"}' "$URL/api")" = 401 ]
[ "$(req -H 'Content-Type: application/json' -H "X-Xray-Token: $TOKEN" -H 'Origin: https://example.org' -d '{"action":"status"}' "$URL/api")" = 403 ]
[ "$(req -H 'Content-Type: application/json' -H "X-Xray-Token: $TOKEN" -d '{"action":"shell"}' "$URL/api")" = 400 ]
[ "$(req -H 'Content-Type: application/json' -H "X-Xray-Token: $TOKEN" -d '{"action":"status"}' "$URL/api")" = 200 ]
grep -q CONNECTED "$D/out"
echo 'PASS: TLS trusted test certificate, token, Origin, action whitelist, mocked controller'
