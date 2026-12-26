# Blog AI

Generates long-form blog posts and books in a trained brand voice, then publishes them.
Live at https://blog-ai.vivancedata.com. Next.js web app, FastAPI backend, browser extension.

The design decision that matters: generation is a pipeline of small LLM calls, not one
prompt. A post is researched (web search, up to 8 cited sources), outlined, written one
section at a time with the brand voice summary and research context, then proofread and
humanized. Two opt-in stages follow: an SEO loop that rewrites until a score threshold is
met, and a claim-by-claim fact check. Each stage is a plain function in `apps/api/src/` with its own tests, so a bad stage is
diagnosable and swappable. Providers (OpenAI, Anthropic, Gemini) sit behind one
`generate_text()` with retries and per-operation rate limits.

![Blog AI homepage](docs/screenshot.png)

## Layout

```
apps/web/        Next.js 16 app (Clerk auth, Sentry, Neon via route handlers)
apps/api/        FastAPI: app/routes/ are handlers, src/ is the generation logic
apps/extension/  Browser extension
db/migrations/   SQL schema, applied by `bun run db:migrate`
scripts/         migrate, seed, runtime audit, post-deploy health check
```

## Run locally

Needs Bun 1.4.3 (the pinned version; see `packageManager`), Python 3.12, and one LLM API key.

```bash
git clone https://github.com/gr8monk3ys/blog-AI.git && cd blog-AI
bun install
cp .env.example .env                       # set OPENAI_API_KEY (or another provider key)
cp .env.local.example apps/web/.env.local  # NEXT_PUBLIC_API_URL=http://localhost:8000

cd apps/api
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python server.py                           # API on :8000

cd ../.. && bun dev                        # web on :3000
```

Clerk is optional in development: with no `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` every route
is public. Without `DATABASE_URL`, history, brand profiles, and analytics fall back to
in-memory storage. See [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) for the full list.

## Test

```bash
bun run lint && bun run type-check && bun run test:run && bun run build   # web
bun run test:e2e                                                          # Playwright
cd apps/api && DEV_MODE=true OPENAI_API_KEY=test pytest -q                # API
```

CI (`.github/workflows/ci.yml`) runs all of the above plus per-route coverage floors,
a fresh-install migration smoke test, and DB-backed tests against Postgres 16.

## Test purchase

One command walks the paid path in a real browser, in Stripe **test mode**, against
servers it starts on your machine: sign up, use up the free plan, a declined card
(4000 0000 0000 0002), pay for Pro with 4242 4242 4242 4242, train-a-voice unlocked,
cancel in the billing portal, refund. It prints `PASSED` or `FAILED` per step and exits
non-zero on any failure. No real card is charged: it refuses anything but `sk_test_` /
`pk_test_` keys, reads no `.env` file, and deletes the test customer and Clerk user it
made.

Needs bun, uv, the Stripe CLI and Postgres (local binaries or Docker). Check first:

```bash
scripts/purchase-test.sh --dry-run
brew install stripe/stripe-cli/stripe postgresql@16    # if it lists either as missing
```

Then, with the Stripe **test** secret key and the blog-ai Clerk **development** secret key:

```bash
STRIPE_TEST_SECRET_KEY=sk_test_... CLERK_TEST_SECRET_KEY=sk_test_... scripts/purchase-test.sh
```

The first run creates the test prices `blog_ai_starter_monthly` and
`blog_ai_pro_monthly` and reuses them after that. The cancel step needs the customer
portal saved once in test mode (Stripe Dashboard, Settings, Billing, Customer portal,
Save); the script says so if it isn't. A failed step leaves its screenshot and trace in
`apps/web/test-results/purchase/`.

## Deploy

Both apps run on Vercel: the web app as project `blog-ai`
(https://blog-ai.vivancedata.com) and the FastAPI backend as project `blog-ai-api` on
Vercel's Python runtime (`apps/api/vercel.json`). Database on Neon, auth Clerk
(`clerk.vivancedata.com`), billing Stripe. `Dockerfile.backend` / `railway.json` and the
GHCR image `deploy.yml` publishes are an alternative container path, not what production
runs. An hourly workflow probes the site's `/api/health` and the API's `/health`. Details
in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), env in [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md),
schema in [docs/DATABASE.md](docs/DATABASE.md), HTTP API in [docs/API.md](docs/API.md).

## License

AGPL-3.0. See [LICENSE](LICENSE).
