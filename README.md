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
<summary><strong>Try a swap</strong> · Ask for something less spicy</summary>

Start with an empty Bengaluru guest cart. Send `Add one Chilli Paneer (Large) from Royal Co 19`, then `Swap the paneer for something less spicy`.

Genie shows up to three eligible alternatives. Compare price, spice and delivery time, then tap **Replace** or say `the second one`. The original stays in the cart until you choose. **Keep the original** cancels the swap. Review the new total before placing the order.

[How replacements work](ARCHITECTURE.md#choosing-a-replacement)

</details>

<details>
<summary><strong>Preferences, voice and payment options</strong></summary>

- **Profile.** Choose vegetarian, Jain, eggetarian or non-vegetarian food, set a budget and exclude listed allergens. Save Home and Work addresses in Bengaluru, Chennai, Delhi, Hyderabad, Mumbai or Pune.
- **Personal picks.** Suggestions consider past orders, time of day and remaining budget. **Genie memory** lets you review the current chat’s taste preferences separately from saved settings.
- **Sound & notifications.** Use the speaker in the navbar to enable effects. In Profile, choose Genie or Minimal, adjust volume, preview each sound and select categories. Effects start muted and preferences stay in this browser. Browser order alerts require separate permission and last for this tab session. Visual updates remain available while muted.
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

There is no shared test password. For automated tests, [generate a fresh bearer token](#connect-an-mcp-client). The [AI usage log](docs/reports/AI_USAGE_LOG.md) separates development assistance from runtime model calls.

<details>
<summary><strong>Optional environment settings</strong></summary>

Set these on the server and restart after changes. See the [configuration](src/backend/config/environment.ts) and [routing guide](docs/guides/DEPLOYMENT.md#conversation-rollout).

| Variable | Behaviour |
| --- | --- |
| `GROQ_API_KEY` | Enables optional language assistance and Groq Whisper transcription. Without a key, typed requests use local processing. |
| `GROQ_ROUTING` | `llm_first` is the default everywhere. An explicit `hybrid` keeps the legacy router. Use `local` to skip chat model calls. Transcription is separate. |
| `GROQ_MODEL` | Defaults to `openai/gpt-oss-120b` for chat. |
| `GROQ_REPLIES` | Set to `false` to keep model interpretation and use local wording. |
| `MODEL_TIMEOUT_MS` | Chat model time budget in milliseconds. Default `9000`, range 1–30000. |
| `WEATHER_DISABLED` | Set to `true` to skip Open-Meteo requests using city-centre coordinates. |
| `DB_POOL_SIZE` | Main pool size per instance. Default `6`, range 1–50. Allow two additional connections for chat locks. |

</details>

## Architecture

**One Next.js application** serves the React website, the HTTP API and the Model Context Protocol (MCP) endpoint. Web routes call the [commerce service](src/backend/application/commerce/execute.ts) directly. Genie and external clients reach it through the same [15 MCP tools](src/shared/contracts/mcp-tools.ts).

<picture>
  <img src="docs/architecture.svg" width="100%" alt="Twiggy Genie system overview. Next.js handles browser sessions, profiles, groups and chat. Genie uses MCP in memory, while external clients use a bearer token over HTTP. Direct requests and MCP tools share search, cart, checkout and order logic. PostgreSQL stores application state. Chat replies and order updates stream back to the browser.">
</picture>

- **[Identity](src/backend/infrastructure/authentication/auth.ts)** comes from a Better Auth session or guest cookie on the website. The [MCP endpoint](src/app/mcp/route.ts) requires an evaluation bearer token, including for the built-in Playground.
- **[Genie](src/backend/application/agent/genie.ts)** uses the message, profile and conversation state to decide whether to ask a question or [call tools in memory](src/backend/interfaces/mcp/client.ts). With a key, Groq interprets free-form requests first. Most searches can use a second call to phrase verified results. A clear selection such as “go with fried rice” adds one matching displayed dish and shows the preview. Placing it requires a separate confirmation. Typed chat works without a model key.
- **[Commerce](src/backend/application/commerce/commerce-service.ts)** handles menu search, dietary checks, cart edits and orders. The [checkout service](src/backend/application/checkout/checkout-service.ts) checks the current bill and the user’s approval before saving an order.
- **Live updates** travel back to the browser on two streams. Chat replies arrive as newline-delimited JSON. [Order events](src/backend/interfaces/events/order-events.ts) use server-sent events (SSE) with [polling as a fallback](src/frontend/components/layout/AppShell.tsx). The [delivery simulation](src/backend/domain/orders/order-lifecycle.ts) derives status from elapsed time and cancellation state.

[Architecture notes](ARCHITECTURE.md) · [Database relationships](ARCHITECTURE.md#storage) · [Conversation state](docs/reports/DST.md)

<details>
<summary><strong>How Genie handles a message</strong> · Context, tools and memory</summary>

```mermaid
sequenceDiagram
    participant Web as Browser
    participant G as Genie
    participant DB as PostgreSQL
    participant T as MCP tools
    Web->>G: POST /api/chat
    G->>DB: Load profile and conversation
    DB-->>G: Preferences, state and revision
    G->>G: Interpret the request locally or with Groq
    opt Read data for the reply
        G->>T: Search the menu or inspect the cart
        T-->>G: Validated results
    end
    G->>DB: Lock the conversation and recheck context
    alt Conversation or profile changed
        G-->>Web: Ask the user to refresh
    else Context is current
        opt A cart or order change is requested
            G->>T: Submit the action for server checks
            T-->>G: Action result
        end
        G->>DB: Save messages and updated state
        DB-->>G: Commit
        G-->>Web: Send final reply
    end
```

Genie also rechecks the cart version when it relied on a snapshot. The [language model](src/backend/application/agent/llm-first.ts) can suggest an interpretation. The user approves the order and the server verifies that approval.

</details>

<details>
<summary><strong>How a dish gets into the cart</strong> · Web, chat and MCP</summary>

<picture>
  <img src="docs/cart-flow.svg" width="100%" alt="The Add button goes through the cart API. Genie calls add_to_cart in memory and external clients use Streamable HTTP. The commerce service checks the dish and saves the cart in PostgreSQL.">
</picture>

The [web cart](src/frontend/hooks/cartQueue.ts) queues edits in order. [Search](src/backend/domain/catalogue/search.ts) filters by city, diet and listed allergens, then ranks dishes using exact terms, regional names, spelling corrections and BM25 scores. The [menu estimate](src/backend/infrastructure/repositories/catalogue-repository.ts) uses preparation time and distance.

</details>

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

<details>
<summary><picture><img src="docs/badges/folder-structure.svg" align="middle" alt="Detailed folder structure"></picture></summary>

```text
twiggy-genie/
├── src/
│   ├── app/       Routes
│   ├── frontend/  Browser UI
│   ├── backend/   Services
│   └── shared/    Contracts
├── data/          Catalogue
├── database/      SQL, seeds
├── public/        Photos
├── scripts/       Setup
├── tests/         Test suites
├── evaluations/   Replays
└── docs/          Guides
```

**Follow a chat message** from the [composer](src/frontend/features/chat/Chat.tsx) through the [HTTP handler](src/backend/interfaces/http/request-handler.ts) to [Genie](src/backend/application/agent/genie.ts). When Genie needs a tool, the [MCP server](src/backend/interfaces/mcp/server.ts) passes the request to the [commerce service](src/backend/application/commerce/execute.ts).

<details>
<summary><strong>01 · Pages and routes</strong> &nbsp; <code>src/app</code></summary>

**Page and layout**

- [`layout.tsx`](src/app/layout.tsx) loads fonts, global styles and the saved theme.
- [`page.tsx`](src/app/page.tsx) mounts the [React providers](src/frontend/providers/AppProviders.tsx) and the [app shell](src/frontend/components/layout/AppShell.tsx).
- [`error.tsx`](src/app/error.tsx) and [`global-error.tsx`](src/app/global-error.tsx) provide recovery screens for page and root errors.

**Route handlers**

- [`api/[...path]/route.ts`](src/app/api/%5B...path%5D/route.ts) forwards chat, menu, cart, order and profile requests to the HTTP handler.
- [`api/auth/[...all]/route.ts`](src/app/api/auth/%5B...all%5D/route.ts) connects sign-up, sign-in and session requests to Better Auth.
- [`mcp/route.ts`](src/app/mcp/route.ts) serves external MCP clients over Streamable HTTP.

</details>

<details>
<summary><strong>02 · Frontend</strong> &nbsp; <code>src/frontend</code></summary>

The [features](src/frontend/features) directory groups screens and controls by what the user is doing.

| Feature | Where to start |
| --- | --- |
| [`authentication/`](src/frontend/features/authentication) | [Account](src/frontend/features/authentication/Account.tsx), preferences, addresses and favourites |
| [`chat/`](src/frontend/features/chat) | [Chat](src/frontend/features/chat/Chat.tsx), comparisons, history, [voice input](src/frontend/features/chat/useVoice.ts) and playback |
| [`catalogue/`](src/frontend/features/catalogue) | [Explore](src/frontend/features/catalogue/Explore.tsx), filters, restaurant menus and dish cards |
| [`cart/`](src/frontend/features/cart) | [Basket](src/frontend/features/cart/Basket.tsx), quantities and remaining budget |
| [`groups/`](src/frontend/features/groups) | [Invitations](src/frontend/features/groups/Group.tsx), member subtotals and host controls |
| [`checkout/`](src/frontend/features/checkout) | [Order review](src/frontend/features/checkout/Checkout.tsx), offers, payment simulation and the itemised bill |
| [`orders/`](src/frontend/features/orders) | [Tracking](src/frontend/features/orders/Tracking.tsx), route map, alerts, feedback and [PDF receipts](src/frontend/features/orders/receipt.ts) |
| [`playground/`](src/frontend/features/playground) | [MCP Playground](src/frontend/features/playground/MCPPlayground.tsx) for issuing tokens and trying tools |

**Shared UI and state**

- [`components/`](src/frontend/components) contains the [layout](src/frontend/components/layout), [UI controls](src/frontend/components/ui) and [illustrations](src/frontend/components/illustrations). [`styles/`](src/frontend/styles) holds global and feature CSS.
- [`providers/`](src/frontend/providers) configures TanStack Query. The [store](src/frontend/store) tracks navigation, open panels and chat state.
- [Shopping hooks](src/frontend/hooks) coordinate [queued cart edits](src/frontend/hooks/cartQueue.ts). The [API client](src/frontend/services/api-client.ts) handles HTTP calls. [Utilities](src/frontend/utils) format prices and select dish photos.

</details>

<details>
<summary><strong>03 · Backend</strong> &nbsp; <code>src/backend</code></summary>

**[Interfaces](src/backend/interfaces) · How a request enters**

- [`http/`](src/backend/interfaces/http) routes web requests. [`mcp/`](src/backend/interfaces/mcp) pairs Genie's in-memory client with the tool server. [`events/`](src/backend/interfaces/events) streams order status changes.

**[Application](src/backend/application) · How a request becomes an action**

- [`nlu/`](src/backend/application/nlu) identifies intents, dish names, quantities and constraints. [Catalogue resolution](src/backend/application/catalogue-resolution.ts) matches a selection to candidate dishes.
- [`agent/`](src/backend/application/agent) orchestrates [conversation turns](src/backend/application/agent/turn.ts), [dialogue state](src/backend/application/agent/state.ts), follow-ups and tool calls.
- [`commerce/`](src/backend/application/commerce) validates and dispatches tool calls. [`cart/`](src/backend/application/cart) resolves the active basket. [`checkout/`](src/backend/application/checkout) checks previews and records approved orders.
- [`groups/`](src/backend/application/groups) manages invitations, membership and locking. [`profile/`](src/backend/application/profile) updates saved items.

**[Domain](src/backend/domain) · Rules behind the result**

- [`catalogue/`](src/backend/domain/catalogue) ranks search results. [`policies/`](src/backend/domain/policies) exposes the shared diet and allergen checks.
- [`delivery/`](src/backend/domain/delivery) estimates travel time. [`orders/`](src/backend/domain/orders) calculates the simulated order stage.

**[Infrastructure](src/backend/infrastructure) · Storage and integrations**

- [`database/`](src/backend/infrastructure/database) manages the connection pool, transactions and timings. [`repositories/`](src/backend/infrastructure/repositories) reads the city catalogue.
- [`authentication/`](src/backend/infrastructure/authentication) resolves accounts, guests and evaluation tokens. [`security/`](src/backend/infrastructure/security) provides hashing helpers.
- [`ai/`](src/backend/infrastructure/ai) handles Groq requests and transcription. [`weather.ts`](src/backend/infrastructure/weather.ts) fetches optional city weather.

[Configuration](src/backend/config) · [Error handling](src/backend/errors) · [Logging](src/backend/logging)

</details>

<details>
<summary><strong>04 · Shared rules</strong> &nbsp; <code>src/shared</code></summary>

Both the browser and server import from this layer. The [architecture tests](tests/unit/architecture.test.ts) check that shared modules stay independent of both.

- [`contracts/`](src/shared/contracts) defines the [MCP tools](src/shared/contracts/mcp-tools.ts), including each tool’s arguments and return value.
- [`schemas/`](src/shared/schemas) validates data at runtime with Zod. [`types/`](src/shared/types) provides TypeScript definitions for food, carts, messages, orders and profiles.
- [`constants/`](src/shared/constants) holds city coordinates, dish vocabulary, dietary categories and delivery milestones.
- The top-level modules cover [dietary checks](src/shared/dietary.ts), [offers](src/shared/offers.ts), [recommendations](src/shared/recommendations.ts) and [chat search controls](src/shared/search-control.ts).

</details>

<details>
<summary><strong>05 · Data, tests and documentation</strong></summary>

**Catalogue and local setup**

- [`data/original/`](data/original) contains restaurants, dishes and sample requests. [`data/food-images.json`](data/food-images.json) connects dish names to [local photos](public/food) and credits.
- [`database/migrations/`](database/migrations) contains the PostgreSQL schema. [`database/seeds/`](database/seeds) loads the catalogue. [`scripts/`](scripts) contains the Windows database helper.

**Verification**

- [Unit tests](tests/unit) cover individual rules and import boundaries. [Integration tests](tests/integration) exercise HTTP, MCP and dialogue persistence. [Browser tests](tests/e2e) cover complete user journeys.
- [Evaluation cases](evaluations) define prompts and expected behaviour. [Runners](evaluations/runner) execute the checks. [`results/`](evaluations/results) holds saved JSON reports.

**Docs and project settings**

- [Deployment guides](docs/guides) · [Technical reports](docs/reports) · [Screenshots](docs/screenshots) · [README badges](docs/badges)
- [Environment template](.env.example) · [npm scripts](package.json) · [Next.js](next.config.ts) · [TypeScript](tsconfig.json) · [ESLint](eslint.config.mjs) · [PostCSS](postcss.config.mjs) · [Playwright](playwright.config.ts)

</details>

</details>

[Full architecture](ARCHITECTURE.md) · [Database diagram](ARCHITECTURE.md#storage) · [Dependencies and scripts](package.json) · [Deployment](docs/guides/DEPLOYMENT.md)

## Connect an MCP client

For a first call, open **MCP Playground** in the app, keep the Bengaluru profile and select **Generate token**. Choose `get_menu` and select **Run tool**. The playground uses the HTTP endpoint with its own evaluation cart.

For an external client, select **Streamable HTTP** and configure the connection.

- **Endpoint** — `http://localhost:3000/mcp` locally or `https://twiggy-genie-jade.vercel.app/mcp` on the demo.
- **Header** — `Authorization: Bearer <token>`. Generate the token on the same server. It belongs to an isolated profile and expires after **24 hours**. Keep it private and reuse it for the whole scenario.

<details>
<summary><strong>Generate a token without the playground</strong></summary>

Send a JSON profile to `POST /api/eval/token`. The response contains a `token` field.

**Live demo**

```sh
curl -fsS https://twiggy-genie-jade.vercel.app/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"city":"Bengaluru","diet":"veg","allergens":["peanut"],"budget":500}'
```

**Local server**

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
<summary><strong>Verify the connection with MCP Inspector</strong></summary>

1. Generate a token on the server you want to test. Start Inspector with `npx @modelcontextprotocol/inspector`.
2. Choose **Streamable HTTP**, enter the matching `/mcp` URL and set the `Authorization` header to `Bearer <token>`.
3. Connect, open **Tools** and list the tools. Call `view_cart` with `{}`. A new profile starts with no items and the budget you supplied.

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

The [27 December 2026 run](evaluations/results/submission.json) used a local production build, PostgreSQL and local interpretation. The figures cover all 40 supplied requests, including follow-ups and result checks. They measure this local run only.

| Metric | Result |
| --- | ---: |
| Successful tasks | **35 / 40 (87.5%)** |
| Detected constraint violations | **0** |
| Mean tool calls per task | 3.025 |
| Mean elapsed time | 124.075 ms |
| 95th percentile | 215 ms |
| Estimated model cost | $0 (no model calls) |

<details>
<summary><strong>Why five tasks missed</strong></summary>

The catalogue had no paneer biryani in Pune, no chicken biryani in Delhi or Pune, and no qualifying tree-nut-free dessert under ₹150 in Mumbai or Hyderabad. All five requests remain in the denominator. The [evaluation report](docs/reports/EVALUATION_REPORT.md#misses-retained-in-scoring) lists their IDs and the separate high-value checkout test.

</details>

<details>
<summary><strong>Feature coverage and limits</strong></summary>

| Area | What to check |
| --- | --- |
| M1 · Accounts | Guest access, email sign-in, saved addresses, diet, allergens and budget |
| M2–M3 · Commerce and MCP | Filtered menus, distance-based ETA, shared cart rules, expiring confirmations and simulated delivery |
| M4–M5 · Genie and safeguards | Clarification, quantity edits, replacements, checkout approval and server-side checks |
| M6 · Evaluations | Run `npm run eval` against a local test server. See [results and limitations](docs/reports/EVALUATION_REPORT.md). |
| G1–G3 · Conversation | **How Genie helped** shows tool steps. Progress streams during a turn and reply text arrives after commit. Delivered personal orders inform suggestions. SSE updates tracking in chat. |
| Bonus | Hindi and Hinglish, group invitations, time and weather picks, voice input and playback. Voice depends on device support and weather can be disabled. |

</details>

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

For a capped live check, run `npm run eval:smoke`. It uses up to 12 synthetic turns and 24 provider attempts, including retries. Compare successful outcomes with accepted interpretations and wording calls to see where local recovery helped.

The following live checks also consume provider quota.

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
