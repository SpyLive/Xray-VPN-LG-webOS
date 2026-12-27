#!/bin/bash
# Called only by trusted push jobs after all tests and artifact verification.
set -euo pipefail
repo=SpyLive/Xray-VPN-LG-webOS
[[ "$GITHUB_REPOSITORY" == "$repo" ]]
version=$(python3 -c 'import json; print(json.load(open("app/appinfo.json"))["version"])')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
tag="v$version"
ipk="org.xrayvpn.lg_${version}_all.ipk"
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

# Latest Release is the sole source of truth; never downgrade it.
latest=$(gh api "repos/$repo/releases/latest" --jq .tag_name)
python3 - "$latest" "$tag" <<'PY'
import re,sys
def version(tag):
    if not re.fullmatch(r'v[0-9]+\.[0-9]+\.[0-9]+', tag):
        raise SystemExit('Unexpected release tag: '+tag)
    return tuple(map(int, tag[1:].split('.')))
if version(sys.argv[1]) > version(sys.argv[2]):
    raise SystemExit('Refusing to publish an older version as Latest')
PY

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Published versions are immutable. A documentation-only merge can reuse a
# version, but must not change its artifacts or move its tag.
if gh release view "$tag" -R "$repo" --json isDraft,isPrerelease >"$work/release.json" 2>/dev/null; then
    existing_sha=$(gh api "repos/$repo/git/ref/tags/$tag" --jq .object.sha)
    jq -e '.isPrerelease == false' "$work/release.json" >/dev/null
    if ! jq -e '.isDraft' "$work/release.json" >/dev/null; then
        if [[ "$existing_sha" != "$GITHUB_SHA" ]]; then
            [[ "$GITHUB_REF_TYPE" == branch ]]
            git merge-base --is-ancestor "$existing_sha" HEAD
        fi
        [[ "$latest" == "$tag" ]]
        bash scripts/verify-latest-catalog.sh "$tag" "" "$work/verified.json"
        bash scripts/sync-main-catalog.sh "$tag" "$work/verified.json"
        echo "Existing release $tag verified without changes"
        exit 0
    fi
    [[ "$existing_sha" == "$GITHUB_SHA" ]]
else
    opts=()
    if [[ "$GITHUB_REF_TYPE" == tag ]]; then opts+=(--verify-tag); else opts+=(--target "$GITHUB_SHA"); fi
    gh release create "$tag" -R "$repo" "${opts[@]}" --draft --title "Xray VPN LG webOS $tag" \
        --notes "Automated build and host-side tests passed. Physical compatibility may vary by TV model and firmware." \
        "dist/$ipk" dist/SHA256SUMS.txt dist/repo.json
fi

# All three assets must be present and correct before marking the release Latest.
mkdir "$work/draft"
gh release download "$tag" -R "$repo" -D "$work/draft" -p "$ipk" -p repo.json -p SHA256SUMS.txt
for asset in "$ipk" repo.json SHA256SUMS.txt; do
    cmp "dist/$asset" "$work/draft/$asset"
done
gh release edit "$tag" -R "$repo" --draft=false --prerelease=false --latest
bash scripts/verify-latest-catalog.sh "$tag" dist "$work/verified.json"
bash scripts/sync-main-catalog.sh "$tag" "$work/verified.json"
echo "Published and verified $tag via Latest Release catalog"
