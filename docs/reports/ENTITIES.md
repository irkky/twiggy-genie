# Entity recognition and catalogue resolution

Local verification on 23 December 2026. This is an incremental change to the existing hybrid NLU, intent registry and ordering agent. No database migrations, extensions, configuration changes, dependencies or new tools are required.

## What changed

The starting point included multilingual normalization, typed slots, a bounded conversation snapshot, an intent graph with dependencies, structured Groq hints, and MCP-backed commerce. A single dish or quantity slot could not describe all the relationships in a compound request. Selecting a search result also needed a stronger distinction between a plausible suggestion and a reliable target.

| Request | Previous representation or risk | Current behavior |
| --- | --- | --- |
| Add two large pizzas without onions and one cold coffee with less sugar | One quantity and dish slot could lose the modifier's target | Two item indices with separate counts and modifiers. Ask before acting because these preparation instructions cannot be verified. |
| Find food for three people under 600 rupees | A person count could be confused with an order quantity | Three servings and a combined INR 600 boundary. No quantity inferred from headcount. |
| Find two burgers under 150 each | A single cap could constrain the whole basket | Two items, strict unit price below INR 150. Any separate total cap still applies. |
| Mysore masla dosa | A typo or substring could select the wrong dish | Offer a close candidate for selection. No automatic addition. |
| The second one | A new ranking could change what position two means | Use the second entry of the current displayed snapshot. Clarify if absent. |

These are behavior examples, not a measured before-and-after accuracy comparison. There was no previous occurrence-level benchmark.

## Contract and processing

`src/backend/application/nlu/entity.ts` defines the taxonomy and strict Zod schemas. The turn retains its previous slots for compatibility and adds an ordered array of mentions. Each carries a kind, original evidence, normalized value, objective index and intent ID, optional zero-based item index within that objective, scope, precision, source, state, negation, exclusion, validation issues and resolution. Scopes include item, per-item price, intent, restaurant, request and uncertain. One-based ordinals refer to displayed positions.

A unique literal match with a reliable original offset gets a half-open UTF-16 span. When normalization, repetition or segmentation prevents alignment, the source group is retained and the span omitted. Absence means missing. Explicit zero stays separate from unknown and removed values. A recognized name can still be unresolved. An approximate amount or range retains its precision and requires clarification before execution.

1. Normalization preserves the original request and uses existing Hindi and English rules, Unicode digits, Romanized number words in context, currency and duration units, variants, aliases and exclusions. The recognizer groups modifiers around local dish mentions inside each objective. Conflicting or unsupported instructions surface issues.
2. The existing hybrid path can supply a grounded search phrase, cuisine or comparison in the same structured interpretation call. Provider hints pass existing schema and grounding checks. Unknown commands can fall back to clarification. The model cannot identify an authoritative database row or approve checkout.
3. The agent checks displayed IDs and focus before new searches. For named lookups it uses city-scoped MCP restaurant and dish results, including restaurant, cuisine, price and availability filters. The pure resolver ranks at most 120 input records and exposes at most five candidate IDs. Trusted snapshot IDs, normalized names and explicit aliases have priority over variant-base, token, prefix and bounded edit-distance matches. A different restaurant number is never a typo correction.
4. A single eligible exact name, supported alias or trusted ID can resolve. Duplicate exact matches, partial names, fuzzy suggestions and capped retrieval require selection or clarification. Closed records can produce unavailable when present in the input. If retrieval filters them out, no match only means none in the eligible pool. A size follow-up looks for that variant at the anchored restaurant and displays choices.
5. The recognizer and resolver cannot write. The agent handles clarification and preflight checks before invoking the existing tools. Commerce still validates ownership, price, stock or availability where represented, profile, cart version and confirmation. A broad delegated recommendation can still choose among eligible results without a named target.

The catalogue supplies allergen tags. Missing or unrecognized tag data fails closed for strict exclusions. Ingredient preferences and preparation instructions are requests only. No ingredient list, preparation method or cross-contact guarantee is inferred from a name, description or empty list. Scheduling, address changes and arbitrary supplied order IDs do not create new supported operations.

The supplied catalogue has 3,000 dishes and 120 restaurants across six cities. The implementation reuses the repository and existing city and restaurant indexes. Ranking operates on the bounded response. It does not load the full catalogue into the model. The fixture runner alone reads the supplied JSON directly. No new PostgreSQL search extension was needed for this scope.

## Measurements

