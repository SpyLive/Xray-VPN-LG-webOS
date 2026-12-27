#!/bin/bash
set -euo pipefail
catalog=$(realpath "${1:?repo.json}")
tag=v$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["packages"][0]["manifest"]["version"])' "$catalog")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
export TEST_DIR="$work" TEST_TAG="$tag"
cp "$catalog" "$work/current"
cat > "$work/bin/gh" <<'STUB'
#!/bin/bash
set -eu
case "$*" in
    *releases/latest*) echo "$TEST_TAG" ;;
    *'contents/repo.json?ref=main'*)
        python3 -c 'import os,json,base64; p=os.environ["TEST_DIR"]; print(json.dumps({"encoding":"base64","sha":"oldsha","content":base64.b64encode(open(p+"/current","rb").read()).decode()}))' ;;
    *'-X PUT'*)
        python3 - "${!#}" <<'PY'
import os,json,base64,sys
p=os.environ['TEST_DIR']; obj=json.load(open(sys.argv[1]))
assert obj['branch']=='main' and obj['sha']=='oldsha'
open(p+'/current','wb').write(base64.b64decode(obj['content']))
open(p+'/updated','a').write('PUT\n')
PY
        ;;
    *) exit 1 ;;
esac
STUB
cat > "$work/bin/curl" <<'STUB'
#!/bin/bash
set -eu
while [[ $# -gt 0 ]]; do
    case "$1" in
      -D) headers=$2; shift ;;
      -o) output=$2; shift ;;
      https://*) url=$1 ;;
    esac
    shift
done
[[ "$url" == https://raw.githubusercontent.com/SpyLive/Xray-VPN-LG-webOS/main/repo.json ]]
printf 'HTTP/2 200\r\n' > "$headers"
if [[ "${TEST_CORS:-1}" == 1 ]]; then printf 'access-control-allow-origin: *\r\n' >> "$headers"; fi
cp "$TEST_DIR/current" "$output"
printf 200
STUB
printf '#!/bin/sh\nexit 0\n' > "$work/bin/sleep"
chmod +x "$work/bin/"*
export PATH="$work/bin:$PATH"
bash scripts/sync-main-catalog.sh "$tag" "$catalog"
[[ ! -e "$work/updated" ]]
printf '\n' >> "$work/current"
bash scripts/sync-main-catalog.sh "$tag" "$catalog"
cmp "$catalog" "$work/current"
[[ "$(wc -l < "$work/updated")" == 1 ]]
if TEST_CORS=0 bash scripts/sync-main-catalog.sh "$tag" "$catalog" >"$work/no-cors.log" 2>&1; then
    echo 'Missing CORS accepted' >&2; exit 1
fi
python3 - "$work/current" <<'PY'
import json,sys
p=sys.argv[1]; data=json.load(open(p))
data['packages'][0]['manifest']['version']='9999.0.0'
with open(p,'w') as f: json.dump(data,f)
PY
if bash scripts/sync-main-catalog.sh "$tag" "$catalog" >"$work/downgrade.log" 2>&1; then
    echo 'Downgrade accepted' >&2; exit 1
fi
[[ "$(wc -l < "$work/updated")" == 1 ]]
echo 'PASS: idempotent sync, CAS update, CORS and downgrade checks'
