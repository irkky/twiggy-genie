# Deployment guide

Deploy Twiggy Genie as one Next.js application. The web interface, Commerce API and MCP endpoint share a production origin and PostgreSQL database. See the [architecture](../../ARCHITECTURE.md) for the request flow.

## Prerequisites

- Node.js 22.17 or later in the 22.x series and npm
- A PostgreSQL database accessible from the deployment environment
- A Vercel project connected to the repository
- An optional Groq API key for model-assisted search

Run commands from the repository root. For local development, use the [quick start](../../README.md#quick-start).

## Environment variables

Use [`.env.example`](../../.env.example) as a template. Set production values in **Vercel → Project → Settings → Environment Variables**. Use separate credentials and a separate database for previews. Keep secrets out of Git and client-side variables.

| Variable | Production value |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string with TLS. For Neon, select **Connect** and enable connection pooling. |
| `BETTER_AUTH_SECRET` | A unique, randomly generated secret for this environment. Keep it stable across deployments. |
| `BETTER_AUTH_URL` | The exact public HTTPS origin, without a trailing slash or path. |
| `GROQ_API_KEY` | Optional server-side key. Omit it to use local interpretation. |
| `GROQ_ROUTING` | `llm_first`, `hybrid` or `local`. Defaults to `llm_first` everywhere. Check for explicit overrides in each environment. |
| `GROQ_REPLIES` | Enabled unless set to `false`. Disabling wording keeps interpretation enabled. |
| `GROQ_MODEL` | Defaults to `openai/gpt-oss-120b`. |
| `DB_POOL_SIZE` | Defaults to 6 per application instance. Valid range is 1–50. Allow two more connections per instance for chat. |
| `MODEL_TIMEOUT_MS` | Defaults to 9000 milliseconds. Valid range is 1–30000. |

Generate a new authentication secret in a private terminal and save it in the environment settings.

```sh
node -e "console.log(require('crypto').randomBytes(40).toString('hex'))"
```

## Initialize PostgreSQL

1. Install dependencies with `npm ci`.
2. Set `DATABASE_URL` in the setup shell to the intended database. The setup script also reads `.env.local` if present. An existing shell variable takes precedence.
3. Verify the target host and database before running `npm run db:setup`. This applies the [migration](../../database/migrations/0001.sql) and inserts or updates the supplied catalogue in one transaction.
4. Verify the catalogue in the database console. The supplied dataset contains 120 restaurants and 3,000 dishes.

```sql
SELECT COUNT(*) FROM restaurants;
SELECT COUNT(*) FROM dishes;
```

Close the setup shell or clear its database override before resuming local work. Keep database setup separate from the application build.

## Deploy to Vercel

1. Import the repository using the Next.js preset. Set the root directory to the repository root and select Node.js 22.x.
2. Use `npm ci` for installation and `npm run build` for the build. Keep the default Next.js output settings.
3. Configure the production variables above and deploy.
4. Compare the assigned production domain with `BETTER_AUTH_URL`. If the origin differs, correct it and redeploy. Changes to environment variables take effect on a new deployment.

## Conversation rollout

1. Set `GROQ_ROUTING=llm_first` on Preview and verify the server key, model and timeout there. Start a new preview deployment. Leave the existing production settings in place.
2. Use a test account for a greeting, a mixed-language search, a listing selection and “order two of that”. Check “How Genie helped”, verify the exact dish and amount in the preview, and check that a separate confirmation is still required. Review `npm run eval:metrics` for invalid output, timeouts, rate limits and token use.
3. After checking Preview, set the same route on Production and redeploy. For quota pressure, set `GROQ_REPLIES=false` to keep interpretation and skip the second wording call. Set `GROQ_ROUTING=local` for offline chat. No database migration is required for the routing change.

## Release checks

- Verify the intended database, exact auth origin, server-only key and `GROQ_ROUTING` in each environment. Set `llm_first` explicitly for the tested configuration. The [older router comparison](../reports/EVALUATION_REPORT.md#verification-summary) showed context drift. Use `local` for the offline chat fallback.
- Start with `DB_POOL_SIZE=6` and reserve two more chat connections per instance. Compare total instance demand with the database limit. Compare function and database regions and inspect cold and warm `Server-Timing` values before tuning.
- Check provider quota and `MODEL_TIMEOUT_MS` (default 9000). Verify fallback with a keyless local build. Use `WEATHER_DISABLED=true` to isolate optional weather calls during testing.
- Test the [guest checkout flow](../../README.md#test-access) in Preview before promotion. Check console errors, 429 and 5xx rates, timeouts, order updates, token use and the selected chat route. If checkout duplicates, previews disagree or guest isolation fails, pause the rollout and restore the previous working deployment.

## Verify the deployment

Open the production URL in a private browser window. Check guest access, account registration, saved preferences and sign-in after logout. Place a simulated order and verify that its status updates.

Follow the [MCP connection instructions](../../README.md#connect-an-mcp-client) using the production origin. Generate a fresh token at `/api/eval/token` and connect to `/mcp` over Streamable HTTP.

The following PowerShell example runs the integration suite against a deployed instance. Replace the example origin first. The tests create accounts and simulated orders, so use a dedicated test deployment for routine runs.

```powershell
$env:BASE_URL = "https://your-app.vercel.app"
try {
    npm run test:api
} finally {
    Remove-Item Env:BASE_URL
}
```

For provider verification, check the chat trace for the mode used. Run `npm run eval -- --live` with `BASE_URL` set to the intended deployment and inspect each result for fallback use. See the [evaluation report](../reports/EVALUATION_REPORT.md) for scoring and limitations.

## Monitoring and troubleshooting

| Symptom | Checks |
|---|---|
| Sign-in fails or requests return an origin error | Compare the browser origin with `BETTER_AUTH_URL` and confirm the latest deployment uses the updated value. |
| Menus are empty or the database reports missing tables | Verify the deployment and seed command target the same database. Check the two catalogue counts. |
| Search uses the fallback unexpectedly | Check the Groq key, selected model, provider quota and timeout. |
| Requests time out under load | Review Vercel function logs and Neon connection counts. Check the pool size across active instances. |

Keep a known working deployment available for rollback. Rolling back application code leaves database changes in place.
