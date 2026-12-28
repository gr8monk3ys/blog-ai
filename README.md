# Blog AI

Generates long-form blog posts and books in a trained brand voice, then publishes them.
Live at https://blog-ai.vivancedata.com. Next.js web app, FastAPI backend, browser extension.

The design decision that matters: generation is a pipeline of small LLM calls, not one
prompt. A post is researched (web search, up to 8 cited sources), outlined, written one
section at a time with the brand voice summary and research context, then proofread and
humanized. Two opt-in stages follow: an SEO loop that rewrites until a score threshold is
met, and a claim-by-claim fact check. Each stage is a plain function in `apps/api/src/` with
its own tests, so a bad stage is diagnosable and swappable. The generator shows each stage as
it happens (server-sent events), and names any stage that couldn't run and why.

Providers (OpenAI, Anthropic, and Gemini as an optional install) sit behind one
`generate_text()`: rate limits, timeouts, dropped connections and server errors are tried up
to three times, refused requests once. Research runs on whichever of SerpApi (or SerpBase),
Tavily and Metaphor has a key.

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

One command walks the paid path in Stripe **test mode**, server-side against the API
it starts on your machine (no browser): a fresh Free user, the Free limit, Checkout
sessions for Starter and Pro, a declined card (`pm_card_chargeDeclined`), paying for Pro
(`pm_card_visa`) with the completed checkout delivered as a signed webhook, voice
training and more drafts on Pro, a billing portal session, cancelling (Pro kept until
the period ends) and a refund (Pro ends at once). It prints `PASSED` or `FAILED` per
step and exits non-zero on any failure.

It needs only a Stripe **test** secret key, which it asks for with hidden input and
refuses unless it starts with `sk_test_`; the key is never printed or saved. It clones
the repo into a temp folder, runs Postgres in Docker on a random `127.0.0.1` port and a
stand-in for the LLM, leaves Clerk, email, Redis and Sentry unset, and removes all of it
on exit. Webhooks are signed with a secret made up for the run, so no Stripe CLI is
needed. The first run creates the test prices `blog_ai_starter_monthly` and
`blog_ai_pro_monthly` and a billing portal configuration through the API (no dashboard
step); later runs reuse them. The test customer is deleted at the end.

Needs Docker (running), `gh` (logged in), git, uv, openssl, curl and about 3 GB free;
`--dry-run` checks all of that and prints the fix for anything missing. From any folder:

```bash
gh api "repos/gr8monk3ys/blog-ai/contents/scripts/purchase-test.sh?ref=main" -H "Accept: application/vnd.github.raw" > ~/blog-ai-purchase-test.sh && bash ~/blog-ai-purchase-test.sh
```

Add `--ref <branch>` to test a branch, `--dry-run` to only check the machine. The driver
is `scripts/purchase_test.py`; its guards are tested in
`apps/api/tests/test_purchase_test_script.py`.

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
