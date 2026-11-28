#!/usr/bin/env bash
# Démarre une base PostgreSQL 16 locale (sans Docker) et applique les migrations.
# Usage : bash scripts/local-db.sh [--reset] [--demo]
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
PGDATA="${ADP_PGDATA:-/tmp/adp-pgdata}"
PGPORT="${ADP_PGPORT:-54329}"
RUN=(); [ "$(id -u)" = "0" ] && RUN=(runuser -u postgres --)

if [[ " $* " == *" --reset "* ]] && [ -d "$PGDATA" ]; then
  "${RUN[@]}" "$PGBIN/pg_ctl" -D "$PGDATA" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$PGDATA"
fi
if [ ! -d "$PGDATA" ]; then
  mkdir -p "$PGDATA"; [ "$(id -u)" = "0" ] && chown postgres "$PGDATA"
  "${RUN[@]}" "$PGBIN/initdb" -D "$PGDATA" -U postgres --auth=trust --locale=C.UTF-8 -E UTF8 >/dev/null
fi
if ! "${RUN[@]}" "$PGBIN/pg_ctl" -D "$PGDATA" status >/dev/null 2>&1; then
  "${RUN[@]}" "$PGBIN/pg_ctl" -D "$PGDATA" -o "-p $PGPORT -k /tmp -c listen_addresses=127.0.0.1" -l "$PGDATA/log.txt" -w start >/dev/null
fi
PSQL=(psql -h 127.0.0.1 -p "$PGPORT" -U postgres -v ON_ERROR_STOP=1 -q)
DB="${ADP_PGDB:-adp}"
if [[ " $* " == *" --reset "* ]] || ! "${PSQL[@]}" -d postgres -tAc "select 1 from pg_database where datname='$DB'" | grep -q 1; then
  "${PSQL[@]}" -d postgres -c "drop database if exists $DB" -c "create database $DB"
  "${PSQL[@]}" -d "$DB" -f tests/db/supabase-stub.sql
  for f in supabase/migrations/*.sql; do "${PSQL[@]}" -d "$DB" -f "$f"; done
  if [[ " $* " == *" --demo "* ]]; then
    "${PSQL[@]}" -d "$DB" -c "update app.settings set value = '\"demo\"' where key = 'environment'"
    "${PSQL[@]}" -d "$DB" -f supabase/seed/demo.sql
  fi
fi
echo "postgres://postgres@127.0.0.1:$PGPORT/$DB"
