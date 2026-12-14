---
version: 1
slug: "app-homepageclient-tsx"
primary_target: "app/HomePageClient.tsx"
related_targets: ["app/pricing/PricingPageClient.tsx"]
---

# Home + pricing (Persuade)

Scope: `/` and `/pricing`; the rest of `apps/web` inherits the new tokens without layout changes.
Audience: founders, consultants and lean marketing teams who already use AI writing and hate how generic it sounds.
Action: run the free voice check without an account, then sign up (Free = 3 posts).
Proof: only what the pipeline does mechanically; no customers, testimonials or usage numbers exist.
Pricing: Free 3 posts, Creator $29/mo (20 posts, 1 voice), Team $99/mo (60 posts, 5 voices, bulk, seats). Prices are not in Stripe yet.

## Direction contract

THESIS: Blog AI is the place your brand voice is written down as a standard and every post is checked against it. Refuses the AI-writer hero (gradient, split screenshot, logo bar, three feature cards) and the cream-paper manuscript it replaces.

OWN-WORLD: A corporate identity standards manual. Pure white pages, near-black text, one ultramarine (#2433ff) field that owns whole regions, light grey for specimen blocks. A 12-column grid with visible hairline rules; section numbers (1.0, 2.0) because the manual's numbering is its navigation. One neo-grotesque family in two weights, set big and tight; tabular figures for every number. Square corners, no shadows, no rounded cards. Do/Don't columns as the voice-rule pattern.

STORY: The visitor sees their voice treated as a spec, checks one draft for free and gets a score, understands the five-stage pipeline as the manual's chapters, then picks a plan priced per post.

FIRST VIEWPORT: Manual running head across the top (name, chapter tabs 1.0–3.0, Start free). Left 7 columns: giant ultramarine "1.0", then the headline at roughly 64–72px, one paragraph, a Do/Don't rule table. Right 5 columns: a full-height ultramarine panel, "1.1 Check a draft", holding the working free voice-check form (sample, draft, Score it). Start free sits in the running head and under the result.

FORM: Brand Standards Manual, position 1 on the ordered list (Impeccable's pick, chosen by the user over the roll). seed:5eeff831fe47793c

SIGNATURE: The score returns as a spec sheet: the score in very large tabular figures, then tone, vocabulary and structure rows, each with a measured value and a pass or fail mark against the standard.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
