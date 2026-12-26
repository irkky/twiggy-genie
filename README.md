# Twiggy Genie

**Order food in conversation, from a web app or an MCP client.** Search 3,000 dishes in six cities, refine a meal, review the exact total and track a simulated delivery.

[Quick start](#quick-start) · [MCP](#connect-an-mcp-client) · [Evaluation](#evaluation) · [Architecture](ARCHITECTURE.md) · [Deployment](docs/guides/DEPLOYMENT.md) · [AI usage](docs/reports/AI_USAGE_LOG.md)

![Twiggy Genie desktop experience](docs/screenshots/desktop.png)

## Example conversation

[Test results](docs/reports/EVALUATION_REPORT.md#verification-summary) · [Performance measurements](docs/reports/PERFORMANCE_REPORT.md)

Open a private window in Bengaluru and try **Mujhe masala dosa dikhao** → **Under 350** → **Which one is the cheapest?** → **order the first one**. Check the preview before sending **yes, order it and track it**. [See the conversation](docs/screenshots/conversation.png) and [simulated route](docs/screenshots/tracking.png).

Genie handles English, Hindi and Hinglish. It ranks eligible dishes from 120 restaurants using catalogue terms, regional synonyms, food attributes and spelling and phonetic matches. The same commerce rules serve the website and MCP clients. Only a separate approval of a current preview can place an order.

```mermaid
flowchart LR
  A[Text or reviewed voice draft] --> B[Dialogue state and intent]
  B <-->|Optional interpretation| C[Groq]
  B --> D[Validated actions]
  D --> E[MCP tools]
  F[External MCP client] --> E
  E --> G[Catalogue and checkout rules]
  G --> H[(PostgreSQL)]
  G -->|Verified results| I[Reply, preview or tracking]
```

On 26 December the local build passed **35 of 40 supplied cases** with zero detected constraint violations. Five menu combinations were unavailable. A separate development suite matched **121 of 121 turns**. The [live smoke test](docs/reports/EVALUATION_REPORT.md#live-groq-smoke-test) hit provider limits on five turns.

## Project structure

- [Frontend](src/frontend) contains screens, UI components, providers, hooks, state, styles and the browser API client.
- [Backend](src/backend) contains domain rules, application services, infrastructure and transport adapters.
- [Shared](src/shared) holds schemas, types, constants and the MCP tool contracts.
- [Next.js entry points](src/app) connect the page and routes to those modules.
- [Database](database), [tests](tests) and [evaluations](evaluations) contain the migration and seeds, regression suites and evaluation runner.

Run all npm commands from the project root. See the [folder map](ARCHITECTURE.md#folder-map) for dependency rules.

## Quick start

Requires Node 22.17 or later in the 22 series, npm, and PostgreSQL. Use Chrome for the default Windows browser tests.

For macOS or Linux, start with an empty dedicated PostgreSQL database. Keep an existing `.env.local` if already configured.

```sh
npm ci
test -f .env.local || cp .env.example .env.local
# Set DATABASE_URL, BETTER_AUTH_SECRET and BETTER_AUTH_URL before continuing.
npm run db:setup
npm run build
npm start
```

For Windows with the local database helper, run

```powershell
npm ci
.\scripts\local-db.ps1
npm run db:setup
npm run dev
```

The optional PowerShell helper needs PostgreSQL client and server programs on PATH. It initializes an isolated cluster in the ignored .local directory on loopback port 55437 and generates .env.local on first run. Run the helper again after a reboot. To stop only that cluster use `pg_ctl -D .local/pg stop` from the project root.

For an existing PostgreSQL database or Neon, skip the helper. Copy [.env.example](.env.example) to `.env.local`, set `DATABASE_URL` and `BETTER_AUTH_SECRET`, and use `http://localhost:3000` for `BETTER_AUTH_URL` when running locally. For a hosted environment, follow the [deployment guide](docs/guides/DEPLOYMENT.md). Generate a private secret using `node -e "console.log(require('crypto').randomBytes(40).toString('hex'))"`. Never commit the populated file. Then run the database setup and dev commands above.

Open [localhost:3000](http://localhost:3000). For the optimized local build, stop the dev process, run `npm run build`, then `npm start`.

### Test access

- Open a fresh private window for an isolated, passwordless demo. It starts in Bengaluru with a vegetarian profile and a ₹500 budget. Use the location button to save Home or Work and select the active delivery address. The profile button opens food preferences, order history, favourites, chat memory and voice settings.
- Open dish details to save a dish or its restaurant. Guest saves stay in the temporary demo account. Sign in before saving to keep favourites and addresses across devices. Favourites are separate from order-based recommendations. A saved item outside the current eligible menu remains listed but unavailable.
- In Profile → Genie memory, review temporary cuisine and spice preferences and the count of learned dish names. “Review reset in chat” prepares the reset request for you to send. Spoken replies are opt-in for the current tab.
- For a persistent test login, select **Sign in or register → Create account**. Use a unique test email and a password of eight or more characters. Configure preferences after registration. The demo cart stays separate.
- Try “Order something spicy under ₹300 in 30 minutes, no peanuts”, “make it two”, then “checkout”. The assistant will ask for a new preview when needed. Only simulated orders are created.
- **Review order** lets you edit quantities, add optional kitchen and delivery notes, and expand the itemized bill. Genie compares coupons and proposes affordable additions or cheaper swaps from the same restaurant. Tap to apply each suggestion and check the refreshed total. In a personal cart, switching to a saved address in your city changes your default and refreshes the review. Pick one demo offer after selecting the address. GENIE10 saves 10% on ₹250+ (whole rupees, capped at ₹50), and FLAT60 saves ₹60 on ₹600+. Subtotals above ₹2,000 still need a second confirmation.
- Checkout defaults to simulated cash on delivery. UPI and card are demos without payment credentials. Select **Simulate a failed payment** to try the recovery flow. A declined attempt leaves the cart intact. Notes appear on the order and cannot change allergy checks.
- **Track order** opens the new order’s live status. **View route** shows the kitchen and destination on an illustrative map. The 90-second demo uses scheduled milestone times, with the rider moving only after dispatch. The original menu ETA is in the receipt. Expand details, ask Genie to track a specific order, or rate a delivered order. Reorder fills an empty personal cart at current prices for a new review.
- While browsing, the live order bar opens tracking. Tap the counter to switch orders. A simulated rider appears after dispatch. **Orders → Order alerts** enables optional sounds and browser notifications for this tab until reload. Browser alerts require permission and an open, hidden tab. In-app updates work without permission.
- Search the 50 most recent orders by dish, restaurant or ID and filter by status. Rate a delivery with stars, tags and a comment. **Download receipt (PDF)** uses the saved bill and address locally, including any notes. It is a demo receipt. Keep downloads private on shared devices.
- Try “Find dosa under” followed by “300”. Genie keeps the dish while asking for the missing budget. Ask “Which one is better?”, “Show my cart”, then “Go back to those dosas” to resume the search.
- “No paneer” filters dish names. Genie cannot verify unlisted ingredients or kitchen cross-contact.
- To try group ordering, start a group, open its link in a second browser profile in the same city, add a dish, then lock the group as host. Invitations expire after two hours.

### Chat controls

- **Genie’s choice** marks the recommended dish. Its explanation compares the displayed options or shows how the price fits your budget. **In focus** names the dish Genie is currently discussing.
- Change the budget, delivery time or spice chips to rerun that search. A strict request like “under ₹300” shows the inclusive maximum of ₹299. Diet and exclusions stay protected. **Ask Genie** on a current result opens questions about that dish, including listed allergens. These controls use verified search data and cannot change your cart.
- New messages show local dates and times. Long replies open at the beginning. Use **Latest** to jump to the end. Press Shift+Enter for a new line.

- Open **Compare dishes** on a reply with multiple options. Choose price, delivery time, rating or spice to highlight the best values among those cards. The comparison uses that reply’s snapshot, so an older estimate may differ from the live menu.
- Edit a message to load it into the composer. Sending adds a follow-up and keeps the original exchange. Cancel restores the previous draft. **Retry** repeats only the latest eligible read-only prompt in the current context. It cannot repeat cart changes, previews or confirmations.
- Copy a reply or rate it helpful or unhelpful. Tap the selected thumb again to remove your rating. Feedback counts appear in `npm run eval:metrics`.
- **History** searches titles and messages and returns up to 50 matches, pinned chats first. Rename, pin or delete a chat there. Deletion also removes its ratings.

### Food discovery

- Use **Explore** to filter by cuisine, delivery time, budget and spice. Select the restaurant name on a card to open its menu. Tap the heart to save a dish or **Ask Genie** to prepare a chat draft.
- A flame shows the catalogue spice level out of five. Top rated means at least 4.8/5 and Quick delivery means an estimated 25 minutes or less. The 30-minute home section uses a separate 30-minute cutoff.
- Home uses your remaining budget and current cart restaurant. Order again restores the last eligible personal delivery to an empty cart for review. Recently viewed dishes and restaurants are kept in memory until reload.

### Personalization

- Try “I prefer mild food”, “Suggest something for me under ₹300”, then “Try something new”. “What are my preferences?” distinguishes your saved settings from this chat. “Forget my chat preferences” clears the chat’s taste hints. Edit the profile to change saved settings.
- After a personal delivery, ask “What do I usually order?”, “Show my favourites” or “Similar to my last order”. Genie’s picks and quick replies adapt to your history and the time in India. Suggestions leave the cart unchanged.
- Optional [Open-Meteo weather](https://open-meteo.com/en/docs) uses public city-centre coordinates. Set `WEATHER_DISABLED=true` to turn it off. Suggestions still work if the provider is unavailable. Review the [service terms](https://open-meteo.com/en/terms) before commercial use.

### Optional AI

Use the language button in the chat composer to switch between English and Hindi. The choice persists in this browser. In the default chat mode, Genie follows the message language, including Roman Hinglish and Hindi script. The language button controls dictation and provides a fallback for messages like a number. Existing messages and catalogue names stay as recorded. Hindi supports common food requests, comparisons and checkout phrases. For example, try “५०० रुपये से कम में डोसा दिखाओ” followed by “सबसे सस्ता कौन सा है?”.

For dictation, use HTTPS or localhost and allow microphone access. Leave English selected for English or Hinglish. Hindi mode requests Hindi explicitly. Tap the mic and speak. The waveform shows the input level when the recorder exposes audio samples. Browser dictation uses its own listening status. Stopping, reaching 30 seconds or losing the input device sends any usable recording to Groq Whisper. Cancel while recording to discard the clip. Supported browsers offer browser dictation when transcription fails.

Review the draft before pressing Send. Tap a proposed food name to apply a correction, or edit the text directly. If speech cuts off, tap the mic again to continue the draft. If a transcript is flagged as incomplete or uncertain, Genie asks you to review and resend it before making changes.

The speaker chooses a voice for each reply, waits for device voices to load and retries once if playback fails to start. Use **Replay** or **Stop** on the reply. If Hindi playback fails, check for an installed Hindi voice and try Replay. Starting the mic stops playback.

Try “Mujhe golgappe dikhao”, “something crispy and tangy” or “movie night snacks”, then “under ₹200”. Search uses regional names and curated dish attributes across the selected city's eligible menu. Texture, mood and occasion matches are suggestions. Only catalogue fields establish dietary eligibility and declared allergens.

Run `node --import tsx evaluations/runner/retrieval.ts` to compare literal and hybrid catalogue search offline. On 22 curated queries across six cities, 79 of 132 cases had an eligible target under the test profile. Hybrid search ranked a relevant match first in 79 cases and literal search in 9. The remaining 53 searches returned no matches. This measures the curated vocabulary. Unseen slang and ambiguous descriptions can still require clarification.

Search also understands spelling and pronunciation variants such as “biryni”, “panir”, “dossaa” and “paani poori”. BM25 ranks matching names within the eligible menu. An approximate order request needs a dish selection before the cart can change. Run `node --import tsx evaluations/runner/spelling.ts` for the separate six-city spelling and false-match checks.

### Conversation routing

Set `GROQ_API_KEY` on the server and restart. With `GROQ_ROUTING=llm_first`, Groq interprets free-form English, Hindi and Hinglish before the local dialogue policy runs. Simple controls and checkout confirmations stay local. Ordinary suggestions use the same call for a short invitation. Complex comparisons and explanations can use one more call after retrieval. The server supplies the dish, restaurant, price, rating and ETA. Both stages share `MODEL_TIMEOUT_MS` (default 9000) and one retry. The default model is `openai/gpt-oss-120b`.

Genie can follow a selected dish, the latest recommendation or a named choice from the preceding list. A clear single-item removal takes effect immediately. Clearing the cart requires a separate confirmation tied to the reviewed cart. Immediately after placement, “cancel it” targets that exact order while cancellation is available.

Try “Kuch spicy veg dikhao under 300”, select a listing, then ask “order two of that”. A clear, eligible choice opens a verified preview. Confirm separately to place it. If several restaurants match, Genie keeps the quantity while you choose by name or position. After checking the preview, “yes, order it and track it” places the order and checks its status. Orders above ₹2,000 still require another confirmation. “How Genie helped” shows which stages contributed and any fallback reason.

Typed replies follow the message script, even with Hindi controls. A new food category clears casual spice cravings while retaining explicit restrictions. General preparation questions use a [sourced guide](src/backend/application/agent/food-guide.ts) covering 46 catalogue dish families. Restaurants can use different ingredients. A receipt request opens the order card with its existing download action.

- Use `GROQ_REPLIES=false` for local wording, `GROQ_ROUTING=local` for deterministic chat, or `GROQ_ROUTING=hybrid` for the previous router. Missing keys and outages retain local handling. Voice transcription has separate settings.
- An unset route defaults to `llm_first` locally and on Preview. Vercel Production retains `hybrid` until explicitly enabled. See the [rollout guide](docs/guides/DEPLOYMENT.md#conversation-rollout).
- Run `npm run eval:conversations` for 54 English, Hindi and Hinglish turns against the original catalogue and an in-memory cart. It compares the previous parser with a stub interpreter, deterministic routing, scripted Groq proposals and simulated timeouts. This tests behavior and tool use. Live provider accuracy and latency require separate measurements.
- Run `npm run eval:mixed` offline for a 26-turn English, Hinglish and Hindi replay, alternate phrasings, cart safeguards and simulated voice failures.
- Run `npm run eval:reasoning` for the 38 V2 turns in three offline modes and the focused conversation tests. With a local server running `llm_first` and the key unset, `TEST_LLM_FIRST=1 npm run test:api` also exercises multi-turn selection, approval, tracking, the high-value challenge and duplicate prevention with isolated test accounts.
- Run `npm run eval:metrics` against the target database for per-stage attempts, retries, outcomes, elapsed time, constrained phrases, reported token use and overall fallback rate. An inline greeting uses the interpretation call. A successful reply can therefore have zero additional attempts.

## Connect an MCP client

1. Start the app and mint a fresh evaluation token. No account or existing bearer is required.

```powershell
$base = 'http://localhost:3000'
$profile = @{ diet='veg'; allergens=@('peanut'); city='Bengaluru'; budget=500 }
$token = (Invoke-RestMethod -Method Post -Uri "$base/api/eval/token" -ContentType 'application/json' -Body ($profile | ConvertTo-Json)).token
```

2. In MCP Inspector choose **Streamable HTTP**, URL `http://localhost:3000/mcp` and a custom `Authorization` header with value `Bearer <token>`. Use your own token from the previous command. Alternatively, **Profile → MCP Playground** generates a token and runs tools directly.
3. Verify a menu using the Inspector CLI from PowerShell.

```powershell
npx @modelcontextprotocol/inspector --cli "$base/mcp" --transport http --header "Authorization: Bearer $token" --method tools/call --tool-name get_menu --tool-arg restaurant_id=R001
```

The endpoint returns `{"token":"…"}`. Supported diets are veg, jain, eggetarian and nonveg. Each token belongs to a new profile and expires after 24 hours. Use one token throughout a scenario. Keep it private.

| Tool | Example arguments |
|---|---|
| search_restaurants | `{"cuisine":"South Indian","max_price":350,"max_eta":40}` |
| get_menu | `{"restaurant_id":"R001"}` |
| add_to_cart | `{"dish_id":"D0001","quantity":1}` |
| view_cart | `{}` |
| preview_order | `{}` |
| place_order | `{"confirmation_id":"<from preview>"}` |
| track_order | `{"order_id":"<from order>"}` |
| cancel_order | `{"order_id":"<from order>"}` |

Always show the receipt and wait for approval. A higher-than-default total requires `accept_budget: true` after consent. Above ₹2,000 the first call returns `requires_second_confirmation`. Ask again before sending `confirm_high_value: true` on the next call. Checkout consumes the ID once. Editing the cart invalidates the preview.

Other tools include `update_cart_item`, `remove_from_cart`, `replace_cart_item`, `clear_cart`, `get_order_history`, `get_recommendations` and `reorder`.

## Updating an existing installation

Run `npm run db:setup` before starting the new build to create the additive `cart_requests` table. The main PostgreSQL pool defaults to six connections per instance. Configure `DB_POOL_SIZE` from 1 to 50 and reserve two additional connections for chat. The optional Groq timeout `MODEL_TIMEOUT_MS` defaults to 9000 and accepts 1 to 30000.

HTTP clients can attach an `Idempotency-Key` of 1–128 characters to a cart edit. Generate a fresh UUID per intended action and reuse it only for retries. The same signed-in user and validated operation return the current basket without applying the edit twice. Reusing the key with different arguments returns HTTP 409. Checkout still requires a fresh preview and explicit approval. See [transaction boundaries](ARCHITECTURE.md#code-boundaries-and-failure-handling).

## Checking performance

Run `npm run test:e2e -- tests/e2e/performance.e2e.ts` against a running local build. These tests delay responses to verify immediate feedback, rollback, quantity coalescing and checkout gating.

In the browser Network panel, inspect the `Server-Timing` response header for `/api/bootstrap`, `/api/tool/add_to_cart`, `/api/orders/preview`, profile saves and conversation deletion. `app` measures handler time until a response is returned, `auth` measures identity lookup, `pool` measures acquiring a database connection and `db` measures work while holding it, including validation. The stages cover instrumented code paths and need not sum to the total. On Vercel, compare the reported `region` with the database provider's deployment region. Compare fresh and repeated requests before changing infrastructure.

## Feature status

| Feature | Implementation |
|---|---|
| Identity | Better Auth accounts, isolated demo users and scoped evaluation tokens |
| Ordering | City and dietary filters, distance estimates, cart edits, confirmation and simulated delivery |
| Genie | English, Hindi and Hinglish requests, multi-turn edits, streamed text, activity trace and order memory |
| Sharing | Two-hour invites, participant subtotals, host lock and checkout |
| Voice | English, Hindi and Hinglish dictation, optional dish corrections, interrupted draft recovery and spoken replies |
| Delivery | Five timestamp-based stages, SSE updates, polling recovery and early cancellation |
| Design | Tailwind, customized shadcn-style Radix primitives, HyperUI commerce patterns, CSS transitions, Phosphor, Fontsource and [Pexels photography](docs/reports/IMAGE_CREDITS.md) |
| Hosting | Local production build. Cloud credentials and public release are user-managed |

<details><summary>Mobile preview</summary>

<img src="docs/screenshots/mobile.png" alt="Mobile chat, suggestions and cart navigation" width="350"/>

</details>

## Evaluation

Start with `npm run eval:readiness` for 30 offline conversations. The [evaluation report](docs/reports/EVALUATION_REPORT.md#verification-summary) explains the checks, remaining misses and exact test environment. The [latest 40-case output](evaluations/results/competition.json) is separate from the December 22 baseline.

The [dialogue state report](docs/reports/DST.md) covers multi-turn goals, corrections, checkout safety and concurrency. The fixture runner uses a simulated tool client. Its optional live mode sends synthetic requests to Groq. The restart check needs a running local production server and PostgreSQL. Restart only the app when the test prompts you.

```sh
npx tsx evaluations/runner/dialogue.ts
npx tsx --env-file-if-exists=.env.local evaluations/runner/dialogue.ts --live
npx tsx tests/integration/dialogue-restart.ts
```

The [entity recognition and catalogue resolution report](docs/reports/ENTITIES.md) separates language quality, catalogue ranking and safety checks. Run these from the project root without a database. The second command uses Groq quota.

```sh
npx tsx evaluations/runner/entities.ts
npx tsx --env-file-if-exists=.env.local evaluations/runner/entities.ts --live
```

The [intent classification report](docs/reports/INTENTS.md) explains supported combinations, the 52-case dataset and how to interpret the results. Both commands run without an app server or database. The optional live check uses Groq quota.

```sh
npx tsx evaluations/runner/intents.ts
npx tsx --env-file-if-exists=.env.local evaluations/runner/intents.ts --live
```

The [NLU report](docs/reports/NLU.md) describes the multilingual parser, its boundaries and current limitations. Run the small, read-only language evaluation from the project root with no database or running server. The second command uses the existing Groq key and consumes provider quota.

```sh
npx tsx evaluations/runner/nlu.ts
npx tsx --env-file-if-exists=.env.local evaluations/runner/nlu.ts --live
```

The 22 December 2026 evaluation ran all 40 supplied requests against a local production build. Each case used a fresh account and the deterministic fallback. See the [evaluation report](docs/reports/EVALUATION_REPORT.md) and [individual results](evaluations/results/fallback.json).

| Success | Detected constraint violations | Mean MCP calls | Mean latency | P95 | Model cost |
|---|---:|---:|---:|---:|---:|
| 35/40 (87.5%) | 0 | 2.975 | 93.25 ms | 179 ms | $0 |

The five misses were unavailable menu requests. The assistant did not automatically order substitutions. These results cover the local fallback. They do not measure hosted latency or live Groq performance.

| Command | Purpose |
|---|---|
| `npm run lint` and `npm run typecheck` | Static checks |
| `npm test` | Import boundaries and cycles, catalogue, diet, search, lifecycle, agent fallback, request validation and transaction rollback |
| `npm run test:api` | REST concurrency and origin checks plus Streamable HTTP SDK tests for order isolation and replay |
| `npm run test:e2e` | Chrome workflows, layout checks and a timed delivery |
| `npm run eval:readiness` | Replay multilingual, voice transcript, context and safety cases offline |
| `npm run eval:performance` | Sample a running local production build using Chrome |
| `npm run eval:smoke` | Optional Groq check with synthetic input, up to 12 turns and 18 attempts |
| `npm run eval` | Run the 40 supplied cases in fallback mode |
| `npm run eval -- --live` | Enable provider calls against a configured server |
| `npm run eval -- --live --resume` | Resume the provider report after interruption |

### Adaptive conversation checks

Run `npm run eval:quality` offline to replay four English, Hindi and Hinglish conversations against the Bengaluru catalogue. The report scores intent, expected dish or recovery, restrictions, response language cues and grounded prices and delivery estimates. It uses preparation time as a fixed ETA proxy and simulates a provider timeout. These rule-based checks do not measure subjective fluency.

Run `npm run eval:metrics` with the configured database to aggregate the latest 1,000 instrumented chat replies, including test traffic. Look at repeated misses by intent, then add examples to the offline suite before changing matching rules. The report excludes chat text, user IDs and nickname hashes. A null fallback rate means no provider calls were attempted.

Integration, browser and commerce evaluation commands require a running app. Use BASE_URL for another origin. When testing locally with DATABASE_URL configured, the API test explicitly expires its own disposable preview. On systems without Chrome set BROWSER_CHANNEL to a supported browser channel or install Playwright Chromium and select chromium.

## Documentation

- [Original dataset](data/original/README.md) and [audit findings](docs/reports/DATASET_ANALYSIS.md)
- [Architecture, safety boundaries and trade-offs](ARCHITECTURE.md)
- [AI assistance and development log](docs/reports/AI_USAGE_LOG.md)
- [Deployment guide](docs/guides/DEPLOYMENT.md)

This is a simulated commerce project. Catalogue allergen labels cannot guarantee kitchen safety. Images are illustrative. Do not use real payment details.
