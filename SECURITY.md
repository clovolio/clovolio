# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately by email to **security@clovolio.example** (placeholder
until the project's domain is set up) or through GitHub's private vulnerability reporting.
Do not open a public issue.

We aim to acknowledge reports within 3 working days and to ship a fix or mitigation for
confirmed issues within 30 days, sooner for critical ones.

## Supported versions

| Version            | Supported |
| ------------------ | --------- |
| Latest 0.x release | Yes       |
| Older releases     | No        |

## Hardening notes for self-hosters

- Always run behind HTTPS (a reverse proxy such as Caddy) when reachable over a network.
- Use a long random `SESSION_SECRET`.
- The SQLite database is not encrypted by the app: use disk encryption on the host and protect
  the `/data` volume and your backups.
