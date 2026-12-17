# Shared by setup.sh, update.sh and backup.sh. Sourced, not run.
set -euo pipefail

CLOUD_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$CLOUD_DIR"

say() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31mError: %s\033[0m\n' "$*" >&2; exit 1; }

# COMPOSE_OVERRIDE names one more compose file, for example to run images
# built elsewhere instead of building them here (then set SKIP_BUILD=1 too).
compose() {
  local files=(-f compose.yaml)
  [ "${LOCAL_MODE:-}" = "1" ] && files+=(-f compose.local.yaml)
  [ -n "${COMPOSE_OVERRIDE:-}" ] && files+=(-f "$COMPOSE_OVERRIDE")
  docker compose "${files[@]}" "$@"
}

# The proxy configuration of the editor is the one upstream maintains, with a
# single change: the attachments are read from the MinIO of this server, over
# plain http inside the compose network, instead of an external https bucket.
render_nginx_template() {
  local src="../../docker/files/production/etc/nginx/conf.d/default.conf.template"
  mkdir -p generated
  sed -e 's#proxy_pass https://${S3_HOST}/#proxy_pass http://${S3_HOST}/#' \
      -e '/proxy_ssl_name ${S3_HOST};/d' \
      "$src" > generated/docs.conf.template
  grep -q 'proxy_pass http://${S3_HOST}/' generated/docs.conf.template \
    || die "the nginx template changed upstream, update render_nginx_template in lib.sh"
}

# Build the images, prepare the databases, then start (or restart) everything.
# Safe to run again: each step does nothing when it has nothing to do.
bring_up() {
  render_nginx_template

  if [ "${SKIP_BUILD:-}" != "1" ]; then
    say "Building the app (10 to 15 minutes the first time)"
    compose build
  fi

  say "Starting the databases"
  compose up -d caddy postgresql redis yhub-valkey minio
  compose up -d --wait postgresql yhub-valkey minio

  if [ "${LOCAL_MODE:-}" = "1" ]; then
    # the authority Caddy signs the local certificate with, see compose.local.yaml
    for _ in $(seq 30); do
      compose exec -T caddy cat /data/caddy/pki/authorities/local/root.crt \
        > generated/local-ca.crt 2>/dev/null && break
      sleep 1
    done
    [ -s generated/local-ca.crt ] || die "Caddy did not create its local certificate authority"
  fi

  # Keycloak keeps its users in a database of its own, on the same server
  if ! compose exec -T postgresql psql -U docs -d docs -tAc \
      "SELECT 1 FROM pg_database WHERE datname='keycloak'" | grep -q 1; then
    compose exec -T postgresql psql -U docs -d docs -c "CREATE DATABASE keycloak"
  fi

  say "Updating the database schemas"
  compose run --rm yhub node dist/init-db.js --attempts=5
  compose run --rm backend python manage.py migrate --noinput

  say "Starting the app"
  compose up -d --remove-orphans
  compose up -d --wait backend yhub
  # nginx resolves the services it proxies once, when it starts: recreate it
  # last, or it keeps the address of the containers this run replaced
  compose up -d --force-recreate --wait frontend
}
