# How Twiggy Genie handles an order

A request starts with an authenticated identity. The browser never selects the order owner. The only exception to a private cart is explicit membership in a shared group with one designated host.

```mermaid
flowchart TB
  UI[Next.js web app] -->|session| API[HTTP routes]
  UI -->|chat stream| Genie[Genie orchestrator]
  Genie -->|message and bounded context| Parser[NLU]
  Parser -->|free-form interpretation and optional wording| LLM[Groq via AI SDK]
  LLM -->|structured fields| Parser
  Parser -->|validated turn or clarification| Genie
  Genie -->|SDK paired transports| MCP[Twiggy MCP tools]
  Client[Inspector or assistant] -->|Streamable HTTP with bearer| MCP
  MCP --> E[execute]
  API --> E
  E --> C[Commerce transactions]
  C --> PG[(PostgreSQL)]
  PG -->|timestamps and snapshots| SSE[Order events]
  SSE --> UI
```

## Design decisions and trade-offs

| Decision | Why it fits Twiggy Genie | Cost or limit |
| --- | --- | --- |
| One Next.js app | The web API and MCP server share commerce rules and one deployment. | They scale and release together. |
| PostgreSQL transactions | Cart locks and version checks protect concurrent edits. | The app needs a connection pool and short transactions. |
| JSONB dialogue state | Conversations can gain optional fields without rewriting older rows. | The application validates and expires nested state. |
| In-memory MCP for Genie | The SDK calls the same tools without a network round trip. | Genie and the tool server must share a process. |
| Streamable HTTP for remote clients | Standard MCP clients can connect independently. | Each request needs a bearer check and a transport. |
| Groq with local rules | A model can interpret free-form requests. Local controls still work during provider outages. | Provider delays and ambiguous interpretations require bounded retries and validation. |
| Server-issued checkout preview | The user approves a specific bill and cart version. | Changes or expiry require a new review. |
| SSE with polling | The browser receives order changes and recovers after disconnection. | Streams and fallback polling both generate reads. |
| Simulated delivery | Tests can reproduce the lifecycle without a courier or payment account. | Status reflects elapsed time, with no restaurant or rider integration. |

## Startup and interactive updates

- `POST /api/bootstrap` resolves the existing identity or initializes a rate-limited guest. It returns the profile and cart together. Personal reads use a single snapshot query. Shared carts retain membership and expiry checks. Menu reads skip write locks.
- The browser caches menu results by city, coordinates, diet, allergens, cuisine, spice and group mode. It renders initial picks from the menu and refines them with weather and history. Changing delivery preferences uses `PATCH /api/profile?include=cart` to refresh the profile and cart together. Existing profile clients keep their original response.
- A pending cart overlays the last confirmed result. Writes run serially and adjacent unsent quantity assignments for the same dish collapse into one. Failure drops dependent edits, restores the last confirmed view and refreshes the cart. The review shows a provisional bill while edits finish. Placement requires a verified server preview.
- History deletion hides the conversation in cached searches, restores it on failure and resets the active thread only after success.

### Recovery in the browser

Profile, checkout, order history and the success view load on demand. The primary screen stays usable when order history fails. Route and root error boundaries offer recovery for render failures.

The browser client budgets 15 seconds for normal requests and 30 seconds for chat. A transport failure can trigger one retry of a GET or a cart edit with the original idempotency key. A broken chat stream preserves the draft and refreshes commerce state. Chat and checkout submissions never replay automatically. Review must refresh an expired preview before the confirmation button returns. Invalid order events trigger an order refresh and polling recovery.

