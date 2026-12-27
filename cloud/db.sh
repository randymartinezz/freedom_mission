#!/usr/bin/env bash
# Runs the migrations on a throwaway PostgreSQL and tries to break the rules.
set -euo pipefail
cd "$(dirname "$0")"
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
D=$(mktemp -d); AS=""
if [ "$(id -u)" = 0 ]; then chown postgres "$D"; AS="runuser -u postgres --"; fi
trap '$AS "$BIN/pg_ctl" -D "$D/d" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
$AS "$BIN/initdb" -D "$D/d" -U postgres -A trust >/dev/null
$AS "$BIN/pg_ctl" -D "$D/d" -o "-k $D -c listen_addresses=''" -w -l "$D/log" start >/dev/null
P="psql -h $D -U postgres -v ON_ERROR_STOP=1 -q"
$P < auth_stub.sql
for f in supabase/migrations/*.sql; do $P < "$f"; done
$P < isolation.sql
echo "DATABASE TESTS PASSED"
