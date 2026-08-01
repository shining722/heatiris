# `@heatiris/relay`

Standalone **HeatIris seed relay** — Sync Feed V0, multi-client HTTP, file-persisted (`batches.ndjson`).

Depends on `@heatiris/sync` (`createFileRelay`) and `@heatiris/schema`.

## Run locally

From the monorepo root (after `pnpm install`):

```bash
pnpm --filter @heatiris/relay heatiris-relay
# or
node packages/heatiris-relay/bin/heatiris-relay.mjs --data-dir ./.heatiris-relay
```

From the public mirror (`opensource/heatiris`):

```bash
pnpm heatiris-relay
```

Default listen: `0.0.0.0:7789`. Data dir: `./.heatiris-relay` (writes `batches.ndjson`).

### Endpoints

| Method | Path | Alias |
|--------|------|-------|
| `GET` | `/health` | — |
| `POST` | `/v0/batch` | `/api/relay/v0/batch` |
| `GET` | `/v0/firehose?since=` | `/api/relay/v0/firehose` |
| `GET` | `/v0/status` | `/api/relay/v0/status` |

CORS: `Access-Control-Allow-Origin: *` by default (desktop / browser clients).

### Point a client at this relay

In `.heatiris/config.json` (or Home → **Remote relay URL** → Save):

```json
{
  "enabled": true,
  "joinGlobalHotGraph": true,
  "levels": ["L0"],
  "relayUrl": "http://127.0.0.1:7789"
}
```

Empty `relayUrl` → local `hi serve` loopback (`http://127.0.0.1:7788`).

```bash
pnpm hi -- feed push --data-dir ./.heatiris
pnpm hi -- feed pull --data-dir ./.heatiris
# CLI override still works:
pnpm hi -- feed push --relay http://127.0.0.1:7789
```

## Environment variables

| Variable | Default | Meaning |
|----------|---------|---------|
| `HEATIRIS_RELAY_PORT` | `7789` | Listen port |
| `HEATIRIS_RELAY_HOST` | `0.0.0.0` | Bind address |
| `HEATIRIS_RELAY_DATA_DIR` | `./.heatiris-relay` | Persist directory |
| `HEATIRIS_RELAY_CORS` | `*` | `Access-Control-Allow-Origin` |

CLI flags: `--host`, `--port`, `--data-dir`, `--cors`.

## systemd (Linux)

Example unit: `opensource/heatiris/deploy/relay.service`.

```bash
sudo cp deploy/relay.service /etc/systemd/system/heatiris-relay.service
# edit User / WorkingDirectory / Environment as needed
sudo systemctl daemon-reload
sudo systemctl enable --now heatiris-relay
curl -s http://127.0.0.1:7789/health
```

TLS / public DNS: see `opensource/heatiris/deploy/README.md` (`heat.ipcoin.club`).
