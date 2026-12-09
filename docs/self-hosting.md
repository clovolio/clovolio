# Self-hosting Clovolio

This guide takes a server from nothing to a Clovolio that is reachable over HTTPS, backed up,
and easy to upgrade. It assumes a Linux host with Docker and Docker Compose v2.24 or newer.

- Hardware: 1 vCPU and 1 GB RAM is enough (a Raspberry Pi 4 works).
- Architectures: `linux/amd64` and `linux/arm64`. 32-bit `arm/v7` is not supported.
- Clovolio runs as a **single instance**. Background jobs (prices, reminders, cleanup) run inside
  the server process; do not run two copies against the same database.

## 1. Install

```sh
git clone https://github.com/clovolio/clovolio.git && cd clovolio
cp .env.example .env
openssl rand -hex 32        # paste the result as SESSION_SECRET in .env
docker compose -f docker/docker-compose.yml up -d
```

Open `http://<server>:3000` and complete **Setup**. The first account becomes the owner; setup
locks itself as soon as one account exists.

Keep `SESSION_SECRET` safe and stable. It signs sessions and encrypts two-step login secrets:
changing it logs everyone out and stops two-step codes from verifying (see
[Recovering access](#7-recovering-access)).

### Which version you run

The compose files use `ghcr.io/clovolio/clovolio:1`, which follows the latest 1.x release. To
stay on an exact version, change the tag to one from the
[releases page](https://github.com/clovolio/clovolio/releases), for example
`ghcr.io/clovolio/clovolio:1.0.0`. **Settings → Server** shows the version you are running.

### Verify the image (optional)

Release images are signed in GitHub Actions with keyless cosign. With cosign 3 or newer:

```sh
cosign verify ghcr.io/clovolio/clovolio:1.0.0 \
  --certificate-identity-regexp '^https://github\.com/clovolio/clovolio/\.github/workflows/release\.yml@refs/tags/v' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

### Build from source

To build the image from your checkout instead (for changes of your own), use
`docker compose -f docker/docker-compose.build.yml up -d --build`.

### SQLite or Postgres

SQLite (the default) keeps everything in one file in the `clovolio-data` volume and suits a
household. To use Postgres instead, set `POSTGRES_PASSWORD` in `.env` and start
`docker/docker-compose.postgres.yml`. Both run the same migrations on start.

## 2. Put it behind HTTPS

Clovolio holds your full financial picture. Do not expose it over plain `http://` beyond your
own machine: owners see a warning banner when `ROOT_URL` is `http://` and not localhost.

Set these in `.env`, then restart:

```sh
ROOT_URL=https://money.example.com   # the address people type; used in emails and links
TRUST_PROXY=true                     # one proxy in front; use a number for a chain of proxies
```

With an `https://` `ROOT_URL`, cookies are marked `Secure` and HSTS is sent.

### Caddy (automatic certificates)

```caddyfile
money.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

### Nginx

```nginx
server {
    listen 443 ssl http2;
    server_name money.example.com;
    ssl_certificate     /etc/letsencrypt/live/money.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/money.example.com/privkey.pem;
    client_max_body_size 16m;   # backups and spreadsheet imports

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
    }
}
```

### Traefik (labels on the `clovolio` service)

```yaml
labels:
  - traefik.enable=true
  - traefik.http.routers.clovolio.rule=Host(`money.example.com`)
  - traefik.http.routers.clovolio.entrypoints=websecure
  - traefik.http.routers.clovolio.tls.certresolver=letsencrypt
  - traefik.http.services.clovolio.loadbalancer.server.port=3000
```

When a proxy is in front, publish the port on localhost only (`127.0.0.1:3000:3000`) so the app
is not reachable around the proxy.

## 3. Email and reminders

Invites and reminders go out by email when `SMTP_URL` and `SMTP_FROM` are set, for example
`SMTP_URL=smtps://user:password@smtp.example.com:465` and
`SMTP_FROM="Clovolio <clovolio@example.com>"`. Without SMTP, invites give you a one-time link to
share and reminders use web push only (install the app and turn on notifications in Settings;
push needs HTTPS).

Reminders follow `TZ` (default `Asia/Jakarta`): the monthly check-in on the 1st at 08:00 and the
weekly goal reminder on Sunday at 19:00.

## 4. Prices and the optional AI summary

- Crypto prices need a free CoinGecko Demo key: `COINGECKO_API_KEY`. Without it, type rates by
  hand in the check-in. Prices refresh at most every 30 minutes, only while the app is in use. As
  CoinGecko's attribution guide asks, the app shows "Price data by CoinGecko" next to coin prices.
- Fiat rates come from ExchangeRate-API's open endpoint daily; past months use ECB reference
  rates (Frankfurter).
- The AI monthly summary is off unless `AI_API_KEY` is set, and each household owner turns it on
  in Settings, where the exact payload is shown first. `AI_PROVIDER` picks the API:
  - `openai` (default): any OpenAI-compatible chat endpoint, such as OpenAI, Ollama or LM Studio,
    via `AI_BASE_URL` and `AI_MODEL`.
  - `anthropic`: the Anthropic Messages API. `AI_MODEL` defaults to `claude-sonnet-5-5`;
    `AI_BASE_URL` is only needed for a proxy. On models that support it, a declined request is
    retried on another model by Anthropic's server-side fallback.

These are the only outbound calls. There is no telemetry.

## 5. Data at rest and file permissions

Clovolio does not encrypt the database file itself. Protect it at the host:

- Put Docker volumes on an encrypted disk (LUKS on Linux, FileVault or BitLocker elsewhere).
- The container runs as the non-root user `clovolio`; the volume is mounted at `/data`.
  If you bind-mount a host folder instead of a named volume, make it owned by that user and
  readable only by it (`chmod 700`).
- Keep `.env` readable only by you (`chmod 600 .env`): it holds the session secret and API keys.

## 6. Backups

Use **Settings → Backup and restore**. A backup is one JSON file with every table, encrypted by
default with a passphrase (AES-256-GCM; the key comes from the passphrase through Argon2id).
It never contains password hashes, two-step secrets, sessions, invites or push subscriptions.
Without the passphrase the file cannot be restored, so store the passphrase in a password
manager.

From the command line (for a cron job):

```sh
docker compose -f docker/docker-compose.yml exec -e CLOVOLIO_BACKUP_PASSPHRASE='...' clovolio \
  clovolio backup --out /data/backup.json.enc
docker compose -f docker/docker-compose.yml cp clovolio:/data/backup.json.enc ./
```

Restore with `clovolio restore <file> --mode merge` (add what is new, newer records win) or
`--mode replace` (wipe this server's data first). Keep backups off the server: another disk, or
cloud storage (they are encrypted).

For Postgres you can also use `pg_dump` for whole-database backups.

## 7. Upgrades

Read the [release notes](https://github.com/clovolio/clovolio/releases) for the new version
first, and make a backup. With the `:1` tag, `pull` fetches the latest 1.x release; with a pinned
tag, change it to the new version first.

```sh
git pull                     # newer compose files and docs
docker compose -f docker/docker-compose.yml pull
docker compose -f docker/docker-compose.yml up -d
```

Migrations run on start. Before they change an existing SQLite database, Clovolio writes a copy
to `/data/backups/clovolio-before-<version>-<time>.db` and keeps the last three. With Postgres it
logs a reminder to run `pg_dump` first. After a major upgrade owners see a banner asking them to
download a backup.

To go back after a failed upgrade with SQLite: stop the container, copy the `clovolio-before-…`
file over `/data/clovolio.db`, set the previous version's exact tag in the compose file (for
example `:1.0.0`), and start it.

## 8. Recovering access

Run these inside the container:

```sh
# A new random password, printed once; the user's sessions end.
docker compose -f docker/docker-compose.yml exec clovolio clovolio reset-password you@example.com

# Turn off two-step login for someone who lost their phone and recovery codes.
docker compose -f docker/docker-compose.yml exec clovolio clovolio reset-totp you@example.com

# Add a member without email.
docker compose -f docker/docker-compose.yml exec clovolio clovolio create-user them@example.com --name Them
```

## 9. Settings reference

Every setting is an environment variable; see the table in the [README](../README.md#supported-environment-variables)
and `.env.example`. The server checks them on start and stops with a list of every problem it
found.
