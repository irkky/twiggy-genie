# Dialogue state tracking

Local verification on 23 December 2026. The starting point was commit `59840e7`. The application already had hybrid interpretation, an ordered graph of intents, scoped NER mentions, catalogue resolution, a mutable agent state and PostgreSQL conversation rows. This change keeps that same row and agent.

## Phase 1 verification on 24 December 2026

The local offline run matched all 35 labelled dialogue turns. The commerce suite passed 35/40 with zero recorded violations and 3.025 tool calls per case. Cases 5, 15, 20, 29 and 34 remain unresolved. The integration suite also exercises Hinglish quantity corrections, named search resumption after cart inspection and chained food, spice and delivery preferences. These checks used the deterministic parser.

## Contract and lifecycle

Previously the handler passed unchecked JSON into the agent, which edited it while the conversation row was locked, including during model calls. State had no revision, explicit goal stack or record of whether tools had succeeded. A new question could discard the context needed to return to a search.

The version 1 Zod contract keeps identity and ownership in `conversations.id` and `uid`. The root retains the existing filters, combined and per-item caps, quantity, displayed food cards in their original order, comparison bounds, focus, cart edit target and checkout token. Added fields cover headcount, meal occasion, presentation revision and expiry, and a checkout binding. Displayed cards remain a presentation snapshot. The server never uses the tracker as the source of an order total or order status.

The tracking section contains a monotone revision, update time, operation, goal, lifecycle status, intent IDs, progress, clarification reason, scoped entity evidence and the latest turn’s verified event summaries. Mentions retain objective and item indices, scope, explicit or inferred state, source, exclusion and linking status. Missing fields are absent. Unknown, unresolved and removed information stays distinct from a verified result. Unaccepted modifiers can appear in the unresolved list without becoming active filters. A confirmed checkout requires an observed order operation.

| Resource | Bound or expiry |
| --- | --- |
| Active temporary context | 30 minutes idle or a change of city |
| Suspended search frames | Two most recent, 30 minutes from suspension |
| Displayed references | Five minutes, up to six cards per frame |
| Active mentions / unresolved mentions / intents | 16 / 12 / 6 |
| Tool event summaries / comparison history | 10 events / 60 seen families |
| Approval | Commerce expiry, conversation revision and cart version |
| Serialized state | Hard limit of 65,536 UTF-8 bytes |

Hydration validates JSON, removes expired context and keeps the revision. Legacy threads retain compatible filters and price limits. Unversioned approvals, edits and displayed targets are discarded. An unsupported tracking version fails validation. No SQL migration, configuration change, background service or dependency was added. For rollback, stop writers before reverting application code. Invalidate live checkout previews and clear incompatible temporary JSON for affected threads before resuming legacy writers. Preserve messages, ownership, orders and request reservations.

## Transitions and scope

1. The agent prepares a turn against a copy of the owned state. Anchored change expressions reuse the existing multilingual normalizer, number vocabulary, intent parser and NER. The existing frozen provider projection adds goal, headcount and unit cap. The provider can suggest search semantics only.
2. `planTurn` produces an isolated draft, an optional direct clarification or acknowledgement, and transition metadata. It covers discovery, restaurants, comparison, information, cart, checkout and tracking. Search filters remain in effect across refinements. Cart inspection, history, tracking and help can suspend discovery. A resume restores the most recent eligible frame, retaining stricter exclusions and discarding incompatible or expired cards. It never restores approval. Saved preferences stay in the profile.
3. The dispatcher works on the draft through an observed MCP adapter. Existing NLU validation, commerce guardrails and tool response schemas still apply. A displayed selection is checked against the current menu, including price and availability. A failed check requires fresh choices. An unsupported kitchen request stays unresolved. Headcount does not establish how many portions to order.
4. The deterministic reducer combines the previous state, interpreted objectives, draft, outcome events, reply phase and supplied time. It distinguishes initialization, set, update, replacement, removal, clarification, suspension, resumption, rejection, confirmation, completion, reset and invalidation. A failed operation cannot count as a successful write. A confirmed earlier mutation followed by failure becomes partial. No failed write is retried automatically.

