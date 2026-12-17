# Cloud hosting on one server

Everything the app needs on a single small server, with HTTPS, sign-in and
file storage included. One command to install, one to update.

| | |
| --- | --- |
| **Server** | Any Ubuntu 24.04 machine with 8 GB of memory. Sized for a [Hetzner Cloud](https://www.hetzner.com/cloud) CX33 (4 vCPU, 8 GB), about $10 a month |
| **Memory used** | About 2.2 GB at rest. The rest is headroom for building updates and for more users |
| **You bring** | A web address (a subdomain is enough) and your email |

## What runs

| Service | Role |
| --- | --- |
| `caddy` | The only public door. Gets and renews the HTTPS certificate by itself |
| `frontend` | The editor, and the routing to the services below |
| `backend`, `celery` | The application (documents, accounts, outline, writing kit) |
| `yhub` | Live editing, and the content of the documents |
| `y-provider` | Import and export (Markdown, Word, PDF) |
| `keycloak` | Sign-in, at `/auth` |
| `postgresql`, `redis`, `yhub-valkey`, `minio` | Databases and attachments |

The images are built on the server from this repository, so the server always
runs exactly the code on `main`, features of this fork included. No registry,
no extra account.

## Install

1. **Create the server.** At Hetzner: *Add server*, location of your choice,
   image **Ubuntu 24.04**, type **CX33**, add your SSH key, create. Note its
   IP address. Turning on *Backups* there (+20%) is worth it.
2. **Point the address to it.** Where your domain is managed, add an `A`
   record: name `write` (for `write.yourdomain.com`), value the IP address.
3. **Install.** Connect to the server and run:

   ```bash
   ssh root@<the IP address>
   git clone https://github.com/itsurboyevan21/outline-docs.git
   cd outline-docs/deploy/cloud
   ./setup.sh
   ```

   It asks for the web address, your email and your name, installs Docker,
   generates every secret, builds the app (10 to 15 minutes) and starts it.
   At the end it prints your sign-in and password. They are also kept in
   `credentials.txt`, next to this file.

Open `https://<your address>` and sign in.

## Update

After changes are merged into `main`:

```bash
cd outline-docs/deploy/cloud && ./update.sh
```

It pulls the code, rebuilds, applies the database migrations and restarts.
Documents are not touched. The app is unavailable for a few seconds at the
end. It is also the command to run if the first `./setup.sh` was interrupted.

## Backups

```bash
./backup.sh
```

Writes `backups/outline-docs-<date>.tar.gz` with the databases (documents and
accounts), the attachments and the secrets, and keeps the last 7. To run it
every night at 3:

```bash
(crontab -l 2>/dev/null; echo "0 3 * * * $PWD/backup.sh >> $PWD/backups/backup.log 2>&1") | crontab -
```

An archive on the same disk does not survive losing the server: also turn on
the backups of your host, or copy the archives elsewhere.

## Accounts

`setup.sh` creates one account, yours, and registration is closed. To add
people, open `https://<your address>/auth/admin/`, sign in with the admin
password of `credentials.txt`, pick the realm **docs**, then *Users* → *Add
user*. Opening the app to newsletter subscribers (self-registration, checking
a subscription) is a later step and will be configured here.

Invitation emails need an SMTP service: fill the `DJANGO_EMAIL_*` lines of
`.env` and run `./update.sh --no-pull`.

## Files

| File | |
| --- | --- |
| `compose.yaml` | The services |
| `Caddyfile` | HTTPS and the two public routes |
| `setup.sh`, `update.sh`, `backup.sh`, `lib.sh` | The commands above |
| `compose.local.yaml` | A try without a domain, see below |
| `.env`, `keys/`, `realm.json`, `credentials.txt`, `generated/` | Written by `setup.sh`. Secrets, never committed |

## Trying it without a domain

```bash
echo "127.0.0.1 docs.test" | sudo tee -a /etc/hosts
DOCS_HOST=docs.test CADDY_TLS=internal ./setup.sh --local
```

The certificate is self-signed, the browser warns once. Offline mode (the
service worker) is refused by browsers on a self-signed certificate.

## Useful commands

```bash
docker compose ps                 # what is running
docker compose logs -f backend    # logs of one service
docker compose restart            # restart everything
```
