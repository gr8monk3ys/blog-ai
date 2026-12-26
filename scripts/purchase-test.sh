#!/usr/bin/env bash
# Blog AI's paid path, end to end, in Stripe TEST mode on this machine:
# sign up -> free limit -> declined card -> pay for Pro -> Pro feature ->
# cancel in the billing portal -> refund. One PASSED/FAILED line per step.
#
#   STRIPE_TEST_SECRET_KEY=sk_test_... CLERK_TEST_SECRET_KEY=sk_test_... scripts/purchase-test.sh
#   scripts/purchase-test.sh --dry-run    # checks the tools it needs; no keys, nothing started
#
# Optional: CLERK_TEST_PUBLISHABLE_KEY (pk_test_...), default the blog-ai
# development instance's key from .github/workflows/ci.yml.
#
# It starts a throwaway Postgres, a stand-in for the LLM, the API, the web app
# and `stripe listen`, all on 127.0.0.1/localhost, and stops and removes all of
# them on exit. The servers get only the values this script passes: no .env file is read,
# so nothing reaches production, a real LLM, email or Sentry. Live keys are
# refused before anything starts. Stripe objects it makes are deleted at the
# end, except the two test prices (lookup keys blog_ai_starter_monthly and
# blog_ai_pro_monthly), which later runs reuse.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="$ROOT/apps/web"
API_DIR="$ROOT/apps/api"
DEV_CLERK_PK="pk_test_d29ya2luZy1vcG9zc3VtLTM1MzEuY2xlcmsuYWNjb3VudHMuZGV2JA"

DRY_RUN=""
case "${1:-}" in
  --dry-run) DRY_RUN=1 ;;
  -h | --help) sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
  "") ;;
  *) echo "Unknown option: $1 (try --help)" >&2; exit 2 ;;
esac

# --- Test mode or nothing: checked before any network, process or file work.
CLERK_PK="${CLERK_TEST_PUBLISHABLE_KEY:-$DEV_CLERK_PK}"
if [[ -z "$DRY_RUN" ]]; then
  [[ "${STRIPE_TEST_SECRET_KEY:-}" == sk_test_* ]] || {
    echo "STRIPE_TEST_SECRET_KEY must be a Stripe test-mode secret key (sk_test_...). Refusing to run." >&2; exit 1; }
  [[ "${CLERK_TEST_SECRET_KEY:-}" == sk_test_* ]] || {
    echo "CLERK_TEST_SECRET_KEY must be a Clerk development secret key (sk_test_...). Refusing to run." >&2; exit 1; }
  [[ "$CLERK_PK" == pk_test_* ]] || {
    echo "CLERK_TEST_PUBLISHABLE_KEY must be a Clerk development key (pk_test_...). Refusing to run." >&2; exit 1; }
fi

# --- Prerequisites
MISSING=""
need() { command -v "$1" >/dev/null 2>&1 || MISSING="$MISSING\n  $1: $2"; }
need bun "curl -fsSL https://bun.sh/install | bash"
need uv "brew install uv"
need curl "brew install curl"
need stripe "brew install stripe/stripe-cli/stripe"

# Postgres: local binaries if there are any (Homebrew's postgresql@16 is keg-only), else Docker.
PG_BIN=""
for dir in "" /opt/homebrew/opt/postgresql@17/bin /opt/homebrew/opt/postgresql@16/bin \
  /usr/local/opt/postgresql@17/bin /usr/local/opt/postgresql@16/bin \
  /Applications/Postgres.app/Contents/Versions/latest/bin; do
  if [[ -z "$dir" ]]; then
    command -v initdb >/dev/null 2>&1 && command -v pg_ctl >/dev/null 2>&1 \
      && command -v psql >/dev/null 2>&1 && PG_BIN="$(dirname "$(command -v initdb)")"
  elif [[ -x "$dir/initdb" && -x "$dir/pg_ctl" && -x "$dir/psql" ]]; then
    PG_BIN="$dir"
  fi
  [[ -n "$PG_BIN" ]] && break
done
PG_MODE=""
if [[ -n "$PG_BIN" && "$(id -u)" != 0 ]]; then
  PG_MODE=local
elif command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  PG_MODE=docker
else
  MISSING="$MISSING\n  postgres: brew install postgresql@16   (or start Docker Desktop)"
fi

if [[ -n "$MISSING" ]]; then
  printf "Missing tools. Install them, then run this again:%b\n" "$MISSING" >&2
  exit 1
fi
echo "==> Prerequisites: bun, uv, curl, stripe CLI, Postgres ($PG_MODE${PG_BIN:+, $PG_BIN})"
if [[ -n "$DRY_RUN" ]]; then
  echo "Dry run: everything this test needs is installed. Set STRIPE_TEST_SECRET_KEY and CLERK_TEST_SECRET_KEY to run it."
  exit 0
