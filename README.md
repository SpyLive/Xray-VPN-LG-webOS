# Xray VPN для LG webOS

Xray VPN — приложение для телевизоров LG с root-доступом. Управляет Xray-core 26.10.21 (ARMv7) и службой VPN 1.2.0. Интерфейс на русском языке, управление пультом, локальная статистика, профили VLESS и временная HTTPS-панель для телефона/ПК.

**v1.1.1 — тестовый релиз из main, не подтверждённый физическими испытаниями.** Целевые модели: LG 49UH603V (webOS 3.4) и LG 32LJ594U (webOS 3.9). На LG 32LJ594U ранее заработал локальный интерфейс 1.1.0; новый автоматический загрузчик ещё нужно проверить на обеих моделях. Не обновляйте системную прошивку без проверки сохранения root.

## 1. Требования и root

- Rooted webOS 3.x, ARMv7, доступный /dev/net/tun, Node.js (расчёт на 0.12.2), flock, curl и openssl.
- Homebrew Channel (проверен формат каталога версии 0.7.3), SSH root для восстановления.
- Собственный рабочий VLESS-сервер или профиль поставщика VPN. Пакет не содержит аккаунтов, UUID, ключей и серверов пользователя.

Если root ещё нет: установите Developer Mode из LG Content Store, включите Dev Mode и Key Server, подключитесь с компьютера через [webOS Dev Manager](https://github.com/webosbrew/dev-manager). Возможность root зависит от конкретной прошивки, а не только модели. Проверяйте [руководство webOSbrew](https://www.webosbrew.org/rooting/), не запускайте случайные скрипты. После получения root следуйте инструкциям выбранного метода по удалению Developer Mode и блокировке обновлений; не удаляйте Homebrew Channel. В Homebrew включите SSH Server. Не открывайте SSH наружу; используйте ключи и доверенную сеть.

Проверка через SSH:

```sh
id
uname -m
ls -l /dev/net/tun
node -v
command -v flock
command -v curl
command -v openssl
```

Ожидается uid=0, armv7l и character device TUN. Установщик не получает root самостоятельно.

## 2. Установка IPK

1. Скачайте IPK из [GitHub Releases](https://github.com/SpyLive/Xray-VPN-LG-webOS/releases). Для v1.1.1: [IPK](https://github.com/SpyLive/Xray-VPN-LG-webOS/releases/download/v1.1.1/org.xrayvpn.lg_1.1.1_all.ipk), [SHA256](https://github.com/SpyLive/Xray-VPN-LG-webOS/releases/download/v1.1.1/SHA256SUMS.txt). Сверьте SHA256 на компьютере.
2. Установите IPK через Homebrew Channel или webOS Dev Manager (подключение root SSH). Не устанавливайте одновременно CVPN с активной службой трафика.
3. Откройте Xray VPN из меню телевизора. При первой установке/обновлении загрузчик вызывает Homebrew IPC, проверяет версию локальной службы и открывает интерфейс автоматически. При нормальной работе IPC больше не используется.
4. Импортируйте профиль и активируйте его. При обновлении существующие профили и настройки сохраняются; удаление приложения перед обновлением не требуется.

На чистой установке VPN не включается до выбора профиля. При обновлении с 1.1.0 служба VPN не перезапускается, если её код совпадает.

## 3. Репозиторий Homebrew Channel

Постоянный каталог релизов из main (пока тестовых):

```
https://raw.githubusercontent.com/SpyLive/Xray-VPN-LG-webOS/homebrew/repo.json
```

В Homebrew Channel: Settings → Repositories → Add repository, вставьте адрес, подтвердите Add repository. Обновите список приложений, найдите Xray VPN, нажмите Install или Update. Старая тестовая ссылка homebrew-testing также обновляется; не добавляйте обе одновременно. Homebrew 0.7.3 может предлагать любую отличающуюся версию, не только более новую. Установка подтверждается вручную. После обновления откройте Xray VPN.

### Добавление через SSH

```sh
luna-send -n 1 -f \
  luna://com.webos.applicationManager/launch \
  '{"id":"org.webosbrew.hbchannel","params":{"launchMode":"addRepository","url":"https://raw.githubusercontent.com/SpyLive/Xray-VPN-LG-webOS/homebrew/repo.json"}}'
```

Откроется диалог с заполненным адресом: нажмите Add repository на пульте. Не редактируйте SQLite Local Storage вручную. Этот способ проверен по [исходникам Homebrew 0.7.3](https://github.com/webosbrew/webos-homebrew-channel/blob/v0.7.3/frontend/views/MainView.js). Dev Manager может использовать отдельный каталог.

## 4. Управление VPN

- Подключить / отключить, переподключить; автозапуск и уведомления переключаются отдельно.
- Добавить: вставьте VLESS-ссылку или JSON; укажите имя. На ТВ стрелки выбирают поле, OK открывает ввод, Back завершает ввод. На телефоне доступен импорт JSON-файла.
- Клик по профилю активирует его; режим «Выбор для правки» позволяет выбрать профиль без переключения. Активный профиль и исходный профиль защищены от соответствующих опасных операций. Экспорт содержит секреты — не публикуйте его.
- Поддерживаются VLESS TCP / XHTTP / WS / gRPC, TLS / REALITY, XHTTP packet-up/stream-up/stream-one/auto, extra/XMUX, TLS SNI/fingerprint, REALITY password/publicKey, shortId, spiderX, TCP vision. JSON импортирует один VLESS outbound, не произвольные inbounds, маршрутизацию или команды; неизвестные опции XHTTP extra отклоняются. TLS allowInsecure запрещён.
- Домен разрешается системным DNS до подключения, поэтому домашний LAN и внешняя сеть могут возвращать разные IP. SNI/Host/UUID сохраняются. Watchdog пытается восстановить связь при смене сети; при сбое возвращается прямой доступ (это **не kill switch**).

## 5. Веб-панель

Нажмите «Веб-панель»: QR содержит HTTPS-адрес телевизора и временный токен во fragment. Панель доступна 15 минут на порту 8766, только в доверенной локальной сети. При смене IP закрывается. Телефон должен иметь доступ к ТВ, без изоляции клиентов. Самоподписанный сертификат: проверьте SHA256 отпечаток на ТВ или импортируйте сертификат через доверенный SSH. Не игнорируйте неизвестный сертификат, не пробрасывайте порт в интернет. После использования закройте панель.

## 6. Архитектура и безопасность

- IPK запускает минимальный launcher.html. Он проверяет готовность точной версии API через инертное изображение, без токена и CORS. При исправной службе автоматически открывает http://127.0.0.1:8767/ с сохранённым ключом во fragment; рабочий интерфейс удаляет fragment из адреса. Обычное управление не использует Homebrew IPC.
- Один общий интерфейс для локального управления и временной HTTPS-панели. Homebrew IPC используется при установке/обновлении или восстановлении загрузчиком. Ключ 256 бит генерируется на ТВ, хранится в ui/local-token с правами 0600 и не перезаписывается при обновлении. UI хранит ключ локально на ТВ.
- API слушает только loopback; POST требует ключ, проверяет Host/Origin, белый список операций, ограничивает запросы. Произвольные междоменные запросы управления больше не поддерживаются. HTTPS-панель использует отдельный временный ключ.
- Служба VPN и API имеют отдельные процессы и boot hooks. Состояние /media/developer/xray-vpn не входит в IPK. Это не независимый аудит безопасности; старые системные компоненты webOS не обновляются этим приложением.

## 7. Диагностика и восстановление

Через root SSH:

```sh
B=/media/developer/xray-vpn
cat "$B/ui/release"
"$B/bin/xray-vpn" status
"$B/ui/local-service" status
ls -l /var/lib/webosbrew/init.d/95-xray-vpn /var/lib/webosbrew/init.d/96-xray-vpn-api
curl -s -o /dev/null -w 'HTTP=%{http_code}\n' http://127.0.0.1:8767/ready-1.1.1.png
tail -30 "$B/log/watchdog.log"
tail -30 "$B/ui/local-api.log"
```

Если загрузчик не смог подключиться, нажмите «Повторить проверку» или «Восстановить API». Если Homebrew IPC завис, выполните:

```sh
/bin/sh /media/developer/apps/usr/palm/applications/org.xrayvpn.lg/backend/install.sh
```

Дождитесь UI_READY, закройте/откройте приложение. При необходимости введите локальный ключ из SSH (не отправляйте его в чат и не сохраняйте в снимках экрана):

```sh
cat /media/developer/xray-vpn/ui/local-token
```

Перезапуск только API (не VPN):

```sh
B=/media/developer/xray-vpn
"$B/ui/local-service" stop
"$B/ui/local-service" start
```

Если VPN мешает доступу в сеть, остановите его через "$B/bin/xray-vpn" stop. Не удаляйте каталоги config/profiles/state при восстановлении. Если после холодного старта SSH доступен только при открытии Homebrew, отдельно проверьте загрузочные hooks и настройку SSH Server в Homebrew; IPK не исправляет системную инфраструктуру root.

## 8. Сборка и тестирование

На Linux: Python 3, Node.js, openssl, curl, ar. Выполните sh scripts/fetch-core.sh, затем sh build.sh. Сборщик проверяет SHA256 и ARM ELF; IPK использует совместимый legacy AR (без суффиксов / в именах членов) и USTAR. Python-сборщик также рассчитан на Python 2.7. GitHub Actions запускает тесты, собирает IPK и публикует prerelease из main после успеха. Каталог repo.json обновляется после проверки публичных артефактов и SHA256. Не включайте рабочие профили, локальные ключи и логи в коммиты.

[Test report](TEST_REPORT.md) — автоматические тесты и ограничения. Физические тесты нового загрузчика, холодного запуска/SSH, профилей и Wi-Fi на двух целевых телевизорах ещё необходимы.
