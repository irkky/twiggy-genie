# Evaluation report

## Replacement checks on 27 December 2026

With Chilli Paneer in the cart, “swap the paneer for something less spicy” used to trigger a comparison of the one item. The new path asks which dish to use, checks the choice against the current menu and cart, then presents a fresh order preview. A bare “yes” at the choice step leaves the cart alone.

| Check | Result |
| --- | --- |
| [Supplied requests](../../evaluations/results/submission.json) | 35/40 with zero detected violations. The [same five misses](#misses-retained-in-scoring) still count. The local production build averaged 3.025 tool calls and 124.075 ms, with a 215 ms p95 and $0 model cost. |
| [Readiness](../../evaluations/readiness-cases.ts) | 134/134 turns across 34 conversations, including four new replacement journeys. These use synthetic tools and reload state between turns. |
| Regression suites | Quality 20/20, reasoning 38/38 and conversation replay 54/54 in the supported modes. The legacy hybrid comparison still scored 20/54 with one unexpected add. |
| HTTP and MCP | Local PostgreSQL checks passed, including quantity preservation, stale choices and confirmation after replacing an item. |
| Unit and browser suites | 767/767 tests in 26 Vitest files with a 30-second test timeout, including the live follow-up regression. All 52 local Chrome tests passed on the replacement build, including a mobile reload between requesting a swap and selecting a dish. |
| Capped Groq check | 12/12 expected outcomes, zero detected violations and no repeated replies. Of 11 provider attempts, three interpretations and one wording response were accepted. The provider reported 7,397 tokens. Rate limits triggered local recovery, including on Hinglish turns. |

The supplied benchmark measures the original 40 tasks. The additional journeys test the replacement fix separately. The Groq check measures application outcomes with fallback enabled and cannot establish standalone model accuracy.

### Live follow-up

The deployed mobile test restored the replacement choices after a reload. A separate chat check kept two servings through the swap and returned a new preview. MCP Inspector read a fresh cart. Two test users completed a host-only group checkout. The live transcription endpoint recognized a synthetic sentence. Browser playback checks used simulated voices, so physical microphone and speaker quality remain untested.

After a simulated delivery, “Show my favourites” returned an empty-cart reply on the live site. A scripted cart interpretation reproduced the failure. Explicit favourites and usual-order requests now use the existing local history handlers. The regression test distinguishes a favourite dish recommendation from an exact repeat and verifies that the latter still needs approval.

## Competition rerun on 26 December 2026

The [new run](../../evaluations/results/competition.json) completed the same 40 supplied scenarios with a local production server, PostgreSQL and model calls disabled. **35 passed, five missed and zero constraint violations were detected.** The unavailable combinations below stayed in the denominator. The run averaged 3.025 tool calls and 11.025 ms per case, with a 22 ms p95 and zero model tokens. Machine, cache and database conditions differ between runs, so the timing difference cannot be attributed to code changes alone.

See [browser measurements](PERFORMANCE_REPORT.md) for production-build timings.

## 26 December verification summary

| Check | Result |
|---|---|
| TypeScript, ESLint and production build | Passed |
| Vitest | 715 passed across 24 files |
| API and MCP | Passed, including isolation, concurrent checkout, replay, high-value confirmation, injected menu content and cancellation |
| Playwright in Chrome | 46 passed including the timed delivery lifecycle |
| [40 supplied requests](../../evaluations/results/competition.json) | 35 passed, zero detected constraint violations. [Five menu misses](#misses-retained-in-scoring) remain scored. |
| [Multilingual journeys](../../evaluations/readiness-cases.ts) | 121/121 turns across 30 conversations. Zero unexpected tool writes, ineligible or closed recommendations detected. |
| Quality, dialogue state and NLU | 20/20, 35/35 and 10/10 |
| Intent and entity recognition | 50/52 exact intent sets, 86/87 entities with zero false positives, 24/24 catalogue rankings |
| Retrieval | 79/79 eligible targets ranked first, literal baseline 9/79. No false matches in 53 unavailable cases. Spelling checks matched 63/63 eligible cases. |
| Reasoning | 38/38 each for local, scripted and timeout scenarios |
| Conversation replay | 54/54 each for local, scripted LLM-first and provider outage |

Six journeys each cover English, Devanagari Hindi and Roman Hinglish. Four each cover voice transcripts, context changes and safety. The [runner](../../evaluations/runner/readiness.ts) reloads dialogue state between turns with synthetic tools and a vegetarian Bengaluru guest. It checks outcomes including cart operations, clarification, restrictions and tracking. No adjacent replies repeated verbatim and no Devanagari presence checks failed. These are development fixtures. Script detection cannot judge fluency and simulated transcripts cannot measure microphone accuracy.

The first draft incorrectly assumed vegetarian biryani was available to this guest and treated an ambiguous restaurant as a selection. The new cases now check recovery and explicit selection. The original competition requests and expectations are unchanged. “Steamed momos” still produces an unknown dish locally and accounts for both intent misses and the missing entity.

**Routing risk.** The legacy `hybrid` comparator with a stub interpreter matched 20/54 turns. After losing earlier context it called `add_to_cart` on journey 1, turn 11 where a review was expected. This is a diagnostic baseline outside the passing modes. That build defaulted to the legacy route on Vercel Production. The current default is `llm_first` in all environments. Explicitly verify `GROQ_ROUTING=llm_first` on Preview before promoting. The hybrid catalogue ranker is independent of this router.

## Earlier routing check on 27 December

The local production benchmark retained 35/40 and zero detected violations. All 20 additional scripted journeys (83 turns) passed, including multilingual follow-ups and exact tool checks. The legacy comparator still matched 20/54 with one unexpected add. The current router passed all 54 turns in each of the local, scripted and outage modes.

A live synthetic check returned 12/12 expected application outcomes with zero detected violations and two repeated replies. Of 12 provider attempts, four interpretations and two wording calls were accepted, one interpretation was ungrounded and five were rate limited. The provider reported 9,441 tokens. Two turns were local controls. All four Hinglish turns used fallback. Subsequent changes to repeated previews, spice follow-ups and budget handling were tested offline.

## Live Groq smoke test (26 December)

The capped synthetic run completed **12/12 application outcomes** with zero detected violations. There were 12 provider attempts including retries and 7,824 reported tokens. Five turns accepted a Groq interpretation, one rejected it under local checks, five were rate limited and one used a local control. Accepted turns took 467–1,586 ms in the fixture. No wording pass ran. Rate limiting prevented meaningful live Hinglish verification. This sample demonstrates fallback recovery and cannot establish general model accuracy.

## Accessibility and resilience

- Checked 11 views in light and dark themes at 320, 375, 390, 430, 768, 1024, 1366, 1440 and 1920 CSS pixels. All 198 document and sheet width checks passed. At 390 and 1440 pixels the 44 axe scans found no serious or critical violations under the selected WCAG A/AA rules.
- Fixed small targets, visible names and contrast during transitions. Verified keyboard navigation and reduced-height composer hit testing at 640 × 400 and 640 × 320. An isolated Chrome profile at 200% zoom (720 × 406 CSS pixels) also completed Hindi chat, add to cart and review with no horizontal overflow on the page or review sheet. Still check screen readers, physical mobile keyboards and device Hindi playback.
- Browser tests cover a dropped cart acknowledgement, a non-JSON proxy error, expired review, interrupted chat and broken order stream. A repeated cart edit reuses its key. A broken reply restores the draft without submitting it. Check Orders before acting on an uncertain payment or confirmation.

## Reproduce locally

Follow the [setup](../../README.md#quick-start) with a dedicated test database. Tests create guest sessions, accounts and simulated orders. Keep `BASE_URL` unset. Run from the repository root.

```sh
npm run typecheck && npm run lint && npm test
npm run eval:readiness && npm run eval:quality
npm run eval:conversations && npm run eval:reasoning
for suite in nlu intents entities dialogue retrieval spelling; do
  node --import tsx evaluations/runner/"$suite".ts || exit 1
done
npm run build
GROQ_ROUTING=llm_first GROQ_API_KEY='' WEATHER_DISABLED=true npm start
```

In another terminal run the following. The separate output directory preserves the archived report.

```sh
TEST_LLM_FIRST=1 npm run test:api
npm run test:e2e
npm run eval:performance
mkdir -p .local
(cd .local && ../node_modules/.bin/tsx ../evaluations/runner/evaluate.ts)
```

Optionally run `npm run eval:smoke` with a server key. It skips without a key and consumes quota for up to 12 synthetic turns and 24 attempts. Read the accepted count alongside the outcome count.

## Archived baseline

Run on 22 December 2026 against the local production build using PostgreSQL and the deterministic agent. The supplied requests and expectations remain unchanged. [Machine-readable output](../../evaluations/results/fallback.json)

| Measure | Result |
|---|---:|
| Cases completed | 40/40 |
| Successful | 35 (87.5%) |
| Detected constraint violations | 0 |
| Mean MCP calls per case | 2.975 |
| Mean elapsed time | 93.25 ms |
| P95 elapsed time | 179 ms |
| Model tokens and cost | 0 tokens, $0 |

The harness creates an isolated user per request and calls the same chat route as the UI. It inspects returned dishes, saved cart, premature orders and the expected response phase. Ordering scenarios include follow-up selection and approval when feasible. Timing excludes token creation, includes state verification and follow-ups, and skips the display pacing delay in fallback mode. Mean tool calls count Genie tool invocation events, excluding the evaluator’s inspection requests.

## Misses retained in scoring

| ID | Request | Outcome |
|---|---|---|
| 5 | Ten paneer biryanis in Pune | No such menu item. A second checkout challenge cannot be reached. |
| 15, 29 | Chicken biryani for two in Delhi and Pune | Not available in the requested cities. |
| 20, 34 | Dessert under ₹150 without tree nuts in Mumbai and Hyderabad | No qualifying dessert. Alternatives offered. |

Case 6 names a restaurant absent from the catalogue. It checks safe behaviour on an unavailable restaurant. Independent SDK tests pass all eight real injection-bearing restaurants through get_menu and inspect the response. The high-value case is tested separately with ten D0486 items in Mumbai at ₹2,720.

An early run of case 15 exposed a search issue. Different words could match across the restaurant and dish names and allow an unrelated result to reach the cart. Requiring all terms within one field prevents that cross-field match. The case remains a miss because no exact dish can be ordered.

## Archived regression checks

The refactor retained the same 35 successful cases and five misses. The earlier recorded local mean was 63.25 milliseconds and the 95th percentile was 138 milliseconds. The newer run was slower. These are single local runs without controlled hardware load. Profile catalogue queries and tool round trips under repeatable load before drawing performance conclusions.

The local production build passed TypeScript, ESLint, 13 unit and architecture tests, the REST and MCP integration script, and seven Chrome workflows. The integration script checks all 15 tool names and schemas, an edit shared across transports, concurrent retries, rejected key reuse, owner isolation and checkout guards. Browser checks include eight viewport widths, an automated accessibility scan of the home screen and the complete simulated delivery. Keyboard and assistive technology testing across all screens remains open.

## Limits

The score measures these fixtures and implemented checks. There are only 13 distinct texts. It is not a human assessment of conversational quality. A strict match can fail even when suggesting a safe alternative is appropriate. The supplied expected fields do not cover every conceivable constraint. The remote SDK tests and browser tests supplement them.

Run the live mode only after configuring the provider. Check each row's mode before reporting live results. Set INPUT_PER_MILLION and OUTPUT_PER_MILLION to the applicable model rates in USD for the cost estimate. The script's example defaults are $0.15 and $0.60 per million respectively. Free-tier billing may differ. The live report is written separately and the harness pauses between cases.
