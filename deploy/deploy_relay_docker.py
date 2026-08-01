#!/usr/bin/env python3
"""Deploy HeatIris seed relay via Docker (CentOS 7 hosts cannot run Node 20 natively).

Defaults to 100 (has Docker). Env:
  HEATIRIS_DEPLOY_HOST  default 103.126.211.100
  HEATIRIS_DEPLOY_USER  default root
  HEATIRIS_DEPLOY_PASS  required
"""
from __future__ import annotations

import io
import os
import sys
import tarfile
import time
from pathlib import Path

import paramiko

ROOT = Path(__file__).resolve().parents[1]
HOST = os.environ.get("HEATIRIS_DEPLOY_HOST", "103.126.211.100")
USER = os.environ.get("HEATIRIS_DEPLOY_USER", "root")
PASS = os.environ.get("HEATIRIS_DEPLOY_PASS", "")
REMOTE = "/opt/heatiris"
IMAGE = "heatiris-relay:latest"
CONTAINER = "heatiris-relay"
PORT = 7789

INCLUDE = [
    "package.json",
    "pnpm-lock.yaml",
    ".npmrc",
    "tsconfig.base.json",
    "deploy/pnpm-workspace.relay.yaml",
    "packages/schema",
    "packages/sync",
    "packages/identity",
    "packages/relay",
    "deploy/Dockerfile.relay",
]


def die(msg: str) -> None:
    print(f"[deploy] ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def build_tarball() -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for rel in INCLUDE:
            path = ROOT / rel
            if not path.exists():
                die(f"missing {path}")
            if path.is_file():
                tar.add(path, arcname=f"heatiris/{rel}")
            else:
                for f in path.rglob("*"):
                    if f.is_file() and "node_modules" not in f.parts:
                        tar.add(f, arcname=f"heatiris/{f.relative_to(ROOT).as_posix()}")
    return buf.getvalue()


def run(ssh: paramiko.SSHClient, cmd: str, timeout: int = 1200) -> str:
    print(f"[deploy] $ {cmd[:200]}{'…' if len(cmd) > 200 else ''}")
    _, stdout, stderr = ssh.exec_command(cmd, timeout=timeout)
    out = stdout.read().decode("utf-8", "replace")
    err = stderr.read().decode("utf-8", "replace")
    code = stdout.channel.recv_exit_status()
    if out.strip():
        print(out.rstrip())
    if err.strip():
        print(err.rstrip(), file=sys.stderr)
    if code != 0:
        die(f"remote exit {code}: {cmd[:120]}")
    return out


def main() -> None:
    password = PASS.strip()
    if not password:
        env_file = Path.home() / ".heatiris_deploy_pass"
        if env_file.is_file():
            password = env_file.read_text(encoding="utf-8").strip()
    if not password:
        die("set HEATIRIS_DEPLOY_PASS")

    print(f"[deploy] packing → docker build on {HOST}")
    blob = build_tarball()
    print(f"[deploy] tarball {len(blob)} bytes")

    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(
        HOST,
        username=USER,
        password=password,
        timeout=40,
        allow_agent=False,
        look_for_keys=False,
        banner_timeout=40,
    )

    run(ssh, f"mkdir -p {REMOTE} /var/lib/heatiris/relay")
    sftp = ssh.open_sftp()
    with sftp.file("/tmp/heatiris-relay.tgz", "wb") as f:
        f.write(blob)
    sftp.close()
    run(ssh, f"tar -xzf /tmp/heatiris-relay.tgz -C /opt && rm -f /tmp/heatiris-relay.tgz")
    run(ssh, "command -v docker >/dev/null")

    # Build + run
    run(
        ssh,
        f"bash -lc 'cd {REMOTE} && docker build -f deploy/Dockerfile.relay -t {IMAGE} .'",
        timeout=1800,
    )
    run(ssh, f"docker rm -f {CONTAINER} >/dev/null 2>&1 || true")
    run(
        ssh,
        f"docker run -d --name {CONTAINER} --restart unless-stopped "
        f"-p {PORT}:{PORT} "
        f"-v /var/lib/heatiris/relay:/var/lib/heatiris/relay "
        f"-e HEATIRIS_RELAY_HOST=0.0.0.0 "
        f"-e HEATIRIS_RELAY_PORT={PORT} "
        f"-e HEATIRIS_RELAY_DATA_DIR=/var/lib/heatiris/relay "
        f"-e HEATIRIS_RELAY_CORS=* "
        f"{IMAGE}",
    )
    time.sleep(2)
    run(ssh, f"docker ps --filter name={CONTAINER} --format 'table {{{{.Names}}}}\\t{{{{.Status}}}}\\t{{{{.Ports}}}}'")
    run(ssh, f"curl -sS http://127.0.0.1:{PORT}/health || docker logs --tail 40 {CONTAINER}")

    # nginx vhost for heat.ipcoin.club (HTTP). Prefer conf.d (CentOS/BT).
    nginx = f"""server {{
    listen 80;
    server_name heat.ipcoin.club;
    location / {{
        proxy_pass http://127.0.0.1:{PORT};
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }}
}}
"""
    sftp = ssh.open_sftp()
    with sftp.file("/tmp/heat.ipcoin.club.conf", "w") as f:
        f.write(nginx)
    sftp.close()
    run(
        ssh,
        "bash -lc '"
        "if [ -d /etc/nginx/conf.d ]; then "
        "  cp /tmp/heat.ipcoin.club.conf /etc/nginx/conf.d/heat.ipcoin.club.conf; "
        "elif [ -d /www/server/panel/vhost/nginx ]; then "
        "  cp /tmp/heat.ipcoin.club.conf /www/server/panel/vhost/nginx/heat.ipcoin.club.conf; "
        "fi; "
        "nginx -t && nginx -s reload || systemctl reload nginx || true'",
    )

    print("[deploy] OK")
    print(f"[deploy] health IP:   http://{HOST}:{PORT}/health")
    print("[deploy] after DNS:    http://heat.ipcoin.club/health")
    print("[deploy] client:       relayUrl = http://heat.ipcoin.club")
    print(f"[deploy] interim:      relayUrl = http://{HOST}:{PORT}")
    ssh.close()


if __name__ == "__main__":
    main()
