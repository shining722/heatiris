# HeatIris seed relay — deploy notes



Standalone multi-client Sync Feed V0 relay for Linux. Package: `@heatiris/relay` (`packages/relay` in this mirror / `packages/heatiris-relay` in the upstream private monorepo).



## Hosts



| Host | IP | Role | Notes |

|------|-----|------|-------|

| **100** (preferred) | `103.126.211.100` | Docker relay + nginx | CentOS 7, Docker 26.1.4, nginx |

| **121** | `124.223.141.121` | Legacy / DNS front | CentOS 7 — **Node 20 binary fails** (glibc too old); use Docker on 100 instead |



Relay port: `7789`. Domain: `heat.ipcoin.club`.



## Automated deploy (recommended — Docker on 100)



CentOS 7 cannot run Node 20 natively (glibc). Build and run inside Docker on **103.126.211.100**.



From repo root (or `opensource/heatiris`):



```bash

# Windows (PowerShell)

$env:HEATIRIS_DEPLOY_PASS = "<from secrets store — do not commit>"

python opensource/heatiris/deploy/deploy_relay_docker.py



# Linux / macOS

export HEATIRIS_DEPLOY_PASS="<from secrets store — do not commit>"

python deploy/deploy_relay_docker.py

```



Optional overrides: `HEATIRIS_DEPLOY_HOST` (default `103.126.211.100`), `HEATIRIS_DEPLOY_USER` (default `root`).  

Alternative: write password to `~/.heatiris_deploy_pass` (never commit).



The script packs relay workspace sources, `docker build -f deploy/Dockerfile.relay`, runs container `heatiris-relay` on port `7789`, and drops a minimal nginx HTTP vhost when nginx is present.



### Legacy native deploy (121 only — blocked)



[`deploy_relay_121.py`](./deploy_relay_121.py) installs a Node 20 tarball on CentOS 7. On current hosts this fails at runtime due to glibc; kept for reference only.



## DNS



| Name | Type | Value | Notes |

|------|------|-------|-------|

| `heat.ipcoin.club` | A | `103.126.211.100` | Points at Docker relay on 100 |



### Before DNS / TLS



Interim direct URL:



```text

http://103.126.211.100:7789

```



Smoke: `curl -sS http://103.126.211.100:7789/health`



### After DNS propagates



1. Verify HTTP: `curl -sS http://heat.ipcoin.club/health`

2. TLS: install certbot, issue cert for `heat.ipcoin.club`, apply full config from [`nginx-heat.ipcoin.club.conf.example`](./nginx-heat.ipcoin.club.conf.example) (CentOS: `/etc/nginx/conf.d/`).

3. Client target: `https://heat.ipcoin.club`



### Optional: nginx on 121 → relay on 100



If DNS must stay on `124.223.141.121` while the relay runs on 100, proxy on 121:



```nginx

# /etc/nginx/conf.d/heat.ipcoin.club.conf on 124.223.141.121

server {

    listen 80;

    server_name heat.ipcoin.club;

    location / {

        proxy_pass http://103.126.211.100:7789;

        proxy_http_version 1.1;

        proxy_set_header Host $host;

        proxy_set_header X-Real-IP $remote_addr;

        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;

        proxy_set_header X-Forwarded-Proto $scheme;

    }

}

```



Ensure firewall on 100 allows `7789` from 121.



## Client configuration



Set `relayUrl` in either place:



- **Home UI** → **Remote relay URL** → Save

- **`.heatiris/config.json`** → `"relayUrl": "http://103.126.211.100:7789"` (pre-DNS) or `http://heat.ipcoin.club` / `https://heat.ipcoin.club` (post-TLS)



CLI override: `pnpm hi -- feed push --relay <URL>` / `feed pull --relay <URL>`.



## Smoke test



**Server**



```bash

curl -sS http://127.0.0.1:7789/health

# or via domain after DNS:

curl -sS http://heat.ipcoin.club/health

```



**Client** (from dev machine with `hi` and a data dir):



```bash

pnpm hi -- feed push --relay http://103.126.211.100:7789 --data-dir ./.heatiris

pnpm hi -- feed pull --relay http://103.126.211.100:7789 --data-dir ./.heatiris

```



Expect `{"ok":true}` on `/health`; push/pull should accept and return firehose batches without error.



## Manual path (reference)



1. On a host with Docker: copy tree to `/opt/heatiris`, `docker build -f deploy/Dockerfile.relay -t heatiris-relay:latest .`

2. Data: `mkdir -p /var/lib/heatiris/relay`

3. Run: `docker run -d --name heatiris-relay --restart unless-stopped -p 7789:7789 -v /var/lib/heatiris/relay:/var/lib/heatiris/relay heatiris-relay:latest`

4. nginx: CentOS → `/etc/nginx/conf.d/heat.ipcoin.club.conf`; Debian/Ubuntu → `sites-available` + `sites-enabled` symlink.

5. TLS: certbot + example nginx config.



Native Node ≥ 20 on CentOS 7 is not supported (glibc).



## Env vars



See [`packages/relay/README.md`](../packages/relay/README.md):



- `HEATIRIS_RELAY_PORT` (default `7789`)

- `HEATIRIS_RELAY_HOST` (`0.0.0.0` in Docker; `127.0.0.1` when bound behind nginx on same host)

- `HEATIRIS_RELAY_DATA_DIR`

- `HEATIRIS_RELAY_CORS` (default `*`)



## Persistence



Accepted batches append to `$HEATIRIS_RELAY_DATA_DIR/batches.ndjson`. Restart reloads the firehose + `authorId:seq` index via `createFileRelay`.


