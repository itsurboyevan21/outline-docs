#!/usr/bin/env bash
# One archive with everything needed to rebuild the server elsewhere: the
# databases (documents, accounts), the attachments and the secrets.
#
#   ./backup.sh           writes backups/outline-docs-<date>.tar.gz
#
# Keeps the 7 most recent. Copy them off the server, or turn on the automatic
# backups of your host: an archive kept on the same disk is not a backup.
source "$(dirname "$0")/lib.sh"

[ -f .env ] || die "this server is not set up yet."
grep -q '^CADDY_TLS=internal' .env && export LOCAL_MODE=1

stamp="$(date -u +%Y%m%d-%H%M%S)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
umask 077
mkdir -p backups

say "Saving the edits still in memory"
compose exec -T yhub-valkey valkey-cli bgsave >/dev/null || true

say "Dumping the databases"
compose exec -T postgresql pg_dumpall -U docs | gzip > "$work/postgres.sql.gz"

say "Copying the attachments"
docker run --rm -v outline-docs_minio-data:/data:ro -v "$work":/out alpine \
  tar -czf /out/minio-data.tar.gz -C /data .
docker run --rm -v outline-docs_yhub-valkey-data:/data:ro -v "$work":/out alpine \
  tar -czf /out/yhub-valkey-data.tar.gz -C /data .

cp -r .env keys realm.json "$work/"
tar -czf "backups/outline-docs-$stamp.tar.gz" -C "$work" .

ls -1t backups/outline-docs-*.tar.gz | tail -n +8 | xargs -r rm -f
say "Saved backups/outline-docs-$stamp.tar.gz ($(du -h "backups/outline-docs-$stamp.tar.gz" | cut -f1))"
