# Deploying Signet on Vultr behind a reverse proxy

This guide gets Signet running on an Ubuntu VPS (Vultr) with **Caddy** handling
TLS termination on port 443 and reverse-proxying to one or more Node instances
on localhost. Caddy obtains and renews Let's Encrypt certificates automatically.

Assumes:
- A Vultr Ubuntu 22.04/24.04 instance with a public IPv4 address
- A domain (e.g. `grafe.top`) whose DNS A record points at the Vultr IP
- Root or sudo access on the VPS

## 1. Point DNS at the VPS

Add an `A` record at your registrar (Porkbun, Cloudflare, etc.):

| Host   | Type | Answer           | TTL  |
|--------|------|------------------|------|
| `signet` | `A`  | `<VULTR_IP>`     | 600  |

Verify before proceeding:

```sh
dig +short signet.yourdomain.com
# <VULTR_IP>
```

## 2. Prepare the VPS (one-time)

Run `deploy/install-ubuntu.sh` on the VPS, or perform the equivalent steps
manually:

- Install Node.js 20 LTS
- Install Caddy
- Create a `signet` system user and `/var/lib/signet/data` for SQLite

```sh
# on the VPS
bash deploy/install-ubuntu.sh
```

## 3. Deploy the application

From your local machine (or after cloning on the VPS):

```sh
# clone if you haven't already
git clone https://github.com/sdemers/signet.git
cd signet
npm install
npm run build
```

Transfer the built app to the VPS (`build/`, `src/`, `package*.json`,
`vite.config.ts`, `tsconfig.json`, `static/`). The `data/` directory is
gitignored — copy your existing `data/` if you're migrating, or let it be
created on first run.

## 4. Configure environment

Copy the example env and edit it for your instance:

```sh
sudo cp deploy/env.example /etc/signet/3001.env
sudo nano /etc/signet/3001.env
```

`/etc/signet/3001.env` (instance on port 3001):

```
PORT=3001
ORIGIN=https://signet.yourdomain.com
DATA_DIR=/var/lib/signet/data
BODY_SIZE_LIMIT=6M
```

- `ORIGIN` must match the public hostname **exactly** — adapter-node rejects
  form POSTs when it doesn't match (`403 Cross-site POST`).
- `BODY_SIZE_LIMIT=6M` is required for image uploads (default is 512K).
- `DATA_DIR` should live outside the app directory so upgrades don't clobber
  your database.

## 5. Install the systemd service

```sh
sudo cp deploy/svelte-marks@.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now svelte-marks@3001
sudo systemctl status svelte-marks@3001
```

The `@` in the unit name makes it a template: `svelte-marks@3001` reads
`/etc/signet/3001.env`. Add more instances (`@3002`, `@3003`) by creating more
env files and enabling more services.

## 6. Configure Caddy

Edit `deploy/Caddyfile` with your domain and the port your instance listens
on, then install it:

```sh
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Caddy will provision a Let's Encrypt certificate on the first request.
Confirm TLS works:

```sh
curl -I https://signet.yourdomain.com
# HTTP/2 200 (or 303 to /setup)
```

## 7. Finish setup

Visit `https://signet.yourdomain.com` in a browser. You'll be redirected to
`/setup` to choose a word-passphrase (4+ words). Write it down — there is no
recovery.

After setup, you'll land on the `Default` list and can start adding bookmarks.

## Multiple instances

To run a second instance on the same machine:

```sh
sudo cp /etc/signet/3001.env /etc/signet/3002.env
# edit PORT=3002 and ORIGIN for the second hostname
sudo systemctl enable --now svelte-marks@3002
```

Add a matching Caddy `reverse_proxy` block for the second hostname pointing at
`127.0.0.1:3002`.

## Option B: Docker (simpler)

Instead of Node + systemd, run Signet as a container:

```sh
# on the VPS
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-plugin
sudo usermod -aG docker $USER   # log out and back in for group to take effect
```

Clone and start:

```sh
git clone https://github.com/sdemers/signet.git
cd signet
nano docker-compose.yml   # set ORIGIN=https://signet.yourdomain.com
docker compose up -d --build
```

Caddy for TLS (recommended): run Caddy on the host (per step 6 above) and
reverse-proxy to `localhost:3001`.

Visit `https://signet.yourdomain.com` → `/setup` to choose your passphrase.
Bookmarks and thumbnails persist in the `signet-data` Docker volume.

## Maintenance

```sh
sudo systemctl restart svelte-marks@3001   # after code changes (rebuild first)
sudo systemctl status svelte-marks@3001
journalctl -u svelte-marks@3001 -f         # logs
# SQLite lives in /var/lib/signet/data/marks.db — back it up regularly
```
