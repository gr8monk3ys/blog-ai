#!/usr/bin/env bash
# Blog AI's paid path, end to end, in Stripe TEST mode, on this machine:
# free user -> free limit -> checkout (Starter, Pro) -> declined card -> pay
# for Pro -> Pro works -> billing portal -> cancel -> refund. One PASSED/FAILED
# line per step; exits non-zero if any step fails.
#
#   bash purchase-test.sh                 # asks for the Stripe test secret key (hidden)
#   bash purchase-test.sh --ref BRANCH    # test a branch instead of main
#   bash purchase-test.sh --dry-run       # checks tools and disk space only; no key, nothing started
#
# Needs only a Stripe TEST secret key (sk_test_...); anything else is refused
# before anything starts, and the key is never printed or saved. Needs Docker
# (running), gh (logged in), git, uv, openssl and curl. It clones the repo into
# a temp folder, starts a throwaway Postgres in Docker on a random 127.0.0.1
# port, a stand-in for the LLM and the API, and removes all of it on exit; it
# never touches an existing folder. Clerk, email, Redis and Sentry stay unset,
# so nothing leaves this machine but Stripe test-mode calls. Stripe objects it
# makes are deleted at the end, except the two test prices (lookup keys
# blog_ai_starter_monthly, blog_ai_pro_monthly) and one billing portal
# configuration, which later runs reuse. Refunds stay in test mode's history.
set -euo pipefail

REPO="gr8monk3ys/blog-ai"
REF="main"
DRY_RUN=""
# Measured Dec 26 2026: clone 18 MB, API venv 219 MB, uv's download cache
# ~220 MB, a uv-managed Python ~100 MB if needed, postgres:16-alpine 414 MB,
# database files ~60 MB: about 1.1 GB. Three times that, for margin.
NEED_MB=3072

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --ref) REF="${2:?--ref needs a branch name}"; shift ;;
    -h | --help) sed -n '2,21p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
  shift
done

# --- Prerequisites, each with the exact fix.
MISSING=""
need() { command -v "$1" >/dev/null 2>&1 || MISSING="$MISSING\n  $1 is missing. Fix: $2"; }
need git "xcode-select --install"
need gh "brew install gh   (or download it from https://cli.github.com)"
need uv "curl -LsSf https://astral.sh/uv/install.sh | sh   (then open a new terminal)"
need openssl "brew install openssl"
need curl "brew install curl"
need docker "install Docker Desktop from https://www.docker.com/products/docker-desktop/"
if command -v docker >/dev/null 2>&1 && ! docker info >/dev/null 2>&1; then
  MISSING="$MISSING\n  Docker is not running. Fix: open -a Docker   (wait for the whale icon to settle, then run this again)"
fi
if command -v gh >/dev/null 2>&1 && ! gh auth status >/dev/null 2>&1; then
  MISSING="$MISSING\n  gh is not logged in. Fix: gh auth login"
fi
if [[ -n "$MISSING" ]]; then
  printf "Not ready yet:%b\n" "$MISSING" >&2
  exit 1
fi

# --- Disk space, on the volume the temp folder (and Docker's image) lands on.
TMP_ROOT="${TMPDIR:-/tmp}"
FREE_MB="$(df -Pk "$TMP_ROOT" | awk 'NR==2 {print int($4 / 1024)}')"
echo "==> Disk: needs ${NEED_MB} MB free in $TMP_ROOT, has ${FREE_MB} MB"
if ((FREE_MB < NEED_MB)); then
  echo "Not enough free disk space: free up $((NEED_MB - FREE_MB)) MB more, then run this again." >&2
  exit 1
fi
echo "==> Prerequisites: git, gh (logged in), uv, openssl, curl, Docker (running)"
if [[ -n "$DRY_RUN" ]]; then
  echo "Dry run: ready. Run without --dry-run to start; it will ask for the Stripe test key."
  exit 0
fi

