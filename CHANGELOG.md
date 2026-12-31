# Changelog

## [1.4.1](https://github.com/gr8monk3ys/blog-ai/compare/v1.4.0...v1.4.1) (2026-12-31)


### Bug Fixes

* **web:** keep sign-in on the app's own pages and fit the card on phones ([#333](https://github.com/gr8monk3ys/blog-ai/issues/333)) ([3fe4b32](https://github.com/gr8monk3ys/blog-ai/commit/3fe4b32f67ff2a1256c34ad5570350c9026aa031))

## [1.4.0](https://github.com/gr8monk3ys/blog-ai/compare/v1.3.0...v1.4.0) (2026-12-29)


### Features

* let people delete their account from Settings ([#331](https://github.com/gr8monk3ys/blog-ai/issues/331)) ([6255c9f](https://github.com/gr8monk3ys/blog-ai/commit/6255c9f31baf0e03e346a14cc1ef72ad875fba4c))
* show each writing stage live, keep sources, and retry provider failures ([#324](https://github.com/gr8monk3ys/blog-ai/issues/324)) ([bf3e039](https://github.com/gr8monk3ys/blog-ai/commit/bf3e03958173cccd4632a75ca50913515eb671d2))


### Bug Fixes

* **api:** replace the shut-down OpenAI and Gemini models, images included ([#316](https://github.com/gr8monk3ys/blog-ai/issues/316)) ([16dabbb](https://github.com/gr8monk3ys/blog-ai/commit/16dabbbf1e8c937f34b7725fdd2108cd44eeb25b))
* **api:** reuse the Stripe customer a checkout made instead of searching for it ([#330](https://github.com/gr8monk3ys/blog-ai/issues/330)) ([9d4ce0b](https://github.com/gr8monk3ys/blog-ai/commit/9d4ce0b32d886294e674f1cfc0213d084ae95f43))
* **api:** scope chat conversations to their owner ([#323](https://github.com/gr8monk3ys/blog-ai/issues/323)) ([6aa5dea](https://github.com/gr8monk3ys/blog-ai/commit/6aa5deac54315b4949367997f79271395b77e4d6))
* **api:** stop drawing a picture no page shows for every article and book ([#317](https://github.com/gr8monk3ys/blog-ai/issues/317)) ([0e39dcc](https://github.com/gr8monk3ys/blog-ai/commit/0e39dccc5a79319b041f288da4df998f1f3a7262))
* no sign-in walls for strangers on the home page; renewal terms beside the plans ([b5cc6d2](https://github.com/gr8monk3ys/blog-ai/commit/b5cc6d270cefc2646ec04d9196a2a5e33e2ee516))
* **web:** end onboarding at the generator every plan can use ([#321](https://github.com/gr8monk3ys/blog-ai/issues/321)) ([5a038aa](https://github.com/gr8monk3ys/blog-ai/commit/5a038aa574d5891082738bc41fbb17da4bb2c16c))
* **web:** keep the paragraphs of a finished draft apart ([#318](https://github.com/gr8monk3ys/blog-ai/issues/318)) ([270e912](https://github.com/gr8monk3ys/blog-ai/commit/270e9120a74b5c705b385323c57084ce09c2d58e))
* **web:** save posts from the main generator to History ([#319](https://github.com/gr8monk3ys/blog-ai/issues/319)) ([a08c581](https://github.com/gr8monk3ys/blog-ai/commit/a08c58161611bacca57548f0a56d9e3f12380a56))
* **web:** stop showing paying users features this deployment can't serve ([#326](https://github.com/gr8monk3ys/blog-ai/issues/326)) ([3851a86](https://github.com/gr8monk3ys/blog-ai/commit/3851a864b9e5db0431dbccb7acc49607fee86b76))
* **web:** stop telling writers a team was notified ([#325](https://github.com/gr8monk3ys/blog-ai/issues/325)) ([f6168fe](https://github.com/gr8monk3ys/blog-ai/commit/f6168fe06c04f2c16685072960f4a02bb9db0ae7))

## [1.3.0](https://github.com/gr8monk3ys/blog-ai/compare/v1.2.0...v1.3.0) (2026-12-23)


### Features

* thank first paying customers and log them to the customers sheet, landed on top of [#305](https://github.com/gr8monk3ys/blog-ai/issues/305) ([#307](https://github.com/gr8monk3ys/blog-ai/issues/307), [#310](https://github.com/gr8monk3ys/blog-ai/issues/310)) ([103bfb5](https://github.com/gr8monk3ys/blog-ai/commit/103bfb51efc884cab3d0e4dad224b2ec49d0d75e))
* **web:** redesign every page as a paste-up board ([#312](https://github.com/gr8monk3ys/blog-ai/issues/312)) ([9483b58](https://github.com/gr8monk3ys/blog-ai/commit/9483b5845c4f64d08b12a9e04be730ff66cfc23f))


### Bug Fixes

* **api:** grant paid tiers only on payment, with property tests ([#305](https://github.com/gr8monk3ys/blog-ai/issues/305)) ([5c22e36](https://github.com/gr8monk3ys/blog-ai/commit/5c22e36332116f6096901230b1cddc8db835eb18))
* local end-to-end sweep (pricing and sign-up flow, blog nav, crashes), landed on top of [#305](https://github.com/gr8monk3ys/blog-ai/issues/305) ([#306](https://github.com/gr8monk3ys/blog-ai/issues/306), [#309](https://github.com/gr8monk3ys/blog-ai/issues/309)) ([cfa75bc](https://github.com/gr8monk3ys/blog-ai/commit/cfa75bc7f3ba3787a604c251d8a30220dbdaee6b))

## [1.2.0](https://github.com/gr8monk3ys/blog-ai/compare/v1.1.2...v1.2.0) (2026-12-13)


### Features

* **seo:** canonicals, AI-crawler robots, JSON-LD and llms.txt ([#298](https://github.com/gr8monk3ys/blog-ai/issues/298)) ([5efab4a](https://github.com/gr8monk3ys/blog-ai/commit/5efab4a1042aa25040e36d0d8df5b5714818970d))
* **web:** propose the proofing desk identity for the landing page ([#299](https://github.com/gr8monk3ys/blog-ai/issues/299)) ([c1bf6d3](https://github.com/gr8monk3ys/blog-ai/commit/c1bf6d33540b70c5c9be2110fd37a7d9a725d632))
* **web:** show the narrated demo video under the homepage hero ([#302](https://github.com/gr8monk3ys/blog-ai/issues/302)) ([6423d6c](https://github.com/gr8monk3ys/blog-ai/commit/6423d6c047cb6307b4dcc29004c613060d13384f))


### Performance

* **web:** bring the home document back under its byte budget ([#301](https://github.com/gr8monk3ys/blog-ai/issues/301)) ([3bcaa88](https://github.com/gr8monk3ys/blog-ai/commit/3bcaa88406c1b91c1f404243ff4c317edcdf27df))

## [1.1.2](https://github.com/gr8monk3ys/blog-ai/compare/v1.1.1...v1.1.2) (2026-12-10)


### Bug Fixes

* **web:** stop advertising research, fact-checking and images the API can't do ([#290](https://github.com/gr8monk3ys/blog-ai/issues/290)) ([ede7d81](https://github.com/gr8monk3ys/blog-ai/commit/ede7d819d3aa95cba741f67ee946dd90f1efd067))

## [1.1.1](https://github.com/gr8monk3ys/blog-ai/compare/v1.1.0...v1.1.1) (2026-12-08)


### Bug Fixes

* **ci:** deploy watchdog recognises Vercel's per-project environments ([#285](https://github.com/gr8monk3ys/blog-ai/issues/285)) ([09addfe](https://github.com/gr8monk3ys/blog-ai/commit/09addfebbaa56e279b2d3979b0227c9d9a343b24))

## [1.1.0](https://github.com/gr8monk3ys/blog-ai/compare/v1.0.0...v1.1.0) (2026-12-08)


### Features

* make Claude the default text provider; gate images and KB on their keys ([#270](https://github.com/gr8monk3ys/blog-ai/issues/270)) ([3cc4756](https://github.com/gr8monk3ys/blog-ai/commit/3cc4756f9cf1e8dc2f0b0761181573074e289db2))

## [1.0.0](https://github.com/gr8monk3ys/blog-AI/compare/v0.2.2...v1.0.0) (2026-12-02)


### ⚠ BREAKING CHANGES

* **auth:** production needs BETTER_AUTH_SECRET, BETTER_AUTH_URL, RESEND_API_KEY and EMAIL_FROM on the web app, AUTH_JWKS_URL, AUTH_JWT_ISSUER and AUTH_JWT_AUDIENCE on the API, and migration 011 applied. Existing Clerk accounts are not migrated.

### Features

* **auth:** replace Clerk with Better Auth; move to blog-ai.lscaturchio.xyz ([#261](https://github.com/gr8monk3ys/blog-AI/issues/261)) ([272b326](https://github.com/gr8monk3ys/blog-AI/commit/272b326e2b632796f25d00e9fc67268ec754b37e))
* serve the FastAPI app from the web project under /backend ([#265](https://github.com/gr8monk3ys/blog-AI/issues/265)) ([ab6141f](https://github.com/gr8monk3ys/blog-AI/commit/ab6141f4286bbaaf0989aef1a9c560b770818e5c))


### Bug Fixes

* **api:** default Claude to claude-sonnet-5-5 and drop settings current models reject ([#268](https://github.com/gr8monk3ys/blog-AI/issues/268)) ([478373e](https://github.com/gr8monk3ys/blog-AI/commit/478373e170a0b1ab82a0b6ba140ca01c13ea09a0))


### Reverts

* keep Clerk (undo Better Auth migration [#261](https://github.com/gr8monk3ys/blog-AI/issues/261)) ([#269](https://github.com/gr8monk3ys/blog-AI/issues/269)) ([ec310a8](https://github.com/gr8monk3ys/blog-AI/commit/ec310a8f31d2764780c9ac427e7affabab46a5de))

## [0.2.2](https://github.com/gr8monk3ys/blog-AI/compare/v0.2.1...v0.2.2) (2026-11-25)


### Bug Fixes

* **api:** keep API keys and conversations in Postgres when DATABASE_URL is set ([#257](https://github.com/gr8monk3ys/blog-AI/issues/257)) ([375b463](https://github.com/gr8monk3ys/blog-AI/commit/375b46362762543d5698afc45db6e788dba9e922))
* keep query strings out of Vercel Analytics ([#244](https://github.com/gr8monk3ys/blog-AI/issues/244)) ([f02cfc3](https://github.com/gr8monk3ys/blog-AI/commit/f02cfc38b0470b238fd0425e35a524695f7001cc))
* **pricing:** gate research copy on capability and show checkout unavailable ([#256](https://github.com/gr8monk3ys/blog-AI/issues/256)) ([02c4982](https://github.com/gr8monk3ys/blog-AI/commit/02c4982c18190736c996ccd362de7a973e50bd45))
* **seo:** list only public pages in the sitemap ([#248](https://github.com/gr8monk3ys/blog-AI/issues/248)) ([fceffe1](https://github.com/gr8monk3ys/blog-AI/commit/fceffe1ac846220b8689321ef9b9db8d2b15381c))
* site-wide crash with Clerk 7, Stripe webhooks failing, usage never recorded ([#247](https://github.com/gr8monk3ys/blog-AI/issues/247)) ([b77626d](https://github.com/gr8monk3ys/blog-AI/commit/b77626deadf6eebdcc67af7d1db1afde19274137))
* **web:** send public pages as finished HTML, not behind the workspace spinner ([#254](https://github.com/gr8monk3ys/blog-AI/issues/254)) ([ac60231](https://github.com/gr8monk3ys/blog-AI/commit/ac60231f92e0eb648282c7f8cfb7ac2992ecd870))
* **web:** stop console errors on /pricing and /tools for signed-out visitors ([#251](https://github.com/gr8monk3ys/blog-AI/issues/251)) ([c411829](https://github.com/gr8monk3ys/blog-AI/commit/c41182994e775f4e59aa905a13b0b7ccd849c7d5))

## [0.2.1](https://github.com/gr8monk3ys/blog-AI/compare/v0.2.0...v0.2.1) (2026-11-10)


### Bug Fixes

* **deps:** bump certifi to 2026.10.19 in apps/api ([#231](https://github.com/gr8monk3ys/blog-AI/issues/231)) ([6fa5963](https://github.com/gr8monk3ys/blog-AI/commit/6fa5963c72da015bad18c6210ba37e7982da0b5b))

## [0.2.0](https://github.com/gr8monk3ys/blog-AI/compare/v0.1.0...v0.2.0) (2026-10-21)


### Features

* **design:** Manuscript notebook tokens, fonts, primitives, brand and enforcement ([#227](https://github.com/gr8monk3ys/blog-AI/issues/227)) ([760fb92](https://github.com/gr8monk3ys/blog-AI/commit/760fb92ff717ba9dae6d31e9b9586c9a69c3fc57))
* **design:** marketing and public pages on the notebook ([#229](https://github.com/gr8monk3ys/blog-AI/issues/229)) ([9ef27b7](https://github.com/gr8monk3ys/blog-AI/commit/9ef27b788be6d3c1d740a26afb5541b362c82af3))


### Bug Fixes

* truthful deployment docs, feature flags, web health endpoint and env audit ([#226](https://github.com/gr8monk3ys/blog-AI/issues/226)) ([f7fdad0](https://github.com/gr8monk3ys/blog-AI/commit/f7fdad0dda55f582e0ed00d9f33100a7f52e7629))

## 0.1.0 (2026-10-13)


### Features

* **research:** add SerpBase as an optional Google SERP provider ([#172](https://github.com/gr8monk3ys/blog-AI/issues/172)) ([b8c1faf](https://github.com/gr8monk3ys/blog-AI/commit/b8c1faff81cb022983cb24718857d6a783ded0d8))


### Build System

* **release:** start versioning at 0.1.0, not 1.0.0 ([#224](https://github.com/gr8monk3ys/blog-AI/issues/224)) ([63748ff](https://github.com/gr8monk3ys/blog-AI/commit/63748ff22b515f61a76b52968d1dc3d54c6a947f))
