# Natural language understanding in Twiggy Genie

## What changed

The same order flow now consumes a structured turn for typed and dictated messages. The parser works independently of PostgreSQL, React and MCP. It keeps the original utterance, a whitespace-normalized NFC string and a separate matching string. This lets the dialogue manager check approval against the original message even when a language rule or spelling correction changed the matching string.

The entry point for isolated use is `understand({ text, context }, provider?)`. In chat, `agent/input.ts` calls the same two stages separately. It parses once, obtains the relevant cart snapshot if necessary, then resolves the turn. It reuses the cart read in dialogue routing. The NLU module never receives a tool client.

| Part of the result | Interpretation |
|---|---|
| `original`, `normalized`, `canonical`, `language` | User text, normalized text, parser aliases and heuristic input language. The selected UI language still controls the answer. |
| `primary`, `secondary`, `action`, `rank`, `cart` | Main request and related intents, quantity adjustment, comparison and cart scope. These describe the request and carry no permissions. |
| `entities`, `limits`, `negated`, `exclusions` | Extracted dish, restaurant, cuisine, portion size, quantity, budget, time, diet, spice and exclusions. The budget retains the amount and strictness separately. |
| `reference`, `index`, `resolvedReference` | An ordinal, focus or displayed set, with a candidate name from context when available. The agent still selects actual catalogue IDs and validates cart revisions. |
| `validation`, `issues`, `source`, `provider`, `inferred` | Valid, clarify or unsupported, plus reasons, local/hybrid/fallback provenance, provider outcome and accepted search hints. |

No default quantity is inserted into the NLU result. A later commerce decision may default to one. A budget can be missing, unknown, explicitly removed or supplied. A bare number answering a budget question is marked inferred. Zero remains an explicit value and triggers clarification. Clearing a conversation limit leaves the saved profile in force. Diet and allergen restrictions remain subject to commerce policies.

## Examples

The earlier behavior column describes the code paths before this change. These are examples of the new contract, not a measured comparison of two models.

| Request | Earlier parsing | Current interpretation |
|---|---|---|
| “bhai do dosas under 300 in half an hour, peanuts nahi” | Quantity, duration and exclusions depended on separate rules or model interpretation. | Two dosas, total below ₹300, 30 minutes, peanut exclusion. |
| “मुझे दो डोसा ३०० रुपये से कम में ३० मिनट में बिना मूंगफली के दिखाओ” | Hindi conversion happened before the agent received the message. | Same constraints. The original Hindi, detected script and canonical search are available separately. |
| “Order two large dosas from Spice-House 7 under ₹1,250” | The text following “from” could include the budget. | Restaurant name preserves its number and hyphen. Quantity is two, size is large and budget is strictly below ₹1,250. |
| “order dosa without cashews and garlic” | A known allergen could hide a restriction the catalogue cannot verify. | Clarification before a cart change. |
| “Which would hurt my wallet the least?” | Provider interpretation was embedded in the order flow. | A validated comparison hint can select the lowest actual price. Without a usable hint the assistant asks for clarification. |

## Trust and fallback

Local rules handle recognized requests and explicit dialogue actions. Missing targets, conflicting preferences, some unsupported restrictions and common instruction-override patterns trigger a clarification or an unsupported result. No classifier can detect every adversarial phrase. Prompt filtering is only one check. The provider receives bounded names and constraints as data, with no checkout tokens, addresses or account identifiers supplied by the context builder. The raw user message may itself include private data.

Groq uses the existing AI SDK adapter and a strict Zod search schema. The application accepts grounded query/cuisine terms and a limited comparison vocabulary. Model-supplied quantities, limits and approvals have no authority. Failures, invalid output and quota exhaustion use the usable local interpretation or ask a question. A clarification clears stale checkout approval. Profile checks, transactional writes, idempotency and confirmation challenges still run in the existing commerce path.

## File inventory

All source paths below are relative to `src/backend`.

- Added `application/nlu/contract.ts`, `normalize.ts`, `hindi.ts`, `constraints.ts`, `actions.ts`, `dialogue.ts`, `coverage.ts`, `parse.ts` and `understand.ts`. These reuse the Hindi input dictionary, quantity grammar, comparison vocabulary, preference extraction and the existing search schema.
- Added `application/agent/input.ts`. Updated `agent.ts`, `browse.ts`, `conversation.ts`, `dialogue.ts`, `follow-ups.ts`, `genie.ts`, `hindi.ts` and `preferences.ts` in the same folder. Response formatting and state updates stay in the agent.
- Updated `infrastructure/ai/groq-interpreter.ts` to implement the application-owned contract.
- Added `tests/unit/nlu.test.ts` and `evaluations/runner/nlu.ts`. Extended `tests/unit/architecture.test.ts` and `tests/integration/commerce-mcp.ts`. Updated `README.md`, `ARCHITECTURE.md` and this report.
- No files removed. No new packages, environment variables, migrations, frontend changes, MCP tools or route changes.

## Configuration and verification

Use the existing project setup. The optional provider reads `GROQ_API_KEY`, `GROQ_MODEL` and `MODEL_TIMEOUT_MS`. The default model is `openai/gpt-oss-120b`. A provider attempt uses the existing timeout and no retries. Run the two NLU commands in the [README](../../README.md#evaluation) to exercise the parser without an app server. The live mode sends synthetic prompts and consumes Groq quota.

The small NLU evaluation expects safe clarification offline for two cases that need the provider. The live version expects a successful comparison and a grounded dish search for those same cases. Both check the eight deterministic cases. The supplied 40-case evaluation and its checked-in baseline are unchanged.

## Local verification

- TypeScript, ESLint, formatting of the changed TypeScript files and the production build passed.
- All 118 unit and architecture tests passed across 11 files. The existing quantity test caught an ambiguity in “make that one”. The parser now preserves one as the quantity in this edit while “the second one” remains a reference.
- The Commerce API and MCP integration suite passed, including isolation, duplicate requests, concurrent checkout, high-value confirmation, mixed-language requests and stale approvals.
- All 14 Playwright tests passed on a local production server, including order delivery and reorder, simulated voice capture, permission failure, authentication and group permissions. After the quantity fix, all seven workflow tests and the API suite passed again on the rebuilt app.
- The NLU evaluation passed 10/10 offline with zero provider calls and 10/10 live with two Groq calls. Eight cases bypassed the provider in both modes.
- The unchanged fallback evaluation passed 35/40 with zero guardrail violations. It made 118 tool calls (2.95 per case) compared with 119 in the checked-in baseline. Cases 5, 15 and 29 still lack the requested biryani in the selected cities. Cases 20 and 34 returned dessert alternatives. The same five missed in the baseline. The final local fallback run averaged 75.05 ms per case with a 154 ms p95. This run shows no improvement in overall task success.

## Limits

- Language detection and spelling corrections use rules. Short phrases can be ambiguous. Search coverage depends on the dish vocabulary, catalogue and explicit wording. Unsupported restrictions and multi-dish instructions may need a follow-up.
- The model can suggest a search or comparison but cannot freely translate arbitrary new dishes, invent constraints or plan a series of cart mutations. A literal evidence check can reject valid synonyms.
- No additional history store or cross-session memory was introduced. The existing conversation state supplies the available context. Input language detection does not change the reply language.
- The evaluation sets are small. Local timing, synthetic voice checks and two live provider calls do not establish production latency, recognition accuracy or general model quality.
