#!/usr/bin/env python3
"""Deploy HeatIris seed relay to 121 (thin host). Credentials from env only.

  HEATIRIS_DEPLOY_HOST   default 124.223.141.121
  HEATIRIS_DEPLOY_USER   default root
  HEATIRIS_DEPLOY_PASS   required (do not commit)

Usage:
  set HEATIRIS_DEPLOY_PASS=...
  python opensource/heatiris/deploy/deploy_relay_121.py
"""
from __future__ import annotations

import io
import os
import sys
import tarfile
import time
from pathlib import Path

try:
    import paramiko
except ImportError:
    print("need paramiko: pip install paramiko", file=sys.stderr)
    sys.exit(1)

ROOT = Path(__file__).resolve().parents[1]  # opensource/heatiris
HOST = os.environ.get("HEATIRIS_DEPLOY_HOST", "124.223.141.121")
USER = os.environ.get("HEATIRIS_DEPLOY_USER", "root")
PASS = os.environ.get("HEATIRIS_DEPLOY_PASS", "")
REMOTE = "/opt/heatiris"
REMOTE_TGZ = "/tmp/heatiris-relay.tgz"

INCLUDE = [
    "package.json",
    "pnpm-workspace.yaml",
    "pnpm-lock.yaml",
    ".npmrc",
    "packages/schema",
    "packages/sync",
    "packages/identity",
    "packages/relay",
    "deploy/relay.service",
    "deploy/nginx-heat.ipcoin.club.conf.example",
    "deploy/README.md",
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
                    if f.is_file() and "node_modules" not in f.parts and "target" not in f.parts:
                        tar.add(f, arcname=f"heatiris/{f.relative_to(ROOT).as_posix()}")
    return buf.getvalue()


def run(ssh: paramiko.SSHClient, cmd: str, timeout: int = 600) -> str:
    print(f"[deploy] $ {cmd}")
    _stdin, stdout, stderr = ssh.exec_command(cmd, timeout=timeout)
    out = stdout.read().decode("utf-8", "replace")
    err = stderr.read().decode("utf-8", "replace")
    code = stdout.channel.recv_exit_status()
    if out.strip():
        print(out.rstrip())
    if err.strip():
        print(err.rstrip(), file=sys.stderr)
    if code != 0:
        die(f"remote exit {code}: {cmd}")
    return out


def main() -> None:
    password = PASS.strip()
    if not password:
        env_file = Path.home() / ".heatiris_deploy_pass"
        if env_file.is_file():
            password = env_file.read_text(encoding="utf-8").strip()
    if not password:
        die("set HEATIRIS_DEPLOY_PASS or write ~/.heatiris_deploy_pass")

    print(f"[deploy] packing from {ROOT}")
    blob = build_tarball()
    print(f"[deploy] tarball {len(blob)} bytes → {HOST}")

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
    sftp = ssh.open_sftp()
    with sftp.file(REMOTE_TGZ, "wb") as f:
        f.write(blob)
    sftp.close()

    run(ssh, f"mkdir -p {REMOTE} /var/lib/heatiris/relay")
    run(ssh, f"tar -xzf {REMOTE_TGZ} -C /opt && rm -f {REMOTE_TGZ}")

    # CentOS 7 / RHEL-family: official Node binary (nodesource apt script fails)
    node_install = r"""bash -lc '
set -e
export PATH=/usr/local/bin:$PATH
need=0
if ! command -v node >/dev/null 2>&1; then need=1; else
  maj=$(node -v | sed "s/^v//;s/\..*//")
  [ "${maj:-0}" -ge 20 ] || need=1
fi
if [ "$need" = 1 ]; then
  VER=v20.18.1
  TGZ=node-${VER}-linux-x64.tar.xz
  curl -fsSL "https://nodejs.org/dist/${VER}/${TGZ}" -o /tmp/${TGZ}
  tar -xJf /tmp/${TGZ} -C /usr/local --strip-components=1
  rm -f /tmp/${TGZ}
  hash -r
fi
node -v
npm -v
'"""
    run(ssh, node_install, timeout=900)
    run(
        ssh,
        "bash -lc 'export PATH=/usr/local/bin:$PATH; "
        "command -v pnpm >/dev/null || npm i -g pnpm@9; pnpm -v'",
        timeout=300,
    )
    run(
        ssh,
        f"bash -lc 'export PATH=/usr/local/bin:$PATH; cd {REMOTE} && "
        "(pnpm install --frozen-lockfile || pnpm install)'",
        timeout=900,
    )

    node_bin = "/usr/local/bin/node"
    unit = f"""[Unit]
Description=HeatIris Sync Feed seed relay
After=network.target

[Service]
Type=simple
WorkingDirectory={REMOTE}
Environment=PATH=/usr/local/bin:/usr/bin
Environment=NODE_ENV=production
Environment=HEATIRIS_RELAY_HOST=0.0.0.0
Environment=HEATIRIS_RELAY_PORT=7789
Environment=HEATIRIS_RELAY_DATA_DIR=/var/lib/heatiris/relay
Environment=HEATIRIS_RELAY_CORS=*
ExecStart={node_bin} {REMOTE}/packages/relay/bin/heatiris-relay.mjs
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
"""
    sftp = ssh.open_sftp()
    with sftp.file("/etc/systemd/system/heatiris-relay.service", "w") as f:
        f.write(unit)
    sftp.close()

    run(ssh, "systemctl daemon-reload")
    run(ssh, "systemctl enable --now heatiris-relay")
    time.sleep(2)
    run(ssh, "systemctl --no-pager --full status heatiris-relay | head -n 25")
    run(ssh, "curl -sS http://127.0.0.1:7789/health || true")

    # firewalld (CentOS) and/or ufw
    run(
        ssh,
        "bash -lc '"
        "if command -v firewall-cmd >/dev/null && systemctl is-active firewalld >/dev/null 2>&1; then "
        "  firewall-cmd --permanent --add-port=7789/tcp; firewall-cmd --reload; "
        "elif command -v ufw >/dev/null; then ufw allow 7789/tcp || true; fi; true'",
    )

    # nginx: Debian sites-* OR CentOS conf.d (HTTP first; TLS after DNS + certbot)
    nginx = """server {
    listen 80;
    server_name heat.ipcoin.club;
    location / {
        proxy_pass http://127.0.0.1:7789;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
"""
    sftp = ssh.open_sftp()
    with sftp.file("/tmp/heat.ipcoin.club.nginx.conf", "w") as f:
        f.write(nginx)
    sftp.close()
    run(
        ssh,
        "bash -lc '"
        "if [ -d /etc/nginx/conf.d ]; then "
        "  cp /tmp/heat.ipcoin.club.nginx.conf /etc/nginx/conf.d/heat.ipcoin.club.conf; "
        "elif [ -d /etc/nginx/sites-available ]; then "
        "  cp /tmp/heat.ipcoin.club.nginx.conf /etc/nginx/sites-available/heat.ipcoin.club; "
        "  ln -sfn /etc/nginx/sites-available/heat.ipcoin.club /etc/nginx/sites-enabled/heat.ipcoin.club; "
        "fi; "
        "if command -v nginx >/dev/null; then nginx -t && systemctl reload nginx; else "
        "  echo '[deploy] nginx not installed — use :7789 directly until nginx is up'; "
        "fi; true'",
    )

    print("[deploy] OK")
    print(f"[deploy] health (IP):  http://{HOST}:7789/health")
    print("[deploy] after DNS:     http://heat.ipcoin.club/health")
    print("[deploy] client relayUrl: http://heat.ipcoin.club   (or https after certbot)")
    ssh.close()


if __name__ == "__main__":
    main()
