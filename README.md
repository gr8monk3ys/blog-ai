# Blog AI

Drafts long-form blog posts and books in a brand's own voice, and shows each stage of the
writing as it happens.

[Live site](https://blog-ai.vivancedata.com) · [HTTP API](docs/API.md) · [Feature map](docs/feature-map.md) · [Changelog](CHANGELOG.md)

![Blog AI home page: the headline "Drafts your editor doesn't have to rewrite" above a sample draft marked up in red pencil, with a 91% voice match score](docs/screenshot.png)

## The decision that matters

Generation is a pipeline of small LLM calls, never one prompt. A post goes through these stages:

| Stage | What it does | Runs |
|---|---|---|
| Research | Web search, up to 8 cited sources | opt-in, needs a search key |
| Outline | Plans the sections | always |
| Sections | Writes one section at a time, with the voice summary and the research | always |
| Proofread, humanize | Two rewrite passes | on unless you switch them off |
| SEO loop | Scores and rewrites until a threshold is met | opt-in |
| Fact check | Pulls out each claim and checks it | opt-in |

Each stage is a plain function in `apps/api/src/` with its own tests, so a bad stage can be found
and swapped. The generator page streams the stages over server-sent events. A stage that could not
run is named, with the reason, instead of being skipped quietly.

## What it does

- **Brand voice.** Trains on writing you already published, then scores a draft against it for tone,
  vocabulary and style.
- **Books**, written chapter by chapter.
- **Bulk drafts** from a CSV of topics.
- **29 single-purpose tools** for email, SEO, social, naming and rewriting.
- **Export** to Markdown, HTML, text and PDF, or as WordPress blocks and Medium HTML to paste in.
- **A browser extension** that sends selected page text to the API. It is loaded unpacked from
  `apps/extension`.

Free covers 5 drafts a month. Starter is $19 for 50. Pro is $49 for 200, and adds voice training and bulk.

## Run it

Needs Bun 1.4.3 (pinned in `packageManager`), [uv](https://docs.astral.sh/uv/), Python 3.12 and one
LLM API key.

```bash
git clone https://github.com/gr8monk3ys/blog-AI.git && cd blog-AI
bun install
cp .env.example .env                       # set OPENAI_API_KEY and DEV_API_KEY (any string)
cp .env.local.example apps/web/.env.local  # set NEXT_PUBLIC_API_KEY to the same string

(cd apps/api && uv run --env-file ../../.env python server.py)   # API on :8000
bun dev                                                          # web on :3000, second terminal
```

Clerk is optional in development: with no `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` every page is public.
Without `DATABASE_URL`, history, brand profiles and analytics are kept in memory.
[docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) lists every variable.

## How it is put together

```
apps/web/        Next.js 16 app (Clerk auth, Sentry, Neon via route handlers)
apps/api/        FastAPI: app/routes/ are handlers, src/ is the generation logic
apps/extension/  Browser extension
db/migrations/   SQL schema, applied by `bun run db:migrate`
scripts/         migrate, seed, runtime audit, post-deploy health check
```

OpenAI, Anthropic and Gemini (an optional install) sit behind one `generate_text()`. Rate limits,
timeouts, dropped connections and server errors are tried up to three times. A refused request is
tried once. Research uses whichever of SerpApi (or SerpBase), Tavily and Metaphor has a key.

## Limits

- The live site had no search key when its API was last checked (13 October 2026), so research, cited
  sources and the sources behind a fact check were off there.
- Progress is sent over the request that writes the post. If the connection drops, the draft is lost and
  you start again ([ADR 0004](docs/adr/0004-post-stages-over-one-streamed-request.md)).
- Nothing is published for you. Export gives you the text in the right shape; you paste it.

## Development

```bash
bun run lint && bun run type-check && bun run test:run && bun run build   # web
bun run test:e2e                                                          # Playwright
cd apps/api && DEV_MODE=true OPENAI_API_KEY=test uv run pytest -q         # API
```

`bun run verify` runs the web and API checks together. CI (`.github/workflows/ci.yml`) adds per-route
coverage floors, a fresh-install migration test and tests against Postgres 16.

<details>
<summary><b>Test purchase</b>: one command that walks the paid path in Stripe test mode</summary>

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

</details>

<details>
<summary><b>Deploy</b>: what production runs</summary>

Both apps run on Vercel: the web app as project `blog-ai` (https://blog-ai.vivancedata.com) and the
FastAPI backend as project `blog-ai-api` on Vercel's Python runtime (`apps/api/vercel.json`). The
database is on Neon, auth is Clerk (`clerk.vivancedata.com`) and billing is Stripe.
`Dockerfile.backend`, `railway.json` and the GHCR image `deploy.yml` publishes are an alternative
container path, not what production runs. An hourly workflow probes the site's `/api/health` and the
API's `/health`.

More in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/DATABASE.md](docs/DATABASE.md),
[docs/MONITORING.md](docs/MONITORING.md) and [docs/RATE-LIMITING.md](docs/RATE-LIMITING.md).

</details>

## License

AGPL-3.0. See [LICENSE](LICENSE). Made by [Lorenzo Scaturchio](https://lscaturchio.xyz).
