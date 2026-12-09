# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's private vulnerability reporting:
[report a vulnerability](https://github.com/clovolio/clovolio/security/advisories/new) (the repository's **Security** tab → **Report a vulnerability**).
Only the maintainers see the report. Do not open a public issue.

We aim to acknowledge reports within 3 working days and to ship a fix or mitigation for
confirmed issues within 30 days, sooner for critical ones.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.x     | Yes       |

## Hardening notes for self-hosters

- Always run behind HTTPS (a reverse proxy such as Caddy) when reachable over a network.
- Use a long random `SESSION_SECRET`.
- The SQLite database is not encrypted by the app: use disk encryption on the host and protect
  the `/data` volume and your backups.
- Turn on two-step login for every owner (Settings → Two-step login).
- Set `TRUST_PROXY` to match your setup (`true` for one reverse proxy) so rate limits see real
  client addresses. See the [self-hosting guide](docs/self-hosting.md).

## What Clovolio protects against

Clovolio holds a household's full financial picture, so the design assumes these threats:

| Who                                   | What we do                                                                                                                                                                                                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Someone on the internet               | Argon2id passwords; the same error for unknown email and wrong password; failed logins limited per address and per account; optional TOTP two-step login; signed HttpOnly cookies; CSRF header check on every change; strict CSP with no inline scripts; security headers by default. |
| A household viewer                    | Read-only access to goals, timeline and totals. When the owner hides amounts, the server sends percentages only; notes are shared only when the owner allows it. Every query is scoped to the household and role.                                                                     |
| Anyone who gets a backup file         | Backups are encrypted by default (AES-256-GCM, Argon2id key from your passphrase) and never contain password hashes, two-step secrets, sessions, invites or push subscriptions.                                                                                                       |
| Anyone who reads the server logs      | Passwords, cookies, passphrases, API keys, two-step codes and invite tokens are redacted.                                                                                                                                                                                             |
| The AI provider (if you turn it on)   | Only totals by asset class and goal states are sent; you can see the exact payload first. Notes only with a separate switch.                                                                                                                                                          |
| A compromised dependency or CI action | Lockfile installs without install scripts, new dependencies must be at least 3 days old, GitHub Actions pinned to commit SHAs, CodeQL on every change, an SBOM with each release.                                                                                                     |

Not covered by the app: encryption of the database file at rest (use disk encryption) and the
security of the host and reverse proxy.
