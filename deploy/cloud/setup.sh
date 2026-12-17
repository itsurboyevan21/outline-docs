#!/usr/bin/env bash
# First install, on a fresh Ubuntu server. See README.md.
#
#   ./setup.sh            asks for the web address and your email
#   ./setup.sh --local    a try on a laptop, see compose.local.yaml
source "$(dirname "$0")/lib.sh"

[ "${1:-}" = "--local" ] && export LOCAL_MODE=1

if [ -f .env ]; then
  die "this server is already set up (.env exists). Run ./update.sh to update it, or to finish a setup that was interrupted."
fi

if ! command -v docker >/dev/null 2>&1; then
  say "Installing Docker"
  curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null 2>&1 || die "the Docker Compose plugin is missing"
command -v openssl >/dev/null 2>&1 || die "openssl is missing (apt install openssl)"
command -v python3 >/dev/null 2>&1 || die "python3 is missing (apt install python3)"

ask() { # ask VAR "question"
  local var="$1" answer="${!1:-}"
  while [ -z "$answer" ]; do read -r -p "$2: " answer; done
  printf -v "$var" '%s' "$answer"
}

ask DOCS_HOST "Web address of the app, without https:// (for example write.yourdomain.com)"
DOCS_HOST="${DOCS_HOST#https://}"; DOCS_HOST="${DOCS_HOST%%/*}"
ask OWNER_EMAIL "Your email (you sign in with it, and Let's Encrypt warns it about certificates)"
ask OWNER_FIRST_NAME "Your first name"
ask OWNER_LAST_NAME "Your last name"

if [ "${LOCAL_MODE:-}" != "1" ]; then
  # A certificate can only be issued once the name points to this server
  server_ip="$(curl -fsS4 --max-time 10 https://api.ipify.org || true)"
  dns_ip="$(getent ahostsv4 "$DOCS_HOST" | awk 'NR==1{print $1}' || true)"
  if [ -n "$server_ip" ] && [ "$server_ip" != "$dns_ip" ]; then
    printf '\n%s points to "%s", and this server is %s.\n' "$DOCS_HOST" "${dns_ip:-nothing yet}" "$server_ip"
    printf 'Add an A record for %s with the value %s, wait a few minutes, then run this again.\n' "$DOCS_HOST" "$server_ip"
    [ "${SKIP_DNS_CHECK:-}" = "1" ] || exit 1
  fi
fi

secret() { openssl rand -hex "${1:-24}"; }

say "Generating the secrets"
umask 077
OWNER_PASSWORD="$(secret 9)"
KEYCLOAK_ADMIN_PASSWORD="$(secret 12)"
OIDC_RP_CLIENT_SECRET="$(secret)"

cat > .env <<ENV
# Written by setup.sh on $(date -u +%F). Secrets: keep this file on the server.
DOCS_HOST=${DOCS_HOST}
# The address Let's Encrypt writes to, or "internal" for a local try
CADDY_TLS=${CADDY_TLS:-$OWNER_EMAIL}
BRAND_NAME=Outline Docs

DJANGO_SECRET_KEY=$(secret 32)
DB_PASSWORD=$(secret)
MINIO_ROOT_USER=docs
MINIO_ROOT_PASSWORD=$(secret)
Y_PROVIDER_API_KEY=$(secret)
OIDC_RP_CLIENT_SECRET=${OIDC_RP_CLIENT_SECRET}
KEYCLOAK_ADMIN_PASSWORD=${KEYCLOAK_ADMIN_PASSWORD}

# Mail, only needed to send invitations to other people. Any SMTP service.
#DJANGO_EMAIL_HOST=
#DJANGO_EMAIL_HOST_USER=
#DJANGO_EMAIL_HOST_PASSWORD=
#DJANGO_EMAIL_PORT=587
#DJANGO_EMAIL_FROM=
ENV

# The backend and the collaboration server each sign with a key of their own
mkdir -p keys
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out keys/private.pem 2>/dev/null
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out keys/yhub-private.pem 2>/dev/null
chmod 600 keys/*.pem
# readable by the uid the containers run as
chown 1000:1000 keys/*.pem 2>/dev/null || sudo chown 1000:1000 keys/*.pem

# The sign-in realm: one application (this one) and one account (yours).
# Keycloak reads it on its first start only.
DOCS_HOST="$DOCS_HOST" OWNER_EMAIL="$OWNER_EMAIL" OWNER_FIRST_NAME="$OWNER_FIRST_NAME" \
OWNER_LAST_NAME="$OWNER_LAST_NAME" OWNER_PASSWORD="$OWNER_PASSWORD" \
OIDC_RP_CLIENT_SECRET="$OIDC_RP_CLIENT_SECRET" python3 - > realm.json <<'PY'
import json, os
e = os.environ
origin = "https://" + e["DOCS_HOST"]
month = 30 * 24 * 3600
print(json.dumps({
    "realm": "docs",
    "displayName": "Outline Docs",
    "enabled": True,
    "sslRequired": "external",
    "registrationAllowed": False,
    "registrationEmailAsUsername": True,
    "loginWithEmailAllowed": True,
    "resetPasswordAllowed": False,
    "rememberMe": True,
    "bruteForceProtected": True,
    # stay signed in for a month, the editor is used every day
    "ssoSessionIdleTimeout": month,
    "ssoSessionMaxLifespan": month,
    "ssoSessionIdleTimeoutRememberMe": month,
    "ssoSessionMaxLifespanRememberMe": month,
    "clients": [{
        "clientId": "docs",
        "name": "Outline Docs",
        "enabled": True,
        "protocol": "openid-connect",
        "publicClient": False,
        "secret": e["OIDC_RP_CLIENT_SECRET"],
        "standardFlowEnabled": True,
        "implicitFlowEnabled": False,
        "directAccessGrantsEnabled": False,
        "serviceAccountsEnabled": False,
        "rootUrl": origin,
        "baseUrl": origin,
        "redirectUris": [origin + "/*"],
        "webOrigins": [origin],
        "attributes": {"post.logout.redirect.uris": origin + "/*"},
    }],
    "users": [{
        "username": e["OWNER_EMAIL"],
        "email": e["OWNER_EMAIL"],
        "emailVerified": True,
        "firstName": e["OWNER_FIRST_NAME"],
        "lastName": e["OWNER_LAST_NAME"],
        "enabled": True,
        "credentials": [{"type": "password", "value": e["OWNER_PASSWORD"], "temporary": False}],
    }],
}, indent=2))
PY
chmod 644 realm.json

cat > credentials.txt <<TXT
Outline Docs, set up on $(date -u +%F)

App:       https://${DOCS_HOST}
Sign in:   ${OWNER_EMAIL}
Password:  ${OWNER_PASSWORD}

Accounts are managed at https://${DOCS_HOST}/auth/admin/ (realm "docs")
Admin:     admin
Password:  ${KEYCLOAK_ADMIN_PASSWORD}
TXT
umask 022

bring_up

say "Done"
cat credentials.txt
printf '\nThese are also saved in %s/credentials.txt\n' "$CLOUD_DIR"
