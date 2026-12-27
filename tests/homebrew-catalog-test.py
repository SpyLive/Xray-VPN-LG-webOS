#!/usr/bin/env python3
"""Validate actual Homebrew 0.7.3 fields and cross-check package bytes."""
import hashlib
import json
import re
import sys
from pathlib import Path
from html.parser import HTMLParser

ipk, catalog = map(Path, sys.argv[1:3])
data = json.loads(catalog.read_text(encoding="utf-8"))
assert len(data["packages"]) == 1
p = data["packages"][0]
m = p["manifest"]
assert p["id"] == m["id"] == "org.xrayvpn.lg"
assert p["title"] and p["iconUri"].startswith("https://")
# DetailsPanel.js (v0.7.3) uses shortDescription as HTML when
# fullDescriptionUrl is absent. Its stylesheet has a -1em top margin.
class DescriptionParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_paragraph = False
        self.paragraphs = []
    def handle_starttag(self, tag, attrs):
        assert tag == "p" and not attrs and not self.in_paragraph
        self.in_paragraph = True
        self.paragraphs.append("")
    def handle_endtag(self, tag):
        assert tag == "p" and self.in_paragraph
        self.in_paragraph = False
    def handle_data(self, value):
        if self.in_paragraph:
            self.paragraphs[-1] += value
        else:
            assert not value.strip()
    def handle_startendtag(self, tag, attrs):
        raise AssertionError("Unexpected self-closing tag")
    def handle_comment(self, data):
        raise AssertionError("Unexpected comment")
description = p["shortDescription"]
assert isinstance(description, str) and description.startswith("<p>") and description.endswith("</p>")
assert "fullDescriptionUrl" not in p  # no extra network fetch or unsupported description field
parser = DescriptionParser()
parser.feed(description)
parser.close()
assert not parser.in_paragraph and len(parser.paragraphs) >= 3
assert all(part.strip() for part in parser.paragraphs)
assert all(word in description for word in ("Xray VPN", "webOS", "root", "VLESS", "HTTPS"))
assert re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", m["version"])
assert m["rootRequired"] is True
assert ipk.name == f'{p["id"]}_{m["version"]}_all.ipk'
assert m["ipkUrl"] == f'https://github.com/SpyLive/Xray-VPN-LG-webOS/releases/download/v{m["version"]}/{ipk.name}'
assert m["ipkHash"]["sha256"] == hashlib.sha256(ipk.read_bytes()).hexdigest()
assert m["ipkSize"] == ipk.stat().st_size
assert "/releases/latest/" not in m["ipkUrl"]  # catalog may move, package bytes must not
print("PASS: Homebrew 0.7.3 packages/manifest, version, HTTPS URL and SHA256")
