#!/bin/bash
# Exercise the release verification logic without external network access.
set -euo pipefail
ipk=$(realpath "${1:?IPK}")
catalog=$(realpath "${2:?repo.json}")
version=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["packages"][0]["manifest"]["version"])' "$catalog")
tag="v$version"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin" "$work/assets"
cp "$ipk" "$work/assets/"
cp "$catalog" "$work/assets/repo.json"
(cd "$work/assets" && sha256sum ./*.ipk > SHA256SUMS.txt)
export TEST_ASSETS="$work/assets" TEST_TAG="$tag"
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
case "$url" in
    */latest/download/repo.json)
        printf 'HTTP/2 302\r\nlocation: https://github.com/SpyLive/Xray-VPN-LG-webOS/releases/download/%s/repo.json\r\n\r\nHTTP/2 200\r\n\r\n' "${TEST_REDIRECT:-$TEST_TAG}" > "$headers"
        ;;
    */download/"$TEST_TAG"/*) ;;
    *) exit 1 ;;
esac
cp "$TEST_ASSETS/${url##*/}" "$output"
STUB
printf '#!/bin/sh\nexit 0\n' > "$work/bin/sleep"
chmod +x "$work/bin/"*
export PATH="$work/bin:$PATH"
bash scripts/verify-latest-catalog.sh "$tag" "$work/assets"
if TEST_REDIRECT=v0.0.0 bash scripts/verify-latest-catalog.sh "$tag" >"$work/wrong.log" 2>&1; then
    echo 'Wrong redirect unexpectedly accepted' >&2; exit 1
fi
printf x >> "$work/assets/${ipk##*/}"
if bash scripts/verify-latest-catalog.sh "$tag" >"$work/bad.log" 2>&1; then
    echo 'Corrupt IPK unexpectedly accepted' >&2; exit 1
fi
echo 'PASS: correct Latest accepted, wrong redirect and corrupt package rejected'