fi

# --- Cleanup: every process group started below, the database and the temp dir.
WORK="$(mktemp -d "${TMPDIR:-/tmp}/blogai-purchase.XXXXXX")"
PIDS=""
PG_CONTAINER=""
cleanup() {
  local pid
  for pid in $PIDS; do kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null || true; done
  if [[ "$PG_MODE" == local && -d "$WORK/pg" ]]; then
    "$PG_BIN/pg_ctl" -D "$WORK/pg" -m immediate stop >/dev/null 2>&1 || true
  fi
  [[ -n "$PG_CONTAINER" ]] && docker rm -f "$PG_CONTAINER" >/dev/null 2>&1 || true
  rm -rf -- "${WORK:?}"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# Runs a command from a directory, in the background and in its own process
# group, logging to $WORK/<name>.log. (BSD env on macOS has no -C.)
start() {
  local name="$1" dir="$2"; shift 2
  set -m
  (cd "$dir" && exec "$@") >"$WORK/$name.log" 2>&1 &
  PIDS="$PIDS $!"
  set +m
}

# Waits up to $2 seconds for a URL to answer; shows the server's log if it never does.
wait_for() {
  local url="$1" seconds="$2" name="$3" i
  for ((i = 0; i < seconds; i++)); do
    [[ "$(curl -s -o /dev/null -w '%{http_code}' "$url" || true)" =~ ^[234] ]] && return 0
    sleep 1
  done
  echo "$name did not answer at $url within ${seconds}s. Last lines of its log:" >&2
  tail -40 "$WORK/$name.log" >&2 || true
  exit 1
}

# A free local port (macOS has no shuf).
free_port() {
  local port
  while :; do
    port=$((20000 + RANDOM % 20000))
    (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null || { echo "$port"; return; }
  done
}

cd "$ROOT"
echo "==> Install dependencies (locked)"
bun install --frozen-lockfile >/dev/null
(cd "$API_DIR" && uv sync --frozen --quiet)
(cd "$WEB_DIR" && bunx playwright install chromium >/dev/null)

echo "==> Stripe test prices and portal, Clerk issuer"
# Only these keys are taken from the helper's output.
SETUP_OUT="$(cd "$WEB_DIR" && env -i PATH="$PATH" HOME="$HOME" \
  STRIPE_TEST_SECRET_KEY="$STRIPE_TEST_SECRET_KEY" NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="$CLERK_PK" \
  bun e2e/purchase/setup.ts)"
STRIPE_PRICE_ID_STARTER="" STRIPE_PRICE_ID_PRO="" CLERK_JWT_ISSUER="" CLERK_JWKS_URL=""
while IFS='=' read -r key value; do
  case "$key" in
    STRIPE_PRICE_ID_STARTER) STRIPE_PRICE_ID_STARTER="$value" ;;
    STRIPE_PRICE_ID_PRO) STRIPE_PRICE_ID_PRO="$value" ;;
    CLERK_JWT_ISSUER) CLERK_JWT_ISSUER="$value" ;;
    CLERK_JWKS_URL) CLERK_JWKS_URL="$value" ;;
  esac
done <<<"$SETUP_OUT"
echo "    Starter $STRIPE_PRICE_ID_STARTER, Pro $STRIPE_PRICE_ID_PRO, Clerk $CLERK_JWT_ISSUER"

PG_PORT="$(free_port)" LLM_PORT="$(free_port)" API_PORT="$(free_port)" WEB_PORT="$(free_port)"
API_URL="http://127.0.0.1:$API_PORT"
WEB_URL="http://localhost:$WEB_PORT"

echo "==> Throwaway Postgres ($PG_MODE, 127.0.0.1:$PG_PORT)"
if [[ "$PG_MODE" == local ]]; then
  "$PG_BIN/initdb" -D "$WORK/pg" -U blogai --auth=trust -E UTF8 >/dev/null
  "$PG_BIN/pg_ctl" -D "$WORK/pg" -l "$WORK/postgres.log" -w \
    -o "-p $PG_PORT -k $WORK -c listen_addresses=127.0.0.1" start >/dev/null
  "$PG_BIN/psql" -h 127.0.0.1 -p "$PG_PORT" -U blogai -d postgres -qc "CREATE DATABASE blogai"
  psql_run() { "$PG_BIN/psql" -h 127.0.0.1 -p "$PG_PORT" -U blogai -d blogai -v ON_ERROR_STOP=1 -q; }
  DATABASE_URL="postgresql://blogai@127.0.0.1:$PG_PORT/blogai"
