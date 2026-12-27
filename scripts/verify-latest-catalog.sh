#!/bin/bash
# Verify public Latest Release and its version-pinned assets.
set -euo pipefail
repo=SpyLive/Xray-VPN-LG-webOS
tag="${1:?expected release tag}"
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
version="${tag#v}"
ipk="org.xrayvpn.lg_${version}_all.ipk"
base="https://github.com/$repo/releases"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
download() {
    curl -fsSL --retry 3 --retry-all-errors --connect-timeout 15 --max-time 180 \
        --proto '=https' --proto-redir '=https' -H 'Cache-Control: no-cache' "$@"
}
# The Latest pointer may take a short time to propagate after publication.
for attempt in {1..12}; do
    if download "$base/latest/download/repo.json" -D "$work/headers" -o "$work/repo.json" &&
        tr -d '\r' <"$work/headers" | grep -Fixq "location: $base/download/$tag/repo.json"; then
        break
    fi
    [[ "$attempt" != 12 ]] || { echo "Latest catalog does not redirect to $tag" >&2; exit 1; }
    sleep 5
done
download "$base/download/$tag/repo.json" -o "$work/pinned.json"
cmp "$work/repo.json" "$work/pinned.json"
download "$base/download/$tag/$ipk" -o "$work/$ipk"
download "$base/download/$tag/SHA256SUMS.txt" -o "$work/SHA256SUMS.txt"
# Validate the checksum file before using it: exactly one expected filename.
python3 - "$work" "$ipk" <<'PY'
import pathlib,re,sys
p=pathlib.Path(sys.argv[1])
name=sys.argv[2]
line=(p/'SHA256SUMS.txt').read_text()
assert re.fullmatch(r'[0-9a-f]{64} [ *](?:\./)?'+re.escape(name)+r'\n?',line)
PY
(cd "$work" && sha256sum -c SHA256SUMS.txt)
python3 tests/homebrew-catalog-test.py "$work/$ipk" "$work/repo.json"
if [[ -n "${2:-}" ]]; then
    for asset in "$ipk" repo.json SHA256SUMS.txt; do
        cmp "$2/$asset" "$work/$asset"
    done
fi
if [[ -n "${3:-}" ]]; then
    cp "$work/repo.json" "$3"
fi
printf 'PASS: public Latest redirect, pinned catalog, IPK size and SHA256 (%s)\n' "$tag"
