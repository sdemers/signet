#!/usr/bin/env bash
# install-ubuntu.sh
# One-time setup for an Ubuntu VPS hosting Signet behind Caddy.
# Run as root (or with sudo). Idempotent where practical.
set -euo pipefail

echo "==> Updating package lists"
apt-get update -y

echo "==> Installing prerequisites"
apt-get install -y curl gnupg ca-certificates lsb-release

echo "==> Installing Node.js 20 LTS (nodesource)"
if ! command -v node >/dev/null 2>&1; then
	curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
	apt-get install -y nodejs
fi
node --version
npm --version

echo "==> Installing build tools (needed for sharp + better-sqlite3 native modules)"
apt-get install -y build-essential python3 libvips-dev

echo "==> Installing Caddy"
if ! command -v caddy >/dev/null 2>&1; then
	apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
	curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
	curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian/deb.txt' \
		| tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
	apt-get update -y
	apt-get install -y caddy
fi
caddy version

echo "==> Creating signet system user"
id -u signet >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin signet

echo "==> Creating data directory"
mkdir -p /var/lib/signet/data
chown -R signet:signet /var/lib/signet
chmod 700 /var/lib/signet/data

echo "==> Done. Next steps:"
echo "  1. Copy your app to /opt/signet and run: npm install && npm run build"
echo "  2. cp deploy/env.example /etc/signet/3001.env  # edit PORT, ORIGIN, DATA_DIR"
echo "  3. cp deploy/svelte-marks@.service /etc/systemd/system/"
echo "  4. systemctl daemon-reload && systemctl enable --now svelte-marks@3001"
echo "  5. cp deploy/Caddyfile /etc/caddy/Caddyfile  # edit your domain"
echo "  6. systemctl reload caddy"
echo "  7. Visit https://yourdomain.com and complete /setup"