# --- The key: hidden input, test mode or nothing, never exported to this shell.
KEY="${STRIPE_TEST_SECRET_KEY:-}"
unset STRIPE_TEST_SECRET_KEY
if [[ -z "$KEY" ]]; then
  printf "Stripe TEST secret key (sk_test_..., input hidden): " >/dev/tty
  IFS= read -rs KEY </dev/tty
  printf "\n" >/dev/tty
fi
KEY="${KEY//[[:space:]]/}"
if [[ "$KEY" != sk_test_* ]]; then
  echo "That is not a Stripe test-mode secret key (it must start with sk_test_). Refusing to run." >&2
  exit 1
fi
echo "==> Stripe key: sk_test_**** (test mode)"

# --- Cleanup: the processes, the container and the temp folder.
WORK="$(mktemp -d "$TMP_ROOT/blogai-purchase.XXXXXX")"
PIDS=""
PG_CONTAINER=""
cleanup() {
  local pid
  for pid in $PIDS; do kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null || true; done
  [[ -n "$PG_CONTAINER" ]] && docker rm -f "$PG_CONTAINER" >/dev/null 2>&1 || true
  rm -rf -- "${WORK:?}"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# Prints a log's last lines with the key masked.
show_log() {
  local line
  echo "--- last lines of the $1 log ---"
  tail -40 "$WORK/$1.log" 2>/dev/null | while IFS= read -r line; do echo "${line//$KEY/sk_test_****}"; done
}

# Runs a command with only the variables named here (NAME=value ...), plus PATH
# and HOME. The key goes in through the environment, never on a command line.
run_clean() {
  local assign=()
  while [[ "$1" == *=* ]]; do assign+=("$1"); shift; done
  (
    for v in $(compgen -e); do
      case "$v" in
        PATH | HOME | TMPDIR | USER | LANG | LC_ALL | SSL_CERT_FILE | UV_NATIVE_TLS) ;;
        HTTPS_PROXY | HTTP_PROXY | NO_PROXY | https_proxy | http_proxy | no_proxy) ;; # a proxy, if any
        *) unset "$v" 2>/dev/null || true ;;
      esac
    done
    export STRIPE_SECRET_KEY="$KEY" UV_NO_PROGRESS=1 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
    for a in ${assign[@]+"${assign[@]}"}; do export "${a?}"; done
    exec "$@"
  )
}

# Starts run_clean in the background, in its own process group, logging to $WORK/<name>.log.
start() {
  local name="$1"; shift
  set -m
  run_clean "$@" >"$WORK/$name.log" 2>&1 &
  PIDS="$PIDS $!"
  set +m
}

free_port() {
  local port
  while :; do
    port=$((20000 + RANDOM % 20000))
    (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null || { echo "$port"; return; }
  done
}

echo "==> Clone $REPO@$REF into a temp folder"
gh repo clone "$REPO" "$WORK/blog-ai" -- --quiet --depth 1 --branch "$REF"
ROOT="$WORK/blog-ai"
API_DIR="$ROOT/apps/api"
DRIVER=(uv run --project "$API_DIR" --frozen --quiet python "$ROOT/scripts/purchase_test.py")

echo "==> Install the API's locked dependencies (uv)"
(cd "$API_DIR" && run_clean uv sync --frozen --quiet)

echo "==> Stripe test prices and billing portal"
SETUP_OUT="$(cd "$WORK" && run_clean "${DRIVER[@]}" setup)" || { echo "Stripe setup failed (see above)." >&2; exit 1; }
STRIPE_PRICE_ID_STARTER="" STRIPE_PRICE_ID_PRO="" PORTAL_ID=""
while IFS='=' read -r name value; do
  case "$name" in
    STRIPE_PRICE_ID_STARTER) STRIPE_PRICE_ID_STARTER="$value" ;;
    STRIPE_PRICE_ID_PRO) STRIPE_PRICE_ID_PRO="$value" ;;
    STRIPE_BILLING_PORTAL_CONFIGURATION_ID) PORTAL_ID="$value" ;;
  esac
done <<<"$SETUP_OUT"
[[ -n "$STRIPE_PRICE_ID_STARTER" && -n "$STRIPE_PRICE_ID_PRO" && -n "$PORTAL_ID" ]] || {
  echo "Stripe setup returned no prices or portal." >&2; exit 1; }