else
  PG_CONTAINER="blogai-purchase-pg-$$"
  docker run -d --rm --name "$PG_CONTAINER" -e POSTGRES_USER=blogai -e POSTGRES_PASSWORD=purchase \
    -e POSTGRES_DB=blogai -p "127.0.0.1:$PG_PORT:5432" postgres:16-alpine >/dev/null
  for ((i = 0; i < 60; i++)); do
    docker exec "$PG_CONTAINER" pg_isready -U blogai -d blogai -h 127.0.0.1 >/dev/null 2>&1 && break
    sleep 1
  done
  psql_run() { docker exec -i "$PG_CONTAINER" psql -U blogai -d blogai -v ON_ERROR_STOP=1 -q; }
  DATABASE_URL="postgresql://blogai:purchase@127.0.0.1:$PG_PORT/blogai"
fi
for f in "$ROOT"/db/migrations/*.sql; do
  psql_run <"$f" >/dev/null 2>"$WORK/migrate.log" || { echo "Migration $f failed:" >&2; cat "$WORK/migrate.log" >&2; exit 1; }
done

echo "==> Stand-in LLM ($LLM_PORT) and stripe listen"
start llm "$WEB_DIR" bun e2e/purchase/mock-llm.ts "$LLM_PORT"
STRIPE_WEBHOOK_SECRET="$(stripe listen --api-key "$STRIPE_TEST_SECRET_KEY" --print-secret)"
start stripe "$WORK" stripe listen --api-key "$STRIPE_TEST_SECRET_KEY" \
  --forward-to "$API_URL/api/payments/webhook"
for ((i = 0; i < 30; i++)); do grep -q "Ready" "$WORK/stripe.log" 2>/dev/null && break; sleep 1; done
grep -q "Ready" "$WORK/stripe.log" || { echo "stripe listen did not start:" >&2; cat "$WORK/stripe.log" >&2; exit 1; }

echo "==> API ($API_URL)"
mkdir -p "$WORK/api"
# Run from an empty directory: the API's settings would otherwise read apps/api/.env.
start api "$WORK/api" env -i PATH="$PATH" HOME="$HOME" \
  ENVIRONMENT=development DATABASE_URL="$DATABASE_URL" ALLOWED_ORIGINS="$WEB_URL" \
  OPENAI_API_KEY=sk-purchase-test-stand-in OPENAI_BASE_URL="http://127.0.0.1:$LLM_PORT/v1" \
  LLM_RATE_LIMIT_PER_MINUTE=1000 \
  STRIPE_SECRET_KEY="$STRIPE_TEST_SECRET_KEY" STRIPE_WEBHOOK_SECRET="$STRIPE_WEBHOOK_SECRET" \
  STRIPE_PRICE_ID_STARTER="$STRIPE_PRICE_ID_STARTER" STRIPE_PRICE_ID_PRO="$STRIPE_PRICE_ID_PRO" \
  CLERK_JWT_ISSUER="$CLERK_JWT_ISSUER" CLERK_JWKS_URL="$CLERK_JWKS_URL" \
  uv run --project "$API_DIR" --frozen uvicorn server:app --app-dir "$API_DIR" \
  --host 127.0.0.1 --port "$API_PORT"
wait_for "$API_URL/health" 120 api

echo "==> Web app ($WEB_URL)"
# __NEXT_PROCESSED_ENV stops next dev loading apps/web/.env* (which may hold production values).
start web "$WEB_DIR" env -i PATH="$PATH" HOME="$HOME" __NEXT_PROCESSED_ENV=true \
  NEXT_PUBLIC_API_URL="$API_URL" NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="$CLERK_PK" \
  CLERK_SECRET_KEY="$CLERK_TEST_SECRET_KEY" NEXT_TELEMETRY_DISABLED=1 SUPPRESS_PROXY_AUTH_WARNING=1 \
  bun run dev -- -H localhost -p "$WEB_PORT" --webpack
wait_for "$WEB_URL/api/health" 240 web

echo "==> Purchase test"
set +e
(cd "$WEB_DIR" && env -i PATH="$PATH" HOME="$HOME" \
  PURCHASE_BASE_URL="$WEB_URL" PURCHASE_API_URL="$API_URL" \
  STRIPE_TEST_SECRET_KEY="$STRIPE_TEST_SECRET_KEY" CLERK_SECRET_KEY="$CLERK_TEST_SECRET_KEY" \
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="$CLERK_PK" \
  bunx playwright test -c playwright.purchase.config.ts)
status=$?
set -e
if [[ $status -ne 0 ]]; then
  for name in api web stripe; do
    echo "--- last lines of the $name log ---"
    tail -30 "$WORK/$name.log" || true
  done
  echo "Screenshots and traces of the failed step: apps/web/test-results/purchase/"
fi
exit "$status"