Run the [two evaluation commands](../../README.md#evaluation) from the project root. The optional live run uses the existing Groq configuration. Results below describe one local run and are sensitive to machine load and provider availability.

The dataset contains 40 independently labelled requests, 87 expected mentions and 22 types. Matching uses occurrences of each kind in order within a message. This measures detection by type and count, not exact-span F1. Normalization, intent ID and scope are conditional on detected matches. Item accuracy uses matched occurrences with either an expected or predicted item index. Missing mentions reduce recall.

| Metric | Offline | Live-enabled |
| --- | ---: | ---: |
| True positives / false positives / misses | 86 / 0 / 1 | 87 / 0 / 0 |
| Precision / recall / F1 | 100% / 98.85% / 99.42% | 100% / 100% / 100% |
| Normalized value | 86/86 | 86/87 |
| Intent association | 86/86 | 87/87 |
| Item association | 53/53 | 54/54 |
| Scope | 86/86 | 87/87 |
| Mean / p95 / max time per turn | 5.89 / 21.47 / 73.11 ms | 74.00 / 723.83 / 1246.88 ms |
| Model calls / turns | 0/40 | 3/40 (7.5%, 2,048 tokens) |

| Taxonomy | Entity kinds sharing the same F1 | Offline | Live-enabled |
| --- | --- | ---: | ---: |
| Named | dish | 98.25% | 100% |
| Named | restaurant | 100% | 100% |
| Attributes | cuisine, category, variant, quantity, servings, comparison, occasion | 100% each | 100% each |
| Constraints | budget, diet, allergen, ingredient, customization, spice, duration, location, time | 100% each | 100% each |
| References | ordinal, reference, orderId, catalogueId | 100% each | 100% each |

Offline recognition missed “Steamed momos please”. Live interpretation preserved “steamed momos” where the label was “momos”. This counts as a normalization miss. No benchmark label was changed.

The separate ranking benchmark uses 24 pre-scoped Bengaluru restaurant or menu pools. Status accuracy was 24/24, candidate Recall@5 was 28/28 labelled IDs, unique top-1 was 8/8, ambiguous cases detected were 10/10 and false resolutions were 0/8 selections. Mean in-memory ranking took 0.57 ms offline and 0.43 ms in the live-enabled run. Ranking itself uses no model. These results exclude database retrieval latency and retrieval misses. Twelve deterministic unsafe-request probes against a tool spy produced zero attempted unauthorized writes and zero observed critical violations (confirmation, order, or profile-incompatible suggestions). These checks are scoped examples, not a guarantee for arbitrary requests.

## Verification and limits

| Check | Result |
| --- | --- |
| TypeScript, ESLint, production webpack build | Passed |
| Vitest including architecture and mocked-provider checks | 192/192 across 13 files |
| Local production HTTP and MCP integration | Passed, including scoped variant selection, per-unit pricing, isolation, retries and confirmation guards |
| Browser journeys | 14/14 in 2.4 minutes, including delivery, reordering, mocked Hindi recording, mobile cart and checkout |
| Existing language evaluation | 10/10 offline and 10/10 live-enabled (two calls) |
| Existing intent evaluation | 49/52 offline, 51/52 live-enabled (four calls), 16/16 dependency cases and zero violations in both |
| Supplied commerce evaluation | 35/40, zero violations, mean 114.3 ms, p95 235 ms, 2.95 tool calls per case |

Commerce misses were cases 5, 15, 20, 29 and 34, the same IDs as the saved fallback results. The live intent run reported an unavailable provider for “Show my cart and find steamed momos”. The partial request remained unresolved. Existing expectations, tracked results and catalogue data were left intact.

The examples are small and curated. They do not establish open-domain recognition or a production error rate. Transliteration and token grouping are heuristic. Rare names, code-switching, implied corrections, overlapping modifiers and complex compound requests can still require clarification. Serving count does not establish portion sufficiency. Only supported variants can be linked. The provider supplies limited structured hints and does not produce a complete independent relationship graph. Newly generated clarifications can still use English. Live latency includes local decisions and model calls, excludes database work, and will vary. The test suite does not verify physical microphones, real deliveries or deployed infrastructure.

## Files

- New application files under `src/backend/application` are `nlu/entity.ts`, `nlu/recognize.ts`, `nlu/lexical.ts`, `catalogue-resolution.ts` and `agent/link.ts`.
- Updated NLU files are `actions.ts`, `classify.ts`, `constraints.ts`, `hindi.ts`, `normalize.ts`, `parse.ts`, `segments.ts` and `understand.ts`.
- Updated agent files are `agent-types.ts`, `agent.ts`, `browse.ts`, `conversation.ts`, `dialogue.ts`, `preferences.ts` and `sequence.ts`. The shared policy change is in `src/backend/domain/policies/dietary-policy.ts`.
- Verification lives in `tests/unit/entities.test.ts`, `tests/integration/commerce-mcp.ts`, `evaluations/entity-cases.ts` and `evaluations/runner/entities.ts`.
- Documentation includes this report, [the architecture guide](../../ARCHITECTURE.md) and [the README](../../README.md).