See [performance measurements](docs/reports/PERFORMANCE_REPORT.md) and [failure checks](docs/reports/EVALUATION_REPORT.md#accessibility-and-resilience).

## Folder map

| Directory | Responsibility |
|---|---|
| `src/app` | Next.js entry points, pages, layout and route exports |
| `src/frontend/features` | Authentication, chat, catalogue, cart, orders, checkout, groups and MCP playground |
| `src/frontend/components` | Layout, shared controls and illustrations |
| `src/frontend/providers`, `hooks`, `store`, `services`, `styles`, `utils` | Query provider and reduced-motion styles, shopping hook, UI state, API calls, styles and formatting |
| `src/backend/domain` | Search, dietary rules, delivery calculations, order lifecycle and domain errors |
| `src/backend/application` | Commerce execution, cart sessions, checkout, groups and conversation orchestration |
| `src/backend/infrastructure` | PostgreSQL connections and transactions, catalogue repository, authentication, Groq and hashing |
| `src/backend/interfaces` | HTTP handlers, MCP server and client, order events |
| `src/backend/config`, `errors`, `logging` | Environment settings, request and error handling, structured logs |
| `src/shared` | Constants, schemas, inferred types and MCP contracts |
| `database` | SQL migrations and seed runner |
| `tests` | Unit, architecture, integration and end-to-end tests |
| `evaluations` | Evaluation runner and saved results |
| `scripts` | Windows helper for local PostgreSQL |

The import checks in `tests/unit/architecture.test.ts` guard against cycles and cross-layer source imports. The app composes the frontend and backend. Each side can use shared modules. Shared modules stay independent of both sides. Backend domain rules depend only on other domain code and shared definitions. The application services still use concrete PostgreSQL operations and the existing MCP and Groq wiring.

Keep shared domain code independent of the browser, PostgreSQL and Next.js. Route handlers and MCP tools delegate to the same commerce entry point. Browser components can import domain types and schemas directly. They reach server operations through the existing HTTP endpoints.

## Boundaries

- Next.js serves the page, JSON routes, chat and remote MCP from one application. The shared schemas in `src/shared/schemas` and `src/shared/contracts/mcp-tools.ts` validate profiles, tool arguments, catalogue records and return shapes.
- Better Auth owns email/password sessions. Demo sessions use an HTTP-only cookie. Evaluation credentials are 32 random bytes returned once and stored as a SHA-256 digest with 24-hour expiry. Each token creates an isolated principal. The remote MCP endpoint requires an evaluation bearer even if a browser cookie is present.
- Every HTTP MCP request uses a fresh SDK server bound to the authenticated user and a stateless Web Standard Streamable HTTP transport. The SDK client inside Genie uses the same registered tools over linked in-memory transports. This avoids a second network round trip and avoids forwarding browser credentials to an external model. The developer playground exercises real HTTP.
- In `llm_first`, the application sends the current request, up to four recent exchanges, bounded choices, relevant limits and a cart summary to Groq before local classification. It redacts identifiable patterns such as phone numbers and email addresses and omits stored addresses, member names, credentials and internal IDs. Controls and confirmation use the original message locally. The legacy `hybrid` route calls the provider selectively. The `local` route uses deterministic handling.
- A validated proposal can direct reads or veto an action. Dish names, cuisine, spice and meal context are separate. For an either/or search the server ranks eligible results for each requested dish from one city catalogue lookup. Only the server resolves displayed listings and checks the user's command, fresh menu, ownership, limits and confirmation. Repeating an order during review can refresh the preview. The model cannot place an order. Retrieval and optional wording finish outside the chat transaction, with a read-only MCP guard and cart, profile and conversation checks before saving.
- Greetings and farewells can use the interpretation call. Most successful searches, alternatives and comparisons can use a second Groq call with a redacted request, tone, language, constraints and up to three verified candidates. Groq can select a reason such as a lower price or shorter ETA. The server calculates the difference. The server validates prose and inserts facts using protected slots. An invalid draft can use a separately checked phrase from the same response or the local answer. Both stages share a deadline and one retry. Replies stream as newline-delimited JSON events with tool calls, optional usage, conversation ID, text fragments and final message. Stored metrics distinguish proposal validation, final routing, interpretation and wording outcomes without prompts or provider error bodies.
- All raw restaurant descriptions stay in the original data and database. A positive field list strips them before any model or UI response. Tool descriptions and authentication are never taken from the catalogue.

## Code boundaries and failure handling

- `execute.ts` is the shared application entry point. Strict input validation precedes connection acquisition. The PostgreSQL transaction in `transaction.ts` acts as a unit of work. It passes one client to `commerce-service.ts` and commits only after the result satisfies the tool schema. HTTP and MCP adapters keep their own response formats.
- `cart-session.ts` resolves membership, locks the active cart and constructs a catalogue repository with that client. Reads for cart actions load current dishes and the requested dish. Profile and group operations skip that catalogue load. Search and reorder use city data. `search.ts` ranks results, `group-service.ts` manages membership, and `checkout-service.ts` validates checkout. Tracking is a read. Cancellation locks the matching order.
- A profile uses `FOR NO KEY UPDATE` so concurrent edits serialize while a new conversation may hold a foreign-key reference to that profile. A stronger profile lock can stall the first tool call while the chat transaction waits for its result.
- HTTP cart edits optionally reserve a per-user key in `cart_requests` in the same transaction. A competing insert waits for success or rollback. Replays of the same normalized action read the current active cart. Different operations or arguments conflict. This covers add, remove, update, replace, clear and reorder. Chat uses its own namespaced reservation in the same table. Direct MCP calls remain separate. Schedule key cleanup only after defining the supported retry window.
- `genie.ts` owns thread persistence and streaming. `agent.ts` and `cart-actions.ts` receive a typed MCP caller and the agent accepts an optional interpretation strategy. `groq-interpreter.ts` isolates the provider. The MCP server factory binds identity per request. The order state machine derives progress from time, and EventSource subscribers update the React Query cache for up to two active orders. Additional orders shorten the fallback poll from 12 to 4 seconds. Replayed events and stale polls cannot reverse a lifecycle transition. The browser loads pdf-lib on demand to generate receipts from order snapshots. Complex scripts use local canvas rendering. Zustand handles navigation and chat state. Checkout previews are discarded when unmounted.
- `error-handler.ts` caps incoming commerce and MCP JSON below 64 KiB, including streamed bodies. Unexpected errors produce a generic response and a structured event with timestamp and error type. Keep credentials, prompts and addresses out of logs. `environment.ts` validates pool and model tuning.

## Storage

```mermaid
erDiagram
  USER ||--o{ SESSION : authenticates
  USER ||--o{ ACCOUNT : owns
  USER ||--o| PROFILE : configures
  USER ||--o{ TOKEN : receives
  PROFILE ||--o| CART : owns
  CART ||--o{ MEMBER : invites
  PROFILE ||--o{ MEMBER : joins
  CART ||--o{ ITEM : contains
  RESTAURANT ||--|{ DISH : offers
  DISH ||--o{ ITEM : identifies
  PROFILE ||--o{ CONFIRMATION : authorizes
  PROFILE ||--o{ ORDER : places
  PROFILE ||--o{ CONVERSATION : starts
  CONVERSATION ||--o{ MESSAGE : records
```

The first migration is transactional and repeatable. Drizzle runs the migration and JSON imports. The commerce service uses parameterized PostgreSQL queries and explicit transactions for row locking. IDs, ownership, memberships and quantities are relational. Catalogue fields, profile/address, chat state and immutable order summaries use JSONB. The receipt records original item details and prices. Image metadata lives in the checked-in asset manifest.

## Selection and delivery

Only restaurants in the delivery city are considered. Search applies the stored diet and allergens before optional restrictions. Vegetarian excludes eggs. Jain requires both vegetarian and Jain-friendly flags. Eggetarian permits eggs and vegetarian items. A group contribution also checks its owner's and the host's restrictions. The host address stays private from guests. Guests change their own contributions. The host locks the cart before checkout. Links expire in two hours.

The demo uses the supplied open flag. Hours are informational. Travel is the ceiling of three minutes per Haversine kilometre. Use optional address coordinates or the city centre. The slowest dish determines prep time. There are no extra fees. The menu is small enough to rank eligible rows for one city in memory. At larger scale push search into indexed SQL and use a geographic index.

### Personalized recommendations

The welcome screen and agent share `src/shared/recommendations.ts`. Both derive taste from delivered personal orders among the current user’s latest 50 orders. Each dish family counts once per order. Recency, frequency, cuisine, restaurant, typical spend, spice, meal time in Asia/Kolkata and weather affect the ranking. A fresh menu supplies price, availability and ETA. Current restrictions, remaining budget and cart restaurant take priority.

Explicit chat tastes live in the existing expiring dialogue state. They affect personalized searches without editing the profile. New chats derive suggestions from the saved profile and order history. Quick replies use the normal chat path. Memory and suggestion handling use read-only tools and invalidate pending checkout approval.

The authenticated `GET /api/weather?city=Bengaluru` route and the agent share a per-process city cache. Only fixed city-centre coordinates and requested weather fields go to Open-Meteo. The server waits up to 1.2 seconds before proceeding without weather, caches successful results for 30 minutes and retries failures after one minute. Weather requests run outside chat transactions.

## Voice and language

The composer sends an optional language code (en or hi) with each chat turn. Hindi requests map common food and action phrases to the same agent logic. Hindi replies are formatted before streaming and saving. History preserves the original user input.

`POST /api/voice` accepts up to 2 MB of audio with an authenticated session or demo token. It validates language and format and rate limits uploads. A single Whisper request includes static food vocabulary. English mode allows language detection for mixed Hindi and English. Hindi mode pins Hindi. The server rejects silence and exact prompt echoes and can add an optional `review` flag for uncertain segments. Audio is never stored by the app.

The client uses one stream for recording and visualization. Browser dictation keeps the latest interim transcript when interrupted and flags reported confidence below 0.6 for review. Cancellation discards incoming results. Both input paths offer optional local dish corrections using the shared phonetic matcher and common split-word variants. Incomplete phrases stay editable and users can append another recording. Only explicit Send enters chat. An optional `source` and `uncertain` flag accompany chat input. Uncertainty forces read-only clarification. The flags never authorize a write.

Playback selects hi-IN for Devanagari and en-IN for Latin text, waits for delayed voices and reads short chunks sequentially. A start timeout or synthesis error triggers one retry per chunk. Stop, recording and navigation invalidate old callbacks. Browser performance marks under `genie.speech.*` carry playback events without transcript text.

Voice tests use mocked Whisper responses, browser dictation, media events and speech synthesis. They verify draft handling and formatting. Real microphone accuracy and device voice quality require separate listening tests.

## Entity recognition and catalogue resolution

Each objective carries the parser's existing slots. The turn also exposes ordered, Zod-validated mentions with objective and item indices, source evidence, scope and validation issues. The recognizer reuses the same multilingual normalization, constraint extraction and optional structured interpretation call. A recognized name or allergy describes a request, never a verified catalogue fact.

The agent links displayed positions against the conversation snapshot before retrieving new choices. For named searches it obtains city-scoped records through existing MCP tools and passes bounded candidates to a pure resolver. Only a unique, reliable match can identify a named mutation target. Partial, fuzzy and model-only suggestions require user selection. The existing commerce services still enforce ownership, availability, dietary policy, cart validation and explicit checkout confirmation. See [entity recognition and resolution](docs/reports/ENTITIES.md) for matching rules and measured limitations.

## Intent classification

Each NLU result includes an ordered list of objectives. The [intent report](docs/reports/INTENTS.md) covers capabilities and measurements. The classifier segments the original request, reuses the existing parser per clause and associates each objective with an immutable registry entry. Dependencies must point backwards. Ambiguous compound reads can share one Groq call. Only locally identified operations qualify for compound writes.

Chat keeps a bounded previous list and separate references for the selected dish, recommendation and last order. Immediate cancellation requires an unambiguous order reference and an eligible status. A clear-cart confirmation is bound to a conversation revision, expiry and cart digest. The internal MCP client rechecks the reviewed cart inside the removal transaction. Interruptions invalidate pending clear requests. Aggregate diagnostics count reference types and uncertain voice turns.

The agent handles supported sequences with the existing per-user MCP client. It resolves targets and checks constraints before writing, executes serially and stops on the first unconfirmed operation. Each tool retains its own transaction boundary. Checkout approval remains a separate turn.

## Natural language understanding

The default router detects each message’s language independently of the dictation setting, which breaks ties for ambiguous input. See the [implementation report](docs/reports/NLU.md) for examples and test results.

1. `agent/input.ts` takes the original text and calls `nlu/parse.ts`. The parser retains the input, normalizes whitespace and Unicode, and derives a separate string for matching aliases. It extracts action, search terms, quantity, preferences, references and conflicts. Restaurant spans are protected during rewrites.
2. The agent supplies a read-only snapshot to `nlu/understand.ts`. It reads the cart only when needed for interpretation and reuses that read during routing. The snapshot limits lists to six names and truncates names and prior searches to 120 characters. It omits credentials, user IDs, addresses, full history and checkout tokens.
3. Local rules resolve known intents. For unfamiliar requests, `groq-interpreter.ts` uses a typed search tool with bounded context. Search terms and inferred cravings need evidence from the request. Comparisons and cravings come from fixed lists. Cravings affect ranking only. Hybrid turns can call only read tools. Quantities, spending limits, diet and checkout permission remain under application control.
4. Eligible suggestions can include a brief question from the interpreter. When interpretation is skipped, the read-only agent retrieves candidates first. Only a successful suggestion can send `groq-reply.ts` the language, tone, goal, preference, follow-up status, attribute labels and up to three menu entries with name, price, rating and ETA. Cart version, dialogue revision and profile are rechecked before persistence. Only a question with approved words and one `{pick}` slot can be displayed. The app inserts the menu item, price, rating and ETA from tool results. Invalid wording falls back locally.
5. Both paths run before the conversation lock. The shared request helper allows one retry within the original timeout for transient failures or invalid tool output. A retry drops the optional wording request. Rate limits require a short Retry-After. Wording alone has a three-second cap. Logs include the operation, failure category and attempt count. The SDK's automatic retries are disabled.
6. The agent handles a request for clarification before commerce actions and invalidates outstanding approval. Only the original explicit affirmative can proceed against a pending preview. `agent/preferences.ts` applies current-turn constraints to existing dialogue state. The NLU layer does not persist a second copy of the conversation or its interpretation.

## Catalogue retrieval

`shared/constants/food-search.ts` maps regional terms to canonical names and descriptive cues to dish families. The search service combines literal matches and attribute relevance before the result limit. Explicit sort orders take priority. Chat stores a bounded set of tags and optional keywords in the search frame. It ranks eligible families with the existing personalization scores and returns up to three distinct options. Expanding an alias never grants write access.

`shared/constants/dish-terms.ts` supplies a common dish vocabulary for catalogue and chat search. Corrections use bounded edit distance with adjacent transpositions and a phonetic key for Romanized spellings. The token matcher rejects ties and requires all corrected tokens to occur in one known dish term. Fuzzy turns can only call read tools.

`domain/catalogue/bm25.ts` treats each eligible dish family as one document so duplicate portions and restaurants do not inflate term frequency. BM25 uses k1 = 1.2 and b = 0.75. Its bounded score ranks candidates within literal, semantic and approximate match groups. Explicit price, rating and ETA sorts still take priority.

The six city menus contain 500 records each. A single city-scoped recommendation read covers the current dataset. The offline retrieval evaluation uses original menu prices and preparation times as an ETA proxy, a ₹500 cap and a peanut exclusion. Recheck coverage and the 500-row limit before scaling the catalogue or adding embeddings.

## Conversation turns

The optional fields in each version 1 search frame hold one pending question, up to twelve omitted dish names and the subject of an alternative search. A short reply can complete a search for five minutes. `slots.ts` retains parsed constraints and turns a recognized answer into a read-only search. A guest count alone never authorizes adding portions. A named resume searches the two saved frames and drops displayed choices when stricter restrictions invalidate them.

`recovery.ts` uses profile-filtered MCP results to check availability, diet, declared allergens, budget, delivery and spice. Only eligible alternatives reach the user. When a profile already hides a dish, Genie cannot infer the reason for its absence. Dish-name exclusions cannot establish ingredient safety.

The [dialogue state report](docs/reports/DST.md) describes version 1 of the JSONB contract. PostgreSQL binds a thread to its owner. The root fields retain the active filters, presentation order, edit target and checkout reference. A bounded tracking section adds revision, objective IDs, scoped mentions, lifecycle, recent tool results and up to two suspended searches. The tracker expires idle context after 30 minutes and displayed choices after five. The saved profile is separate.

The streaming handler reads the owned conversation and prepares a turn before acquiring the transaction lock. It then locks the conversation, checks the revision and profile, rechecks any cart snapshot, and dispatches through the existing MCP client. The browser supplies an optional request UUID and expected revision. A separate durable reservation in the existing request table prevents replay after a partially completed turn. A stale submission returns a stream error. The application does not retry it. Commerce transactions remain independent of the final atomic message pair and state update.

The transition functions consume interpreted requests and observed tool outcomes. No provider controls state revisions, checkout tokens or tool success. A displayed choice is checked against the current menu before selection. Search interruptions preserve the original display order without restoring expired approvals. An affirmative response can request review of an existing cart. It never adds an arbitrary first suggestion.

- Each thread tracks the city, active topic, displayed choices, focused dish, search restrictions and pending actions. A city change drops stale choices and approval. Resetting a search keeps dietary exclusions and the cart.
- `dialogue.ts` distinguishes the current cart, previous orders, displayed choices and a wider menu search. `conversation.ts` answers questions about the displayed choices locally, including ties. A focused suggestion supports “add that one”. Allergen answers describe listed information and acknowledge unknown kitchen cross-contact.
- `browse.ts` searches via MCP before ranking price, delivery, rating or spice. Relative requests use strict limits against the referenced dish. Independent limits carry across refinements. Pagination skips previously displayed dish families. The 500-result cap covers the supplied city datasets. Larger menus will need server-side ranking or pagination.
- Groq receives bounded context for routed free-form messages. Its structured interpretation can suggest a comparison. Catalogue facts and order decisions stay in application code. Direct comparisons and cart review work with the provider offline.
- An unfinished add stores the ordered listing IDs, quantity, display expiry and cart version. A change of cart or interruption invalidates the implied permission to finish that add. A typed operation is generated by application code after checking the original user message. It never accepts a model-provided order or dish ID.
- The general food guide uses reviewed recipe examples. Menu facts and listed allergens remain separate. A receipt uses the existing order card, whose current status can supersede the historical reply.
- A question during checkout clears the pending approval. The next affirmative message can request a new preview. Placement requires separate confirmation.

- `preferences.ts` carries the chat’s spending limit, delivery time, spice range, diet and exclusions across searches and edits. The saved profile still applies. Clearing the cart or completing checkout resets the ordering context.
- `follow-ups.ts` distinguishes a new quantity from a relative adjustment. It resolves a follow-up against the user’s own cart lines. A clarification about multiple lines is valid only for the same cart revision. Replacements use one `replace_cart_item` call.
- “My usual” shows a suggestion. “Order my usual” checks the latest delivered personal order against the live menu and current constraints. An identical cart is previewed again. A different nonempty cart is left alone. Multi-item repeats use the existing transactional `reorder` tool.
- No follow-up can reuse a previous checkout approval after an edit. The next confirmation must refer to a fresh preview.

### Conversation repair and metrics

An unresolved request leaves a short-lived fingerprint in dialogue state. A repeated unknown nickname prompts a more specific question. Within five minutes, an explicit correction like “I meant dosa” can map a single unknown word to a known dish term if a fresh catalogue search returns a matching suggestion. The last eight mappings remain local to that conversation. An intervening turn clears the pending correction. Reset, forgetting preferences, city changes and 30 minutes of inactivity clear learned names. Reuse runs a read-only search under current constraints and never replays an action.

The assistant message JSON stores versioned metrics in the same transaction. Streaming and history omit them. Latency runs from chat stream start through preparation of the saved reply, excluding final persistence. The retrieval timer covers read-only MCP calls. Execution measures dispatch time excluding those reads. After commit the final stream event includes server timing through first text and completion. The browser also measures `genie.firstText` and `genie.total` from submission. These measurements include network time and are available through the Performance API. Failed transactions are absent. The fallback denominator counts turns that attempted interpretation or wording. Requests count logical calls, and token totals sum available provider usage events including reported retries. Missing usage can undercount costs. Clarifications and unavailable matches are separate from unknown requests.

## Choosing a replacement

An explicit request such as “swap the paneer for something less spicy” takes precedence over a spice comparison. “Which one is less spicy?” remains a read. Directly naming a replacement still follows the existing dish resolution path.

```mermaid
flowchart TD
    Request[Compare against an owned cart item] --> Source{One matching item?}
    Source -->|No| Ask[Ask which item to change]
    Ask -->|Selection| Source
    Source -->|Yes| Search[Check menu, diet, allergens, time and budget]
    Search --> Options{Eligible alternatives?}
    Options -->|No| Keep[Keep the original cart]
    Options -->|Yes| Choose[Show up to three options]
    Choose -->|Cancel| Keep
    Choose -->|Selection| Validate{Cart and dish still valid?}
    Validate -->|No| Keep
    Validate -->|Yes| Swap[Replace in one transaction]
    Swap --> Review[Review the updated cart before checkout]
```

Genie invalidates the previous chat approval when a swap starts. The optional `replacement` record in conversation state holds the source IDs, cart fingerprint, comparative limits, requested quantity, candidate dishes and a five-minute deadline. The fingerprint includes the cart version and each member’s lines. Existing profile and search constraints still apply.

The server checks the selected listing again and compares the cart fingerprint under the cart lock before calling the existing replacement logic. A selection preserves quantity unless the user requested another count. A standalone “yes” cannot select an option or place an order during this step. An expired, cancelled or unrelated turn clears the pending choice.

## Checkout invariants

1. Lock the profile and active cart. Validate every item with the current catalogue and profiles. One restaurant per cart.
2. Create a random five-minute confirmation. Bind it to the owner, cart revision and digest of the validated cart plus destination/profile. Replace earlier previews.
3. Show a receipt. The web assistant accepts only a separate affirmative message while a preview is pending. An approval may also request tracking. After successful placement Genie tracks the exact returned order ID. A tracking failure cannot repeat placement. Other actions cancel that conversational approval path. A budget exception requires explicit approval.
4. Above ₹2,000 the first placement attempt records a challenge. Even an early high-value flag cannot complete checkout. A second affirmative action must send the high-value acknowledgement.
5. Revalidate under lock. Insert the immutable order, clear the cart and invalidate the preview in the same transaction. A racing or repeated submission cannot create another order.

The web checkout computes hints locally from the eligible catalogue, profile and shared offer rules. A swap uses the existing atomic replacement tool. Financial changes require a fresh server preview. The simulated payment method and bounded kitchen and delivery notes are optional receipt metadata stored with the order. They do not affect pricing, approval or reorder. A simulated payment failure stops before the placement request.

External assistants control their own conversations. They must show the user the preview and collect consent. The server can verify credentials, preview state and acknowledgements but cannot observe an independent client's human interaction.

## Delivery and recovery

Status comes from the persisted creation time and terminal cancellation flag. The simulation advances at 0, 10, 25, 50 and 90 seconds. Only the first two states allow cancellation. These accelerated transitions are independent of the catalogue ETA. A bounded SSE stream checks status every two seconds. EventSource reconnects and the browser also refreshes pending orders. No persistent application worker is required.

A dedicated, small PostgreSQL pool serializes messages for a conversation without blocking the main commerce pool. Tool actions commit independently, so after a disconnected chat review the cart or order history before retrying. A production expansion should add expiry cleanup for demo users, durable request idempotency for conversational edits, stronger public abuse controls and telemetry with data retention limits.
