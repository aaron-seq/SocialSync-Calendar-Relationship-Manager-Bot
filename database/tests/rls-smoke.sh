#!/usr/bin/env bash
# Smoke-test database/schema.sql and its row-level security on a throwaway local
# Postgres cluster. Needs Postgres 15+ server binaries (initdb, pg_ctl) on PATH,
# run as a non-root user. Not a substitute for testing on Supabase.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
db_dir="$(cd "$here/.." && pwd)"
work="$(mktemp -d)"
port="${PGPORT_SMOKE:-54329}"

cleanup() {
  pg_ctl -D "$work/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

initdb -D "$work/data" -U postgres --auth=trust >/dev/null
echo "wal_level = logical" >> "$work/data/postgresql.conf"
pg_ctl -D "$work/data" -o "-p $port -k '$work' -c listen_addresses=''" -l "$work/log" -w start >/dev/null

run() { psql -X -q -v ON_ERROR_STOP=1 -h "$work" -p "$port" -U postgres -d postgres "$@"; }

run -f "$here/supabase-stub.sql"
# Apply the schema as a non-superuser owner, as on Supabase, so views run with
# an ordinary owner's rights rather than a superuser's.
run -c "set role schema_owner" -f "$db_dir/schema.sql" >/dev/null
run -f "$here/catalog-checks.sql"
for migration in "$db_dir"/migrations/*.sql; do
  [ -e "$migration" ] || continue
  run -c "set role schema_owner" -f "$migration" >/dev/null
done
run -f "$here/catalog-checks.sql"
run -f "$here/rls-smoke.sql"
run -f "$here/delete-my-data.sql"
