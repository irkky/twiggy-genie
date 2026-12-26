<h1 align="center"><a name="readme-top"></a><img src="src/app/icon.svg" width="30" height="30" alt=""> Twiggy Genie</h1>

<p align="center">
  <strong>Order food in English, Hindi or Hinglish.</strong><br>
  Compare dishes, approve the bill and track a simulated delivery in a browser or an MCP client.
</p>

<p align="center">
  <a href="data/original/dishes.json"><img src="docs/badges/dishes.svg" alt="3,000 dishes"></a>
  <a href="data/original/restaurants.json"><img src="docs/badges/restaurants.svg" alt="120 restaurants"></a>
  <a href="src/shared/constants/cities.ts"><img src="docs/badges/cities.svg" alt="6 cities"></a>
  <a href="src/shared/contracts/mcp-tools.ts"><img src="docs/badges/tools.svg" alt="15 MCP tools"></a>
</p>

<p align="center">
  <a href="https://twiggy-genie-jade.vercel.app/"><strong>Open live demo</strong></a> &nbsp;·&nbsp;
  <a href="#order-a-dosa">Try an order</a> &nbsp;·&nbsp;
  <a href="#quick-start">Quick start</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#connect-an-mcp-client">MCP</a> &nbsp;·&nbsp;
  <a href="#evaluation">Evaluation</a>
</p>

<a href="https://twiggy-genie-jade.vercel.app/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/desktop-dark.png">
    <img src="docs/screenshots/desktop.png" width="100%" alt="Twiggy Genie in Bengaluru with a chat composer, vegetarian picks, a ₹500 budget and the cart alongside">
  </picture>
</a>

<div align="center">
  <details>
    <summary><picture><img src="docs/badges/preview-light.svg" align="middle" alt="Light theme"></picture></summary>
    <p><picture><img src="docs/screenshots/desktop.png" width="100%" alt="Light desktop view with Genie’s recommendations and the cart side by side"></picture></p>
  </details>
  <details>
    <summary><picture><img src="docs/badges/preview-dark.svg" align="middle" alt="Dark theme"></picture></summary>
    <p><picture><img src="docs/screenshots/desktop-dark.png" width="100%" alt="Dark desktop view with the chat composer, dish cards and food preferences"></picture></p>
  </details>
  <details>
    <summary><picture><img src="docs/badges/preview-mobile.svg" align="middle" alt="Mobile view"></picture></summary>
    <p><picture><img src="docs/screenshots/mobile.png" width="390" alt="Mobile home with voice input, dish suggestions and bottom navigation"></picture></p>
  </details>
</div>

## Order a dosa

