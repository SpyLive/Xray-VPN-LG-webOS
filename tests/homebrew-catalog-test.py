#!/usr/bin/env python3
"""Validate actual Homebrew 0.7.3 fields and cross-check package bytes."""
import hashlib
import json
import re
import sys
from pathlib import Path

ipk, catalog = map(Path, sys.argv[1:3])
data = json.loads(catalog.read_text(encoding="utf-8"))
assert len(data["packages"]) == 1
p = data["packages"][0]
m = p["manifest"]
assert p["id"] == m["id"] == "org.xrayvpn.lg"
assert p["title"] and p["shortDescription"] and p["iconUri"].startswith("https://")
assert re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", m["version"])
assert m["rootRequired"] is True
assert ipk.name == f'{p["id"]}_{m["version"]}_all.ipk'
assert m["ipkUrl"] == f'https://github.com/SpyLive/Xray-VPN-LG-webOS/releases/download/v{m["version"]}/{ipk.name}'
assert m["ipkHash"]["sha256"] == hashlib.sha256(ipk.read_bytes()).hexdigest()
assert m["ipkSize"] == ipk.stat().st_size
print("PASS: Homebrew 0.7.3 packages/manifest, version, HTTPS URL and SHA256")