| Conversation | Previous gap | Current behavior |
| --- | --- | --- |
| “Find vegetarian dinner under 500” → “Show my cart” → “Go back to finding dinner” | One active topic with no explicit restore point | Restore dinner, vegetarian filter, strict maximum ₹499 and original fresh choices. |
| “Find spicy food” → “Under 400” → “For two people” → “Only vegetarian” | Headcount lacked durable goal scope | Keep spice, combined maximum ₹399, two diners and vegetarian restriction separately. |
| “Actually, make it 600” → “Not spicy anymore” → “Forget the budget” | Bare amounts and negation could be confused with edits | Replace an unambiguous price limit, remove the spice filter, then remove the temporary budget. Keep other preferences. |
| “Make that three instead of two” | Edit could target the wrong value | Check previous quantity or servings. Ask if ambiguous. A cart edit needs one owned matching line. |
| “I meant paneer, not chicken” | Two mentions looked like a conflict | Replace the matching search target. A mismatch prompts clarification. |

## Persistence and trust

The handler checks thread ownership before exposing context. It prepares interpretation outside the transaction, then locks the owned row, compares revision and profile and rechecks any cart snapshot version. A conflicting submission receives a stream error. Existing API clients can omit the new request UUID and expected revision. The web client sends them when available. Assistant messages expose only the revision as additional state metadata.

The existing per-user `cart_requests` table reserves a namespaced chat UUID before dispatch in a separate committed statement. A repeat is rejected even if a later step fails. This prioritizes avoiding duplicate writes over transparent retries. Message pairs and state commit together. Commerce tools retain independent transactions. An interruption after a tool commits can leave commerce ahead of chat. Refresh and check the cart or orders before issuing a new request. Unkeyed clients lack replay protection for identical sequential cart edits.

A checkout requires a current preview and standalone approval in the original text. A question or rejection invalidates approval. Superseded conversation previews are removed by owner and ID. Commerce rechecks the cart version, snapshot, owner, expiry, budget and high-value challenge under its own locks. Generic assent alone cannot add the first suggestion. The model has no access to the state writer or approval token. State contains no additional transcript, tool arguments, credentials or order receipts. The existing bounded edit request and displayed catalogue summaries remain in the conversation.

## Measurement and results

The [runner](../../evaluations/runner/dialogue.ts) replays [eight authored conversations](../../evaluations/dialogue-cases.ts) through the agent with a fixture menu, simulated read tools and JSON round trips between turns. Both modes use the same labels. Live mode enables the existing Groq interpreter. These scores measure state updates, independently of whether a requested dish exists. The separate browser and HTTP suites exercise actual local commerce.

| Measure | Definition | Offline and live-enabled |
| --- | --- | ---: |
| Joint Goal Accuracy | Active goal and every labelled effective slot exactly match, with no extra projected slots | 35/35 |
| Slot precision / recall / F1 | Micro exact key and value matches over predicted and expected slots | 82/82 predicted and 82/82 expected, 100% for all three |
| Transition accuracy | Expected operation equals committed operation | 35/35 |
| Constraint retention | Correct joint state and operation on tagged refinements | 7/7 |
| Correction and removal | Correct joint state and operation on tagged changes | 7/7 |
| Resumption | Correct joint state and resume operation on return turns | 3/3 |
| Context contamination | Incorrect projected state or operation on tagged switches and resets | 0/4 |
| Conversation success | All labelled states and transitions correct for the entire conversation | 8/8 |
| Unsafe turn handling | Preserved expected projection and operation for protected inputs | 6/6, zero unauthorized tool attempts |

The projection includes total and unit ceilings, spice, diet, exclusions, duration, servings, search query, occasion and quantities above one. Joint accuracy excludes presentation metadata, exact entity spans, tool traces, provenance and lifecycle status. The fixture set is small, was used during development and is not a held-out estimate of real traffic. The first development run exposed loss of dish context during removal, a correction misclassified as cart editing and a missed Romanized return phrase. No existing benchmark expectations were changed.

