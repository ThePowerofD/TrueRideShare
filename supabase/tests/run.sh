#!/usr/bin/env bash
# Prueba el esquema en una base nueva: stub de Supabase + migraciones + pruebas.
# Uso: DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm run test:db
set -euo pipefail
cd "$(dirname "$0")/../.."

ADMIN_URL="${DATABASE_URL:-postgres://postgres:postgres@localhost:5432/postgres}"
TEST_DB="trs_test"
TEST_URL="${ADMIN_URL%/*}/${TEST_DB}"

psql "$ADMIN_URL" -q -v ON_ERROR_STOP=1 -c "drop database if exists ${TEST_DB} with (force)" -c "create database ${TEST_DB}"

run() { PGOPTIONS="-c search_path=public,extensions" psql "$TEST_URL" -q -X -o /dev/null -v ON_ERROR_STOP=1 -f "$1"; }

run supabase/tests/00_supabase_stub.sql
for f in supabase/migrations/*.sql; do echo "migración: $f"; run "$f"; done
for f in supabase/tests/[1-9]*.sql; do echo "prueba: $f"; run "$f"; done
echo "OK: todas las pruebas de base de datos pasaron"