Open the [demo](https://twiggy-genie-jade.vercel.app/) in a private window. You start as a **vegetarian** guest in **Bengaluru** with a **₹500** budget.

1. Send `Mujhe masala dosa dikhao`. Pick a result and tap **Add**.
2. Open the cart and select **Review order**. Here, `GENIE10` takes ₹27 off a ₹272 dosa, bringing the total to **₹245**.
3. Check the address and total, then select **Yes, place order**. Open **Track order → View route** to follow the 90-second simulation.

<p align="center">
  <a href="docs/screenshots/mobile-chat.png"><img src="docs/screenshots/mobile-chat.png" width="31%" alt="Hinglish chat recommending a ₹272 masala dosa from Sweet Corner 85"></a>
  <a href="docs/screenshots/mobile-checkout.png"><img src="docs/screenshots/mobile-checkout.png" width="31%" alt="Order review with the GENIE10 discount and ₹245 total before confirmation"></a>
  <a href="docs/screenshots/mobile-tracking.png"><img src="docs/screenshots/mobile-tracking.png" width="31%" alt="Simulated rider on the way with a route, countdown and delivery milestones"></a>
</p>

**Demo only.** Payments, orders and routes are simulated. Use test details. Allergen filters rely on catalogue labels and cannot account for unlisted ingredients or kitchen cross-contact.

<details>
<summary><strong>Try the whole order in chat</strong></summary>

Start a new chat with an empty cart. Send each message separately. You can switch languages without repeating the dish or budget.

| You send | What to look for |
| --- | --- |
| `Mujhe dosa dikhao` | Dosa cards with prices, ratings, spice levels and delivery estimates. |
| `Under 350` | Genie keeps the dish and narrows the budget. |
| `Which one is the cheapest?` | Genie compares the displayed options and calls out ties. |
| `Order the first one` | A preview of the selected dish, restaurant and total. |
| `Yes, order it and track it` | This message approves the preview. Genie places the order and checks its status. |

For Hindi, try `मुझे डोसा दिखाओ` followed by `सबसे सस्ता कौन सा है?`. Open **How Genie helped** on a reply to inspect the steps behind it.

[Desktop conversation](docs/screenshots/conversation.png) · [Route preview](docs/screenshots/tracking.png)

</details>

### Explore the app

| Open | Try |
| --- | --- |
| [Genie](https://twiggy-genie-jade.vercel.app/#Genie) | Refine a search by budget, spice or delivery time. Select **Compare dishes** to see the options side by side. Pin or resume chats in **History**. |
| [Explore](https://twiggy-genie-jade.vercel.app/#Explore) | Filter by cuisine and price, open a restaurant menu, save a favourite or send a dish to the chat composer. |
| [Group](https://twiggy-genie-jade.vercel.app/#Group) | Open the two-hour invite in a second browser profile in the same city. Everyone adds dishes from one restaurant. The host reviews member subtotals, locks the cart and checks out. |
| [Orders](https://twiggy-genie-jade.vercel.app/#Orders) | Cancel before preparation starts, enable alerts, download a PDF receipt or rate a delivery. Reorder into an empty personal cart at current prices. |

<details>
<summary><strong>Preferences, voice and payment options</strong></summary>

- **Profile.** Choose vegetarian, Jain, eggetarian or non-vegetarian food, set a budget and exclude listed allergens. Save Home and Work addresses in Bengaluru, Chennai, Delhi, Hyderabad, Mumbai or Pune.
- **Personal picks.** Suggestions consider past orders, time of day and remaining budget. **Genie memory** lets you review the current chat’s taste preferences separately from saved settings.
- **Voice.** Allow microphone access on HTTPS or localhost. Keep English selected for Hinglish. With Groq configured, stopping the recorder or reaching 30 seconds sends the clip for transcription. Review the draft before sending. Browser dictation and spoken replies depend on device support.
- **Checkout.** Add kitchen or delivery notes and choose one eligible offer. `GENIE10` gives 10% off ₹250 or more, capped at ₹50. `FLAT60` gives ₹60 off ₹600 or more. Try cash on delivery, UPI or card. A simulated failed payment keeps the cart available for retry.

</details>

## Quick start

Use **Node.js 22.x (22.17 or later)**, npm and PostgreSQL. The typed chat and ordering flow work without a Groq key.

```sh
git clone https://github.com/irkky/twiggy-genie.git
cd twiggy-genie
npm ci
```

### Configure PostgreSQL

Choose **one** setup path. Use a dedicated development database.

<details>
<summary><strong>Windows · Start an isolated local cluster</strong></summary>

With PostgreSQL’s `initdb` and `pg_ctl` on your PATH, run this in PowerShell **before** creating `.env.local`.

```powershell
.\scripts\local-db.ps1
```

The [helper](scripts/local-db.ps1) creates `.local/pg`, generates `.env.local` and starts PostgreSQL at `127.0.0.1:55437`. Run it again after a reboot. To stop this cluster, run `pg_ctl -D .local/pg stop`.

</details>

<details>
<summary><strong>Any platform · Use an existing PostgreSQL server</strong></summary>

Create an empty database. Copy [`.env.example`](.env.example) to `.env.local` at the project root, preserving any existing configuration. Generate a secret in a private terminal.

```sh
node -e "console.log(require('node:crypto').randomBytes(40).toString('hex'))"
```

Set three values in `.env.local` and keep the file private.

- `DATABASE_URL` is your PostgreSQL connection string, including any required TLS settings.
- `BETTER_AUTH_SECRET` is the generated secret. Keep it stable across restarts.
- `BETTER_AUTH_URL` should match the local origin, `http://localhost:3000`.

</details>

### Seed and start

Check `DATABASE_URL` first. A shell value overrides `.env.local`. The [seed script](database/seeds/seed.ts) applies the [SQL migration](database/migrations/0001.sql) and inserts or updates the catalogue in one transaction.

```sh
npm run db:setup
npm run dev
```

Open [localhost:3000](http://localhost:3000). For a production build, stop the dev server, run `npm run build`, then `npm start`. See the [deployment guide](docs/guides/DEPLOYMENT.md) for Vercel and hosted PostgreSQL.

### Test access

Follow the [guest walkthrough](#order-a-dosa) without registering. For a separate account, open **Profile → Sign in or register → Create account**. Use a test email and a password of at least eight characters. Sign in before saving favourites and addresses you want to use across devices.

<details>
<summary><strong>Optional environment settings</strong></summary>

Set these on the server and restart after changes. See the [configuration](src/backend/config/environment.ts) and [routing guide](docs/guides/DEPLOYMENT.md#conversation-rollout).

| Variable | Behaviour |
| --- | --- |
| `GROQ_API_KEY` | Enables optional language assistance and Groq Whisper transcription. Without a key, typed requests use local processing. |
| `GROQ_ROUTING` | `llm_first` is the example setting. Unset, it defaults to `hybrid` on Vercel Production and `llm_first` elsewhere. Use `local` to skip chat model calls. Transcription is separate. |
| `GROQ_MODEL` | Defaults to `openai/gpt-oss-120b` for chat. |
| `GROQ_REPLIES` | Set to `false` to keep model interpretation and use local wording. |
| `MODEL_TIMEOUT_MS` | Chat model time budget in milliseconds. Default `9000`, range 1–30000. |
| `WEATHER_DISABLED` | Set to `true` to skip Open-Meteo requests using city-centre coordinates. |
| `DB_POOL_SIZE` | Main pool size per instance. Default `6`, range 1–50. Allow two additional connections for chat locks. |

</details>

## Architecture

Next.js serves the website, HTTP API and Model Context Protocol (MCP) endpoint. Genie calls [MCP tools](src/shared/contracts/mcp-tools.ts) in memory. External clients call them over Streamable HTTP. The tools and the website’s cart controls use the same [commerce service](src/backend/application/commerce/execute.ts).

```mermaid
flowchart TD
    Web(["Web app"]) -->|Chat| Genie["Genie · intent and context"]
    Web -->|Cart edits| API["HTTP routes"]
    Genie <-.->|Optional| Groq["Groq"]
    Genie -->|In memory| Tools["MCP tools"]
    Client(["External client"]) -->|"/mcp · bearer token"| Tools
    API --> Service["Commerce service"]
    Tools --> Service
    Service --> DB[("PostgreSQL")]
    classDef primary fill:#1D4A35,stroke:#759B83,color:#FAF5E9
    classDef paper fill:#FAF5E9,stroke:#B95039,color:#1D4A35
    class Web,Client,DB primary
    class Genie,Tools,API,Service,Groq paper
```

- **[Search](src/backend/domain/catalogue/search.ts)** filters by city, diet and listed allergens before ranking dishes. It combines exact terms, regional names, spelling corrections and BM25 text scores.
- **[Conversation](docs/reports/DST.md)** keeps the current choices and constraints in PostgreSQL. Genie checks the conversation revision and profile before saving a turn. A stale tab must refresh before continuing.
- **[Checkout](src/backend/application/checkout/checkout-service.ts)** requires a current preview and approval. [Groq](src/backend/application/agent/llm-first.ts) can interpret a request and help phrase the reply. The server resolves the dish, calculates the bill and verifies confirmation.
- **[Delivery](src/backend/domain/orders/order-lifecycle.ts)** advances on a timer. The browser receives server-sent events and polls if the stream drops. The [menu estimate](src/backend/infrastructure/repositories/catalogue-repository.ts) uses preparation time and distance.

<details>
<summary><strong>How checkout verifies approval</strong></summary>

```mermaid
sequenceDiagram
    actor User
    participant Client as Web or MCP client
    participant Server as Checkout service
    Client->>Server: Request a preview
    Server-->>Client: Total and confirmation ID
    Client-->>User: Show items, address and total
    User->>Client: Approve the reviewed order
    Client->>Server: Submit confirmation ID
    alt Expired or changed
        Server-->>Client: Reject and request a new preview
    else Current preview
        opt Subtotal above ₹2,000
            Server-->>Client: Require a second confirmation
            Client->>User: Ask again
            User->>Client: Confirm again
            Client->>Server: Resubmit with explicit approval
        end
        Server-->>Client: Save order and return order ID
    end
```

A preview lasts **five minutes**. The server checks the cart version, profile and bill again. Changing the cart invalidates the preview. A total over budget requires consent, and the ₹2,000 check uses the subtotal before discounts. Successful placement consumes the confirmation.

HTTP cart edits can carry an `Idempotency-Key`. Retrying the same edit with the same key returns the current cart. Reusing it for another edit returns HTTP 409. If a confirmation response is lost, check **Orders** before trying again.

[Checkout service](src/backend/application/checkout/checkout-service.ts) · [Transaction boundaries](ARCHITECTURE.md#code-boundaries-and-failure-handling)

</details>

### Stack and project structure

| Location | Responsibility |
| --- | --- |
| [`src/app`](src/app) | Next.js 16 App Router, React 19, TypeScript, page and route entry points |
| [`src/frontend`](src/frontend) | Tailwind CSS 4, Radix UI, Phosphor icons, TanStack Query, Zustand and browser PDF receipts with pdf-lib |
| [`src/backend`](src/backend) | [Domain rules](src/backend/domain), [application services](src/backend/application), [HTTP, MCP and events](src/backend/interfaces), node-postgres queries, Better Auth and optional Groq via the AI SDK |
| [`src/shared`](src/shared) | Zod schemas, TypeScript types, offer rules and MCP contracts |
| [`database`](database) · [`data/original`](data/original) | PostgreSQL migration, Drizzle seed transaction and source data |
| [`tests`](tests) · [`evaluations`](evaluations) | Vitest, API and MCP integration tests, Playwright, axe and conversation replays |

[Full architecture](ARCHITECTURE.md) · [Database diagram](ARCHITECTURE.md#storage) · [Dependencies and scripts](package.json) · [Deployment](docs/guides/DEPLOYMENT.md)

## Connect an MCP client

For a first call, open **MCP Playground** in the app, keep the Bengaluru profile and select **Generate token**. Choose `get_menu` and select **Run tool**. The playground uses the HTTP endpoint with its own evaluation cart.

For an external client, select **Streamable HTTP** and configure the connection.

- **Endpoint** — `http://localhost:3000/mcp` locally or `https://twiggy-genie-jade.vercel.app/mcp` on the demo.
- **Header** — `Authorization: Bearer <token>`. Generate the token on the same server. It belongs to an isolated profile and expires after **24 hours**. Keep it private and reuse it for the whole scenario.

<details>
<summary><strong>Generate a token without the playground</strong></summary>

Send a JSON profile to `POST /api/eval/token`. The response contains a `token` field.

```sh
curl -fsS http://localhost:3000/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"city":"Bengaluru","diet":"veg","allergens":["peanut"],"budget":500}'
```

In PowerShell, store the token in a variable.

```powershell
$base = 'http://localhost:3000'
$profile = @{ city='Bengaluru'; diet='veg'; allergens=@('peanut'); budget=500 }
$token = (Invoke-RestMethod -Method Post -Uri "$base/api/eval/token" -ContentType 'application/json' -Body ($profile | ConvertTo-Json)).token
```

</details>

<details>
<summary><strong>Example tool calls and checkout rules</strong></summary>

With the profile above, try a Mysore Masala Dosa from Chaat Hub 1. Each line pairs a tool name with its JSON arguments.

```text
search_restaurants  {"cuisine":"South Indian","max_price":350}
get_menu            {"restaurant_id":"R001"}
add_to_cart         {"dish_id":"D0001","quantity":1}
view_cart           {}
preview_order       {}
```

Show the ₹343 preview and wait for explicit approval. Use the returned IDs in the next two calls.

```text
place_order         {"confirmation_id":"<from preview>"}
track_order         {"order_id":"<from order>"}
```

Set `accept_budget: true` only after consent to exceed the budget. If the service returns `requires_second_confirmation`, ask again before resubmitting with `confirm_high_value: true`.

The remaining tools cover recommendations (`get_recommendations`), edits (`update_cart_item`, `remove_from_cart`, `replace_cart_item`, `clear_cart`) and past orders (`get_order_history`, `cancel_order`, `reorder`). See [all input and output schemas](src/shared/contracts/mcp-tools.ts).

</details>

## Evaluation

The [26 December 2026 local run](evaluations/results/competition.json) passed **35 of 40 supplied requests** with **zero detected constraint violations**. The five [unavailable menu combinations](docs/reports/EVALUATION_REPORT.md#misses-retained-in-scoring) count as misses. The run used no model calls. The [evaluation report](docs/reports/EVALUATION_REPORT.md) covers test limits and a separate live Groq check.

**Without a server**

```sh
npm run lint
npm run typecheck
npm test                  # Unit tests and import boundaries
npm run eval:readiness    # Multilingual conversation replays
```

**With the app running** in a second terminal, use a dedicated test database. The following commands create test data and default to `http://localhost:3000`. Set `BASE_URL` to change the target.

```sh
npm run test:api          # HTTP and MCP contracts, retries and checkout races
npm run test:e2e          # Browser workflows, accessibility and timed delivery
npm run eval              # Rewrites evaluations/results/fallback.json
```

Playwright defaults to Chrome on Windows. For bundled Chromium, run `npx playwright install chromium` and set `BROWSER_CHANNEL=chromium`.

<details>
<summary><strong>Language, dialogue and retrieval checks</strong></summary>

[Language understanding](docs/reports/NLU.md) · [Intents](docs/reports/INTENTS.md) · [Entities](docs/reports/ENTITIES.md) · [Dialogue state](docs/reports/DST.md)

Run the offline checks from the repository root.

```sh
npx tsx evaluations/runner/nlu.ts
npx tsx evaluations/runner/intents.ts
npx tsx evaluations/runner/entities.ts
npx tsx evaluations/runner/dialogue.ts
node --import tsx evaluations/runner/retrieval.ts
node --import tsx evaluations/runner/spelling.ts
npm run eval:conversations
npm run eval:reasoning
npm run eval:mixed
npm run eval:quality
```

The following live checks send synthetic requests with your Groq key and consume provider quota.

```sh
npx tsx --env-file-if-exists=.env.local evaluations/runner/nlu.ts --live
npx tsx --env-file-if-exists=.env.local evaluations/runner/intents.ts --live
npx tsx --env-file-if-exists=.env.local evaluations/runner/entities.ts --live
npx tsx --env-file-if-exists=.env.local evaluations/runner/dialogue.ts --live
```

To check persistence, set `BASE_URL` to your local app origin and run `npx tsx tests/integration/dialogue-restart.ts`. Restart the app when prompted and leave PostgreSQL running.

`npm run eval:performance` measures a local production build. `npm run eval:metrics` reads recorded chat metrics from the configured database.

[Reproduction steps](docs/reports/EVALUATION_REPORT.md#reproduce-locally) · [Performance report](docs/reports/PERFORMANCE_REPORT.md)

</details>

---

[Dataset](data/original/README.md) · [Data audit](docs/reports/DATASET_ANALYSIS.md) · [Image credits](docs/reports/IMAGE_CREDITS.md) · [AI usage log](docs/reports/AI_USAGE_LOG.md) · [Back to top](#readme-top)
