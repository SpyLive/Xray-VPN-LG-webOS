#!/bin/bash
# Called only from the serialized trusted release job, after public verification.
set -euo pipefail
repo=SpyLive/Xray-VPN-LG-webOS
tag="${1:?expected Latest tag}"
catalog="${2:?verified release catalog}"
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ "$(gh api "repos/$repo/releases/latest" --jq .tag_name)" == "$tag" ]]
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# The initial repo.json is committed in main. Read its current SHA for CAS.
gh api "repos/$repo/contents/repo.json?ref=main" > "$work/current.json"
python3 - "$catalog" "$tag" "$work" <<'PY'
import base64,json,pathlib,re,sys
source=pathlib.Path(sys.argv[1]).read_bytes()
tag=sys.argv[2]
work=pathlib.Path(sys.argv[3])
old=json.loads((work/'current.json').read_text())
assert old['encoding']=='base64'
previous=base64.b64decode(old['content'],validate=False)
def version(data):
    v=json.loads(data)['packages'][0]['manifest']['version']
    assert re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+',v)
    return tuple(map(int,v.split('.')))
assert version(source)==tuple(map(int,tag[1:].split('.')))
assert version(previous)<=version(source), 'Refusing to downgrade main catalog'
if previous != source:
    payload={'message':'Sync Homebrew catalog to '+tag,
             'branch':'main','sha':old['sha'],
             'content':base64.b64encode(source).decode('ascii')}
    (work/'update.json').write_text(json.dumps(payload))
PY
if [[ -f "$work/update.json" ]]; then
    [[ "$(gh api "repos/$repo/releases/latest" --jq .tag_name)" == "$tag" ]]
    gh api -X PUT "repos/$repo/contents/repo.json" --input "$work/update.json" >/dev/null
fi
# Check the actual Homebrew URL, no token, no redirect, wildcard CORS and exact bytes.
url="https://raw.githubusercontent.com/$repo/main/repo.json"
for attempt in {1..12}; do
    if curl -fsS --connect-timeout 15 --max-time 30 --proto '=https' \
        -H 'Origin: null' -H 'Cache-Control: no-cache' -D "$work/headers" \
        -o "$work/live.json" -w '%{http_code}' "$url" > "$work/code" &&
        [[ "$(cat "$work/code")" == 200 ]] &&
        tr -d '\r' < "$work/headers" | grep -Fixq 'access-control-allow-origin: *' &&
        cmp -s "$catalog" "$work/live.json"; then
        echo "PASS: public main catalog matches $tag, HTTP 200, CORS wildcard"
        exit 0
    fi
    [[ "$attempt" != 12 ]] || { echo "Main catalog verification failed" >&2; exit 1; }
    sleep 5
done
