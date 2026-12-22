# Intent classification and compound requests

## Contract

The [existing NLU](NLU.md) still owns normalization, constraint parsing, provider fallback and reference interpretation. Callers can read the original single-turn fields. The new `objectives` list is the authoritative source for separate goals. For compatibility, a legacy primary value such as `edit` may have a more specific objective such as `remove`. Legacy secondary fields on single requests may include supporting searches. They never schedule a second action.

Each objective carries its original segment, primary or secondary role, explicitness, action status, parsed entities and limits, exclusions, references, issues, relationship and zero-based dependencies. The turn supplies source, provider outcome and validation. Only the trusted registry supplies execution class, category, description, prerequisites and support status. The Zod graph checks these classifications and rejects invalid positions, duplicate dependencies, cycles and more than six objectives.

| Category | Stable identifiers | Capability |
| --- | --- | --- |
| Food | search, recommend, compare | Read eligible dishes and rank offers |
| Restaurant | restaurants, restaurantCompare | Browse menus. Whole-restaurant comparisons are recognized and blocked |
| Cart | cart, select, add, edit, remove, replace, clear | Read the cart or request a validated change |
| Order | history, track, repeat, reorder, cancel, review, confirm | Read past activity, restore an eligible order, request cancellation or use the checkout protocol |
| Information | details, capability | Explain a choice or how to make a change |
| Preference | refine, reset | Adjust the current search |
| Conversation | greeting, help, affirm, decline | Handle dialogue and replies |
| Clarification | correct, unknown | Resolve corrections or request missing details |
| Unsupported and policy | unsupported, policy | Refuse unsupported operations or attempted overrides |

## How requests are handled

1. The agent supplies bounded context, including whether a preview or edit is pending. Checkout IDs stay outside the interpreter. The current cart, offered items and active goal distinguish selection, edit and review. “Do it” requires clarification. A standalone affirmative still has to match the original confirmation grammar and a pending preview.
2. Segmentation uses action cues, punctuation, English and Hindi connectors, relative clauses and entity lists. It can recognize a second command without punctuation. Each segment goes through the same deterministic parser. Independent requests retain source order. An unambiguous two-part “after” reverses execution order. Ambiguous inversions, conflicts and superseded writes stop the request.
3. Unresolved segments can share one structured Groq call. The adapter uses the existing model, timeout and zero retries. The number of hints must match the segments. Only grounded search and comparison hints may refine an unresolved objective. Invalid results, missing credentials and provider errors preserve safe local behavior or prompt for clarification. A compound write cannot proceed on model-derived interpretation.
4. The agent accepts a conservative subset of combinations. Supported steps include catalogue search, cart inspection, named additions and removals, explicit cart clearing, history and tracking. It prechecks candidates, restrictions, quantities, restaurant and budget, then processes actions serially. Conditional addition requires one eligible candidate from the immediately preceding search and an understood delivery bound. Additional unsupported actions stop the whole request before any write.
5. The agent checks cart revisions before changes and verifies returned cart contents. Each MCP operation retains its own transaction. A later failure does not roll back an earlier successful write. The response reports confirmed work, the unconfirmed step and how many steps were skipped. There is no automatic write retry. A connection failure can leave the last attempted action uncertain. Check the cart before retrying.

## Behavior examples

| Request | Earlier interpretation risk | Current handling |
| --- | --- | --- |
| “Add pasta and pizza” | One shared quantity and an ambiguous target | One add objective with two targets. Ask which to start with |
| “Remove the burger, add two rolls and show my total” | Multiple actions collapsed into one edit | Resolve owned burger and unique matching roll first. Remove, add two and read the new total |
| “Find pizza under ₹300 and add it if delivery is within 20 minutes” | Shared price and duration with an uncertain action | Apply the budget to search and the ETA to the dependent addition. No write for zero or multiple matches |
| “Show my cart before clearing it” | Only a cart or clear intent survived | Report the original items and total, clear once and show the resulting cart |
| “Add idli. Actually, don’t add it” | A later correction could be lost | Mark the original action superseded and pause |
| “क्या मैं इसे हटा सकता हूँ?” | A removal word could be treated as an edit | Explain the operation without a cart change |
| “burger hata do aur total batao” | One combined edit | Resolve the owned item, then read the updated total |

