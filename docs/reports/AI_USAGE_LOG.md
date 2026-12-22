# AI usage log

Twiggy Genie used OpenAI Codex extensively during development. At runtime, the application can use Groq to interpret food searches. The two roles are independent.

## Development assistance

The project owner supplied the brief, dataset and visual references, selected the stack and approved the implementation plan.

| Area | Codex contribution |
|---|---|
| Planning and data | Analyzed the catalogue, identified missing menu combinations and flagged restaurant descriptions containing embedded instructions. |
| Design | Developed responsive layouts, SVG illustrations and mappings between dishes and Pexels photographs. |
| Implementation | Generated and revised the Next.js interface, PostgreSQL migration, Commerce API, MCP tools, agent workflows and setup scripts. |
| Refactoring | Separated frontend, backend and shared modules, added retry protection for cart edits and reorganized tests and documentation. |
| Verification | Wrote and ran automated checks, reviewed browser captures, investigated database locking and prepared the evaluation report. |
| Documentation | Drafted the setup, architecture, deployment and evaluation guides. |

## Runtime AI

For broad searches that the local parser fully recognizes, the trace shows **Local** even when a Groq key is present. For example, “Order something spicy and vegetarian under ₹300 that arrives within 30 minutes. No peanuts.” uses the local rules for diet, spice, price, delivery time and peanut exclusion.

For other free-form searches, when a Groq key is configured, the [interpreter](../../src/backend/infrastructure/ai/groq-interpreter.ts) extracts search criteria from a message. The default model is `openai/gpt-oss-120b`. The [agent](../../src/backend/application/agent/agent.ts) controls MCP calls and handles approval turns. The commerce service validates the cart, budget and confirmation before placing a simulated order.

Without a key, or when interpretation fails, the agent can use a local parser. This parser recognizes a limited set of phrases and may ask for clarification.

## Verification and limits

The local production build passed TypeScript, ESLint, 13 unit and architecture tests, the REST and MCP integration suite and seven browser workflows. Testing included a simulated provider failure and a regression check for concurrent cart edits.

The [saved evaluation](EVALUATION_REPORT.md) measured the deterministic fallback. It passed 35 of 40 cases with no detected constraint violations. The five misses involved unavailable menu combinations. These results do not establish live model quality or hosted performance.
