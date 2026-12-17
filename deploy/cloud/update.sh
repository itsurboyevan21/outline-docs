#!/usr/bin/env bash
# Update the server to the latest version of the code: pulls, rebuilds,
# migrates and restarts. The documents are not touched.
source "$(dirname "$0")/lib.sh"

[ -f .env ] || die "this server is not set up yet. Run ./setup.sh first."
[ -f compose.local.yaml ] && grep -q '^CADDY_TLS=internal' .env && export LOCAL_MODE=1

if [ "${1:-}" != "--no-pull" ]; then
  say "Fetching the latest code"
  git -C "$CLOUD_DIR" pull --ff-only
fi

bring_up
docker image prune -f >/dev/null

say "Up to date"
compose ps --format 'table {{.Service}}\t{{.Status}}'
