#!/usr/bin/env python3
"""Generate Homebrew Channel 0.7.3 inline manifest for the verified IPK."""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = "SpyLive/Xray-VPN-LG-webOS"
APP_ID = "org.xrayvpn.lg"
# Homebrew 0.7.3 DetailsPanel renders shortDescription as sanitized HTML.
# Its .rich-description margin-top is -1em; paragraph markup supplies the
# normal top margin and avoids clipping the first line of plain text.
DESCRIPTION_HTML = (
    "<p>Xray VPN — VPN-клиент для телевизоров LG с webOS 3.x (ARMv7) и root-доступом.</p>"
    "<p>Поддерживает VLESS с XHTTP, TCP/RAW, WebSocket и gRPC, TLS/REALITY, импорт и выбор профилей.</p>"
    "<p>Русский интерфейс, управление пультом, автозапуск, восстановление соединения, статистика трафика, диагностика и защищённая HTTPS-панель.</p>"
    "<p>Для работы нужен собственный VPN-профиль. Приложение не содержит готовых серверов или ключей.</p>"
)


def generate(ipk, out):
    app = json.loads((ROOT / "app/appinfo.json").read_text())
    version = app["version"]
    if app["id"] != APP_ID or not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        raise ValueError("Invalid app identity/version")
    if ipk.name != f"{APP_ID}_{version}_all.ipk":
        raise ValueError("IPK name/version mismatch")
    digest = hashlib.sha256(ipk.read_bytes()).hexdigest()
    base = f"https://github.com/{REPO}"
    tag = f"v{version}"
    manifest = {
        "id": APP_ID,
        "version": version,
        "rootRequired": True,
        "sourceUrl": base,
        "ipkUrl": f"{base}/releases/download/{tag}/{ipk.name}",
        "ipkHash": {"sha256": digest},
        "ipkSize": ipk.stat().st_size,
    }
    package = {
        "id": APP_ID,
        "title": "Xray VPN",
        "shortDescription": DESCRIPTION_HTML,
        "iconUri": f"https://raw.githubusercontent.com/{REPO}/{tag}/app/icon.png",
        "manifest": manifest,
    }
    out.write_text(json.dumps({"packages": [package]}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: homebrew-catalog.py IPK OUTPUT")
    generate(Path(sys.argv[1]), Path(sys.argv[2]))
