# Evaluation report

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

## Regression checks

The refactor retained the same 35 successful cases and five misses. The earlier recorded local mean was 63.25 milliseconds and the 95th percentile was 138 milliseconds. The newer run was slower. These are single local runs without controlled hardware load. Profile catalogue queries and tool round trips under repeatable load before drawing performance conclusions.

The local production build passed TypeScript, ESLint, 13 unit and architecture tests, the REST and MCP integration script, and seven Chrome workflows. The integration script checks all 15 tool names and schemas, an edit shared across transports, concurrent retries, rejected key reuse, owner isolation and checkout guards. Browser checks include eight viewport widths, an automated accessibility scan of the home screen and the complete simulated delivery. Keyboard and assistive technology testing across all screens remains open.

## Limits

The score measures these fixtures and implemented checks. There are only 13 distinct texts. It is not a human assessment of conversational quality. A strict match can fail even when suggesting a safe alternative is appropriate. The supplied expected fields do not cover every conceivable constraint. The remote SDK tests and browser tests supplement them.

Run the live mode only after configuring the provider. Check each row's mode before reporting live results. Set INPUT_PER_MILLION and OUTPUT_PER_MILLION to the applicable model rates in USD for the cost estimate. The script's example defaults are $0.15 and $0.60 per million respectively. Free-tier billing may differ. The live report is written separately and the harness pauses between cases.
