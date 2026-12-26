# Local performance measurements · 26 December 2026

Initial JavaScript fell from **358.342 to 297.707 kB** (16.9%). Profile, checkout, order history and success UI now load when opened. CSS handles the small transitions formerly using Motion. Stable loading space reduced movement as results arrived. The largest gains were in transferred script bytes and layout stability. Warm cart requests and largest paint were slightly slower in this sample.

## Reproduce

Use a disposable local PostgreSQL database and a production build as in the [setup guide](../../README.md#quick-start). Start the server with `GROQ_ROUTING=llm_first GROQ_API_KEY='' WEATHER_DISABLED=true npm start`. Run `npm run eval:performance` in a second terminal. The [probe](../../evaluations/runner/performance.ts) allows loopback hosts, creates guest sessions, adds one item and sends a synthetic search. It does not confirm orders.

Each build used five fresh 1440 × 900 Chrome contexts with reduced motion, no artificial slowdown and local PostgreSQL. The first page includes startup effects. Four cart reads per context give 20 samples. Values below show median / nearest-rank p95 in milliseconds unless labelled. With five samples the p95 is the maximum.

| Measure | Before | After |
|---|---:|---:|
| Initial encoded JS, decimal kB | 358.342 / 358.342 | 297.707 / 297.707 |
| Largest contentful paint | 36 / 48 | 40 / 52 |
| Initial layout shift sum, unitless | 0.047 / 0.126 | 0.009 / 0.009 |
| Bootstrap | 4.6 / 170.1 | 4.6 / 108.6 |
| Restaurants | 7.7 / 23.5 | 6.7 / 20.2 |
| Orders | 2.6 / 5.6 | 2.7 / 5.8 |
| Warm cart request | 4.883 / 9.644 | 5.275 / 10.938 |
| Add click to first cart row in DOM | 6.4 / 7.1 | 6.3 / 6.6 |
| Local chat first text | 16.3 / 50.1 | 16.2 / 49.2 |
| Local chat completion | 16.3 / 50.1 | 16.2 / 49.2 |
| Maximum observed interaction duration | 40 / 40 | 40 / 48 |

Cart `Server-Timing` p95 moved from 2.93 to 2.81 ms for the handler, 0.95 to 0.96 for auth, 0.03 to 0.04 for pool acquisition and 1.69 to 1.48 for database work. These intervals overlap. First cart probes took 24.368 and 24.183 ms respectively.

## Interpretation and release checks

- DOM feedback measures the optimistic change. Write acknowledgement and checkout verification happen later. First text and completion coincided for this local search.
- Layout shift sums entries without recent input until initial idle. Event Timing reports the longest captured interaction per run. Neither is a field Core Web Vitals assessment.
- Suggested thresholds for local testing are under 100 ms to visible cart feedback, 500 ms warm API p95 and 1 second to local chat text. Check live first text separately against a 3-second goal. Test mobile field LCP, CLS and INP against 2.5 seconds, 0.1 and 200 ms respectively.
- On the target deployment compare fresh and repeated requests, function and database regions, pool waits, provider time and download size. These localhost samples cannot establish Vercel latency or live chat throughput.
