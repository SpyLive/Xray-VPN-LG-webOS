#!/bin/bash
# Called only by trusted push jobs after all tests and artifact verification.
set -euo pipefail
repo=SpyLive/Xray-VPN-LG-webOS
[[ "$GITHUB_REPOSITORY" == "$repo" ]]
version=$(python3 -c 'import json; print(json.load(open("app/appinfo.json"))["version"])')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
tag="v$version"
ipk="org.xrayvpn.lg_${version}_all.ipk"
base="https://github.com/$repo/releases/download/$tag"
if [[ "$GITHUB_REF_TYPE" == tag ]]; then
    [[ "$GITHUB_REF_NAME" == "$tag" ]]
    git merge-base --is-ancestor HEAD origin/main
elif [[ "$GITHUB_REF_TYPE" == branch ]]; then
    [[ "$GITHUB_REF_NAME" == main ]]
else
    exit 1
fi
(cd dist && sha256sum -c SHA256SUMS.txt)
python3 tests/homebrew-catalog-test.py "dist/$ipk" dist/repo.json

# Refuse to publish an older version as Latest before altering any release.
if gh api "repos/$repo/contents/repo.json?ref=homebrew" >/tmp/xray-current-feed.json 2>/dev/null; then
    python3 - "$version" <<'PY'
import base64,json,sys
old=json.loads(base64.b64decode(json.load(open('/tmp/xray-current-feed.json'))['content']))
a=tuple(map(int,old['packages'][0]['manifest']['version'].split('.')))
b=tuple(map(int,sys.argv[1].split('.')))
if a>b: raise SystemExit('Refusing to publish an older version as Latest')
PY
fi

# Never overwrite a release/version. A rerun may resume a draft for the SAME commit.
if gh release view "$tag" -R "$repo" --json isDraft,isPrerelease >/tmp/xray-release.json 2>/dev/null; then
    existing_sha=$(gh api "repos/$repo/git/ref/tags/$tag" --jq .object.sha)
    if [[ "$existing_sha" != "$GITHUB_SHA" ]]; then
        if [[ "$GITHUB_REF_TYPE" == branch ]] && git merge-base --is-ancestor "$existing_sha" HEAD; then
            echo "Version $tag already published; bump app version for a new release"; exit 0
        fi
        exit 1
    fi
    jq -e '.isPrerelease == false' /tmp/xray-release.json
else
    opts=()
    if [[ "$GITHUB_REF_TYPE" == tag ]]; then opts+=(--verify-tag); else opts+=(--target "$GITHUB_SHA"); fi
    gh release create "$tag" -R "$repo" "${opts[@]}" --draft --title "Xray VPN LG webOS $tag" \
        --notes "Automated build and host-side tests passed. Physical compatibility may vary by TV model and firmware." \
        "dist/$ipk" dist/SHA256SUMS.txt dist/repo.json
    gh release view "$tag" -R "$repo" --json isDraft,isPrerelease >/tmp/xray-release.json
fi
if jq -e '.isDraft' /tmp/xray-release.json >/dev/null; then
    # Validate draft assets before making them public, using authenticated API.
    mkdir -p /tmp/xray-draft
    gh release download "$tag" -R "$repo" -D /tmp/xray-draft -p "$ipk" -p repo.json -p SHA256SUMS.txt
    cmp "dist/$ipk" "/tmp/xray-draft/$ipk"
    cmp dist/repo.json /tmp/xray-draft/repo.json
    cmp dist/SHA256SUMS.txt /tmp/xray-draft/SHA256SUMS.txt
    gh release edit "$tag" -R "$repo" --draft=false --prerelease=false --latest
fi
# Verify anonymously, not using the GitHub token. Catalog published only after this.
mkdir -p /tmp/xray-public
for asset in "$ipk" repo.json SHA256SUMS.txt; do
    curl -fsSL --retry 5 --retry-all-errors --connect-timeout 15 --max-time 180 \
        --proto '=https' --proto-redir '=https' "$base/$asset" -o "/tmp/xray-public/$asset"
    cmp "dist/$asset" "/tmp/xray-public/$asset"
done
(cd /tmp/xray-public && sha256sum -c SHA256SUMS.txt)

# Raw GitHub feed avoids release redirect/CORS for Homebrew's catalog request.
# Release assets remain version-pinned; only the Homebrew catalogs move.
for feed in homebrew homebrew-testing; do
if ! gh api "repos/$repo/git/ref/heads/$feed" >/dev/null 2>&1; then
    gh api -X POST "repos/$repo/git/refs" -f ref="refs/heads/$feed" -f sha="$GITHUB_SHA" >/dev/null
fi
if gh api "repos/$repo/contents/repo.json?ref=$feed" >/tmp/xray-old-feed.json 2>/dev/null; then
    # No rollback of an existing catalog.
    python3 - "$version" <<'PY'
import base64,json,sys
old=json.loads(base64.b64decode(json.load(open('/tmp/xray-old-feed.json'))['content']))
a=tuple(map(int,old['packages'][0]['manifest']['version'].split('.')))
b=tuple(map(int,sys.argv[1].split('.')))
if a>b: raise SystemExit('Refusing to downgrade the Homebrew catalog')
PY
    oldsha=$(jq -r .sha /tmp/xray-old-feed.json)
else
    oldsha=""
fi
python3 - "$version" "$oldsha" "$feed" <<'PY' > /tmp/xray-feed-put.json
import base64,json,sys
v,sha,feed=sys.argv[1:]
obj={'message':'Update Homebrew catalog to '+v,'branch':feed,
     'content':base64.b64encode(open('dist/repo.json','rb').read()).decode()}
if sha: obj['sha']=sha
print(json.dumps(obj))
PY
gh api -X PUT "repos/$repo/contents/repo.json" --input /tmp/xray-feed-put.json >/dev/null
curl -fsSL --retry 5 --retry-all-errors --connect-timeout 15 --max-time 60 \
    -H 'Cache-Control: no-cache' "https://raw.githubusercontent.com/$repo/$feed/repo.json?commit=$GITHUB_SHA" -o /tmp/xray-public/feed.json
cmp dist/repo.json /tmp/xray-public/feed.json
# Also check the exact URL users enter (CDN propagation may take a little time).
for attempt in {1..12}; do
    if curl -fsSL --connect-timeout 15 --max-time 30 -H "Cache-Control: no-cache" "https://raw.githubusercontent.com/$repo/$feed/repo.json" -o /tmp/xray-public/feed-live.json && cmp -s dist/repo.json /tmp/xray-public/feed-live.json; then break; fi
    [[ "$attempt" != 12 ]] || exit 1
    sleep 5
done
done
printf 'Published release %s with public IPK and Homebrew main and testing catalogs\n' "$tag"