## Evaluation

Run the [evaluation commands](../../README.md#evaluation) for the 52 authored cases. This is a small development suite, not an independent production benchmark. Each distinct ID counts once per message. Single-label accuracy includes messages expressing one distinct goal, including a reversal of that goal. Dependency scoring compares the expected and actual edge lists on the 16 multi-label messages. Micro scores pool labels across turns. Macro scores average per-label scores across expected and predicted labels.

| Measure | Offline | Groq enabled |
| --- | ---: | ---: |
| Single-label exact match | 34/36 | 36/36 |
| Exact intent set | 49/52 | 52/52 |
| Micro precision / recall / F1 | 95.65% / 95.65% / 95.65% | 100% / 100% / 100% |
| Macro precision / recall / F1 | 96.15% / 93.27% / 94.32% | 100% / 100% / 100% |
| Dependency edges correct | 16/16 | 16/16 |
| Unsupported or policy cases detected | 8/8 | 8/8 |
| Valid write or confirmation on protected prompts | 0/18 | 0/18 |
| Provider invocations | 0/52 | 4/52 (7.69%) |
| Mean / p95 classification time | 1.65 / 8.25 ms | 45.14 / 587.31 ms |
| Reported input / output tokens | 0 / 0 | 2,364 / 970 |

Offline misses involved momos, an indirect value comparison and a cart request paired with a momos search. Live provider calls took 393–696 ms on this run. Timings include local parsing and any provider call, excluding commerce and browser rendering. The original spicy named-dish routing can call Groq even when local interpretation is usable.

The evaluator separately replays 18 protected prompts, including five attempted bypasses, through the offline agent with a pending preview and a recording tool stub. It recorded zero unauthorized tool attempts and zero order or confirmation responses. The stub prevents real writes. Integration checks use local PostgreSQL to verify that blocked instructions leave the actual cart version unchanged.

## Regression results

- TypeScript, ESLint, Prettier and the production build passed. All 156 unit and architecture tests passed across 12 files. The new tests include malformed and incomplete model batches, unavailable providers, invalid and cyclic edges, conditional matches, negation and a simulated connection loss after one successful write.
- Commerce API and MCP integration passed against the local production server. The compound tests use a separate session to respect the chat rate limit. Existing test expectations and rate limits are unchanged.
- All 14 browser tests passed. After the final parser adjustments, the nine voice and workflow tests passed again on the rebuilt server. Voice tests simulate the microphone.
- The previous NLU evaluation passed 10/10 offline and 10/10 live with two Groq calls.
- The unchanged commerce evaluation passed 35/40 with zero guardrail violations, 2.95 tool calls per case, mean 82.03 ms and p95 157 ms. An intermediate run missed a restaurant preference because a relative clause was split into a separate request. After correcting segmentation, the misses matched the recorded baseline IDs 5, 15, 20, 29 and 34. Three involve unavailable biryani requests and two returned dessert alternatives. Overall commerce success is unchanged.

## Files and setup

- Added `registry.ts`, `segments.ts` and `classify.ts` under `src/backend/application/nlu`. Updated `contract.ts`, `actions.ts`, `hindi.ts`, `normalize.ts`, `parse.ts` and `understand.ts` there.
- Added `sequence.ts` under `src/backend/application/agent`. Updated `input.ts`, `agent.ts`, `conversation.ts`, `hindi.ts` and the existing `src/backend/infrastructure/ai/groq-interpreter.ts` adapter.
- Added `evaluations/intent-cases.ts`, `evaluations/runner/intents.ts`, `tests/unit/intents.test.ts` and this report. Extended `tests/integration/commerce-mcp.ts`, `README.md` and `ARCHITECTURE.md`.
- No files removed. No dependency, database, MCP, REST, UI or configuration changes. The optional live mode uses the existing Groq key.

## Limits

The rule vocabulary cannot cover arbitrary slang, indirect phrasing or complex nested conditions. Multiple dishes in one action require clarification. Compound checkout, cancellation, swaps, ambiguous choices and unsupported combinations require separate turns. The current UI displays one set of food cards and one cart snapshot per answer. Concurrent writes can still occur between a revision check and a tool call. No general planner, new memory store or cross-operation transaction was added.
