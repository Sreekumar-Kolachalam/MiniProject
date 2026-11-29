#!/usr/bin/env bash
# Two workers claim at the same time: SKIP LOCKED must give them different jobs.
# Local database only. Inserts two 'lock_test' jobs and deletes them afterwards.
# Stop any running worker (python -m app.worker) first: it would grab the test jobs.
set -euo pipefail
DB="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
case "$DB" in *127.0.0.1*|*localhost*) ;; *) echo "Refusing to run against a non-local database"; exit 1;; esac
PSQL="${PSQL:-psql}"
q() { "$PSQL" "$DB" -v ON_ERROR_STOP=1 -qAt "$@"; }

OUT="$(mktemp)"
cleanup() { q -c "delete from public.jobs where type = 'lock_test'"; rm -f "$OUT"; }
trap cleanup EXIT
q -c "delete from public.jobs where type = 'lock_test'"
if pgrep -f "app.worker" > /dev/null; then
  echo "A worker (python -m app.worker) is running; stop it first, it would take the test jobs."
  exit 1
fi
q -c "insert into public.jobs (type, created_at) values ('lock_test', now() - interval '1 day'), ('lock_test', now() - interval '1 day' + interval '1 s')"

# Worker 1 claims and keeps its transaction (and row lock) open for 3 seconds.
q -c "begin; select id from public.claim_job('worker-1'); select pg_sleep(3); commit;" > "$OUT" &
sleep 1
start=$(date +%s)
w2=$(q -c "select id from public.claim_job('worker-2')")
waited=$(( $(date +%s) - start ))
wait
w1=$(grep -E '^[0-9a-f-]{36}$' "$OUT")

echo "worker-1 got $w1"
echo "worker-2 got $w2 (waited ${waited}s)"
[ -n "$w1" ] && [ -n "$w2" ] || { echo "FAIL: a worker got no job"; exit 1; }
[ "$w1" != "$w2" ] || { echo "FAIL: both workers got the same job"; exit 1; }
[ "$waited" -lt 2 ] || { echo "FAIL: worker-2 waited for worker-1's lock instead of skipping it"; exit 1; }
echo "ok: SKIP LOCKED gave the two workers different jobs without waiting"
