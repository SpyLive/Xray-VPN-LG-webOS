#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
URL=https://github.com/XTLS/Xray-core/releases/download/v26.10.21/Xray-linux-arm32-v7a.zip
ZIP_SHA=89978508fa2ebb4a1e661f2c6ed51d241c4091b3cd17f4c65fdf20baae7dedac
CORE_SHA=8a61913315449f3eca8ba0e8e7e4a3c36d764f42f8b7ebd62df7ea60de6d5d05
D=$(mktemp -d)
trap 'rm -rf "$D"' EXIT
curl --fail --location --silent --show-error --retry 3 --connect-timeout 15 --max-time 180 --proto '=https' --proto-redir '=https' "$URL" -o "$D/core.zip"
printf '%s  %s\n' "$ZIP_SHA" "$D/core.zip" | sha256sum -c -
unzip -p "$D/core.zip" xray > "$D/xray"
printf '%s  %s\n' "$CORE_SHA" "$D/xray" | sha256sum -c -
install -m 700 "$D/xray" backend/payload/xray
