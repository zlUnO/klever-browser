# Klever Self-Hosted E2E Sync Server

Минимальный Python-сервер без единой внешней зависимости. Хранит только зашифрованные бинарные блобы (`AES-256-GCM`) — кодовая фраза никогда не покидает браузер.

## Запуск в 1 команду
```bash
python3 server/klever-sync-server.py
```

По умолчанию сервер слушает `http://0.0.0.0:8787` и хранит данные в `./sync_data/`.

## Регистрация аккаунта и получение Bearer-токена
```bash
curl -X POST http://127.0.0.1:8787/v1/register \
  -H "Content-Type: application/json" \
  -d '{"account":"my-pc"}'
```

Полученный `token` вставьте в **Настройки → Синхронизация (Файл / Сервер)** в браузере Клевер.

## Эндпоинты
- `GET /health` — проверка состояния
- `POST /v1/register` — выдать токен аккаунта
- `GET /v1/sync` — скачать зашифрованный профиль (`ETag` + `If-None-Match`)
- `PUT /v1/sync` — загрузить зашифрованный профиль (`If-Match` optimistic locking)
