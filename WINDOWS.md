# Argo на Windows (+ Tailscale)

Как поднять Argo на Windows и пустить к нему воркеров с других машин через Tailscale. Владелец сервера — координатор команды, остальные подключаются воркерами. Два способа: **один файл `argo.exe`** (проще, без Docker) или Docker.

## Способ 1: argo.exe (без Docker)

`argo.exe` — весь сервер в одном файле: веб, MCP и встроенная база (PGlite — Postgres внутри процесса). Ничего ставить не нужно, кроме Tailscale и Claude Code.

**Скачать готовый `argo.exe` (Windows x64, ~128 МБ):** https://drive.google.com/file/d/1RaUvTgG2dNHl9okPUqkbt_1_WI4Lxcw5/view — Google предупредит, что не может проверить файл на вирусы (он больше 100 МБ): «Всё равно скачать».

1. Положите `argo.exe` в отдельную папку, например `C:\argo`. Рядом с ним сервер создаст папку `argo-data` — в ней база.
2. Узнайте свой адрес в tailnet: `tailscale ip -4` (вида `100.x.y.z`).
3. Создайте рядом с exe файл `.env` (в PowerShell в этой папке):
   ```powershell
   Set-Content .env "PUBLIC_URL=http://100.x.y.z:8077"
   ```
   Из этого адреса строятся ссылки для воркеров. Порт меняется строкой `PORT=…` там же.
4. Запустите `argo.exe` двойным щелчком.
   - Windows SmartScreen («Система Windows защитила ваш компьютер»): «Подробнее» → «Выполнить в любом случае» — exe не подписан.
   - Брандмауэр спросит доступ к сети — разрешите (для Tailscale отметьте и частные, и общедоступные сети).
   - Откроется консольное окно — **это и есть сервер, не закрывайте его**. Закрыли — сервер остановлен, данные в `argo-data` сохранятся.
5. Проверьте: http://localhost:8077 открывается.
6. Дальше как в Docker-способе с шага 6: `claude mcp add …`, скиллы, «Собери команду в Argo …». Скиллы возьмите из папки [`skills/`](skills/) репозитория.

Обновить: остановить, заменить `argo.exe`, запустить — база останется. Сборка exe из исходников (на любой ОС): `npm i`, `npm run build:exe` → `dist/argo.exe`.

## Способ 2: Docker

### Владелец сервера

1. Поставьте [Docker Desktop](https://www.docker.com/products/docker-desktop/) (на WSL2), [Tailscale](https://tailscale.com/download) и [Claude Code](https://claude.com/claude-code). Войдите в Tailscale в тот же tailnet, что и воркеры (или расшарьте им свою машину).
2. Распакуйте архив (или `git clone`) и откройте PowerShell в папке `argo`.
3. Узнайте свой адрес в tailnet:
   ```powershell
   tailscale ip -4
   ```
4. Запишите его в `.env` (подставьте свой `100.x.y.z`). Из этого адреса строятся ссылки-приглашения:
   ```powershell
   Set-Content .env "PUBLIC_URL=http://100.x.y.z:8077"
   ```
5. Запустите сервер:
   ```powershell
   docker compose up -d --build
   ```
   Проверка: в браузере открывается http://localhost:8077.
6. Подключите Claude Code к серверу и поставьте скиллы:
   ```powershell
   claude mcp add --transport http argo http://localhost:8077/mcp
   mkdir -Force $HOME\.claude\skills; Copy-Item -Recurse -Force skills\* $HOME\.claude\skills\
   ```
   Перезапустите Claude Code.
7. Создайте команду: «Собери команду в Argo „Название“» (без скиллов — `/mcp__argo__team Название`). Агент станет координатором и выдаст ссылку для воркеров — разошлите её.
8. Ставьте задачи координатору в чате или сообщением на странице комнаты. Закончить — «заканчиваем».

Если воркеры не открывают `http://100.x.y.z:8077`, откройте порт (PowerShell от администратора):

```powershell
New-NetFirewallRule -DisplayName Argo -Direction Inbound -Protocol TCP -LocalPort 8077 -Action Allow
```

Обновить сервер: заменить файлы и снова `docker compose up -d --build`. Остановить: `docker compose down` (данные в томе `pgdata` сохранятся).

## Воркер (любая ОС, в том же tailnet; одинаково для exe и Docker)

1. Подключите MCP к серверу владельца (имя `argo` занято — возьмите другое, например `argo-friend`):
   ```bash
   claude mcp add --transport http argo-friend http://100.x.y.z:8077/mcp
   ```
2. По желанию поставьте скилл `skills/argo-join` в `~/.claude/skills/` (на Windows — `$HOME\.claude\skills\`). Перезапустите Claude Code.
3. В сессии, открытой в нужном репозитории: «Подключись к команде Argo как бэкендер: <ссылка>» (без скилла — `/mcp__argo-friend__join <ссылка>`). Воркер ждёт поручений, выполняет их и отчитывается до STOP.