echo "    Starter $STRIPE_PRICE_ID_STARTER, Pro $STRIPE_PRICE_ID_PRO, portal $PORTAL_ID"

echo "==> Throwaway Postgres (Docker, random 127.0.0.1 port)"
PG_CONTAINER="blogai-purchase-pg-$$"
docker run -d --rm --name "$PG_CONTAINER" -e POSTGRES_USER=blogai -e POSTGRES_PASSWORD=purchase \
  -e POSTGRES_DB=blogai -p 127.0.0.1::5432 postgres:16-alpine >/dev/null
PG_PORT="$(docker port "$PG_CONTAINER" 5432/tcp | head -1 | sed 's/.*://')"
PG_READY=""
for _ in $(seq 60); do
  docker exec "$PG_CONTAINER" pg_isready -U blogai -d blogai -h 127.0.0.1 >/dev/null 2>&1 && { PG_READY=1; break; }
  sleep 1
done
[[ -n "$PG_READY" ]] || { echo "Postgres not ready after 60s." >&2; docker logs --tail 40 "$PG_CONTAINER" >&2; exit 1; }
DATABASE_URL="postgresql://blogai:purchase@127.0.0.1:$PG_PORT/blogai"
for f in "$ROOT"/db/migrations/*.sql; do
  docker exec -i "$PG_CONTAINER" psql -U blogai -d blogai -v ON_ERROR_STOP=1 -q <"$f" >/dev/null 2>"$WORK/migrate.log" \
    || { echo "Migration $(basename "$f") failed:" >&2; cat "$WORK/migrate.log" >&2; exit 1; }
done
echo "    127.0.0.1:$PG_PORT, migrated"

LLM_PORT="$(free_port)"
API_PORT="$(free_port)"
API_URL="http://127.0.0.1:$API_PORT"
WEBHOOK_SECRET="whsec_$(openssl rand -hex 24)"

echo "==> Stand-in LLM and the API ($API_URL); Clerk, email, Redis and Sentry unset"
start llm "${DRIVER[@]}" llm "$LLM_PORT"
start api ENVIRONMENT=development DATABASE_URL="$DATABASE_URL" ALLOWED_ORIGINS=http://localhost:3000 \
  OPENAI_API_KEY=sk-purchase-test-stand-in OPENAI_BASE_URL="http://127.0.0.1:$LLM_PORT/v1" \
  LLM_RATE_LIMIT_PER_MINUTE=1000 RATE_LIMIT_ENABLED=false \
  STRIPE_WEBHOOK_SECRET="$WEBHOOK_SECRET" STRIPE_BILLING_PORTAL_CONFIGURATION_ID="$PORTAL_ID" \
  STRIPE_PRICE_ID_STARTER="$STRIPE_PRICE_ID_STARTER" STRIPE_PRICE_ID_PRO="$STRIPE_PRICE_ID_PRO" \
  uv run --project "$API_DIR" --frozen --quiet --directory "$API_DIR" \
  uvicorn server:app --host 127.0.0.1 --port "$API_PORT"
API_READY=""
for _ in $(seq 180); do
  [[ "$(curl -s -o /dev/null -w '%{http_code}' "$API_URL/health" || true)" == 200 ]] && { API_READY=1; break; }
  sleep 1
done
[[ -n "$API_READY" ]] || { echo "The API did not start within 180s." >&2; show_log api >&2; exit 1; }

echo "==> Purchase test"
set +e
(cd "$WORK" && run_clean PURCHASE_API_URL="$API_URL" DATABASE_URL="$DATABASE_URL" \
  STRIPE_WEBHOOK_SECRET="$WEBHOOK_SECRET" \
  STRIPE_PRICE_ID_STARTER="$STRIPE_PRICE_ID_STARTER" STRIPE_PRICE_ID_PRO="$STRIPE_PRICE_ID_PRO" \
  "${DRIVER[@]}" run)
status=$?
set -e
[[ $status -eq 0 ]] || show_log api
exit "$status"