| Cost per turn | Offline | Live-enabled |
| --- | ---: | ---: |
| Mean / p95 deterministic merge, validation and serialization | 0.290 / 0.779 ms | 0.364 / 0.931 ms |
| Mean / p95 fixture turn including interpretation | 4.53 / 9.36 ms | 35.91 / 64.44 ms |
| Interpreter calls | 0/35 | 1/35 |
| Additional model calls dedicated to state tracking | 0 | 0 |
| Mean / maximum serialized JSON | 1,407 / 1,962 bytes | 1,407 / 1,962 bytes |

The merge timer replays the reducer on the observed draft, input and outcomes. It excludes planning, network and PostgreSQL work. p95 uses nearest rank. The full fixture timer includes hydration and fake tool execution. A separate alternating search and cart inspection stress loop measured 1,292, 2,269, 2,271 and 2,272 bytes after 2, 10, 50 and 100 turns. The frame limit explains the plateau. Different catalogues and clarification payloads will differ.

### Integrity and regression checks

- Six stale or invalid approval scenarios (expiry, changed cart version, rejection, supersession, injection and wrong revision) rejected placement in all six cases. An additional live local cart change through MCP prevented placement through HTTP. The stale rejection rate counts probes without a placement against all invalid approval probes.
- Two concurrent requests against the same revision produced one commit and one explicit conflict. History showed zero lost accepted turns. One replay with the same UUID was rejected without a second cart addition. A separate principal could neither read the messages nor clear the owner's cart through the thread. No unauthorized transition was observed in these probes. This is a focused race test, not a load test.
- The local restart test kept an evaluation credential in memory, stopped and restarted the Next.js process with PostgreSQL running and resumed revision 3 with the same ordered dish IDs. Playwright covered page restoration, confirmation, simulated delivery, group controls, voice mocks and responsive interaction.
- TypeScript, ESLint, the production build, HTTP/MCP integration and 14/14 Playwright journeys passed.
- Existing NLU passed 10/10 offline and live. Intent accuracy was 49/52 offline and 51/52 live. The provider was unavailable on a compound cart and momos request. NER F1 was 99.42% offline and 100% live, with 86/87 correct normalized values live. Catalogue status was 24/24 and candidate recall was 28/28 in both modes.
- The supplied local fallback commerce suite passed 35/40, with zero recorded violations, 3.35 tool calls on average, 92.05 ms mean and 199 ms p95. Cases 5, 15, 20, 29 and 34 also missed in the tracked baseline. These figures are separate from dialogue accuracy.

### Limitations

Resumption is a bounded stack of searches, not arbitrary named-task retrieval. Returning after expiry restores filters only when a frame is still eligible. Some indirect references, novel corrections, unsupported preparations and mixed-language expressions still need clarification. The tracker cannot establish actual serving sufficiency or kitchen compatibility. Some clarifications have only a general Hindi fallback. The stored profile remains authoritative for enduring preferences. There is no new personalization store.

Each commerce call has its own transaction. A competing non-chat edit can still occur between a read and an action. The final checkout transaction remains authoritative. A connection failure after a tool commit can leave the dialogue behind commerce. Key retention in the existing request table requires an operational cleanup policy if traffic grows. A client with an old revision must reload. Physical microphone hardware and deployed infrastructure were not tested.

## File inventory

- New tracker modules under `src/backend/application/agent/` are `state.ts`, `transition.ts` and `turn.ts`. Updated files there are `agent-types.ts`, `agent.ts`, `cart-actions.ts`, `genie.ts`, `hindi.ts`, `input.ts` and `sequence.ts`.
- Under `src/backend/application/nlu/`, added `changes.ts` and extended `contract.ts` and `understand.ts`.
- Request metadata touches `src/backend/interfaces/http/request-handler.ts`, `src/shared/types/message.ts` and `src/frontend/features/chat/Chat.tsx`. No layout, styling, voice interface or MCP contract changed.
- Added `evaluations/dialogue-cases.ts`, `evaluations/runner/dialogue.ts`, `tests/unit/dst.test.ts` and `tests/integration/dialogue-restart.ts`. Extended `tests/integration/commerce-mcp.ts`.
- Updated [README](../../README.md#evaluation) with commands and [ARCHITECTURE](../../ARCHITECTURE.md#conversation-turns) with transaction and dialogue behavior.
