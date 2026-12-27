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

### Replacement review on 27 December 2026

The project owner chose to show up to three alternatives and wait for an explicit selection. Codex reproduced the one-item comparison failure, implemented the replacement flow and mobile controls, and added unit, HTTP, browser and conversation cases. Codex also updated the README and architecture notes and recorded the [evaluation results](EVALUATION_REPORT.md). The original 40 tasks and their pass criteria were unchanged.

During live checks, Codex found that a favourites request could return a cart reply. Codex reproduced it with a scripted model, routed these explicit history requests locally and added a regression test.

## Runtime AI

With `GROQ_ROUTING=llm_first` the [conversation adapter](../../src/backend/infrastructure/ai/groq-conversation.ts) can send a free-form message and bounded context to Groq. The default model is `openai/gpt-oss-120b`. Most searches, alternatives and comparisons can request a second wording pass with up to three verified candidates. The server supplies all prices, ratings and delivery estimates. The [agent](../../src/backend/application/agent/agent.ts) chooses tools, validates the result and handles approval locally. The server checks diet, budget and the current checkout preview.

The legacy `hybrid` route consults the model selectively. `local` disables chat model calls. Voice transcription is separate. A missing key, invalid answer, timeout or rate limit can leave Genie using local logic or asking for clarification.

## Runtime verification

Codex helped write synthetic journeys, diagnose failures, update the interface and test the built application. On 26 December 2026 the capped smoke test used 12 attempts and 7,824 reported tokens. Five interpretations were accepted. The local policy and fallback contributed to the overall 12 successful outcomes. [Read the breakdown and limitations](EVALUATION_REPORT.md#live-groq-smoke-test). The [40 supplied cases](EVALUATION_REPORT.md) ran with provider calls disabled.
