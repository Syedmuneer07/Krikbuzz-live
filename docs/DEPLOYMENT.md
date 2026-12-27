# Production runbook

Deploy the API and built frontend together on a single always-on Node 24 service. Route HTTPS and WebSocket upgrades through the same public origin. Use one API instance for the per-user chat limit and immediate chat fan-out. The five-attempt, ten-second rolling limit is per authenticated user and spans all matches. A process restart clears its counters. Multiple instances would require shared counters and cross-instance notifications.

## Release checks

Use a clean checkout with the root lockfile and development dependencies available during the build.

```powershell
npm ci
npm run db:generate
npm run db:validate
npm run lint
npm run typecheck
npm run test
npm run build
```

Keep the installed workspaces and all three dist directories. The start command is npm run start. The health check path is /api/health. Use /api/ready to verify database connectivity. Configure the hosting platform to keep the process awake and allow long-lived WebSockets. The API listens on PORT.

## Production environment

Set secrets in the hosting service. Use independent production values. Keep credentials out of source control, build output, logs and Vite variables.

| Variable                       | Production setting                                                            |
| ------------------------------ | ----------------------------------------------------------------------------- |
| NODE_ENV                       | production                                                                    |
| PORT                           | Set by the host                                                               |
| CLIENT_ORIGIN                  | Exact HTTPS public origin without a trailing slash                            |
| DATABASE_ENABLED               | true                                                                          |
| DATABASE_URL                   | Pooled production Neon connection for the runtime role, with TLS verification |
| DATABASE_POOL_MAX              | 3 initially                                                                   |
| AUTH_ENABLED                   | true                                                                          |
| JWT_SECRET                     | Stable, random 32-byte key encoded as 64 hexadecimal characters               |
| JWT_EXPIRES_IN                 | 1d                                                                            |
| BCRYPT_ROUNDS                  | 12                                                                            |
| SIGNUP_LIMIT / LOGIN_LIMIT     | 15 / 10 per 15 minutes                                                        |
| SIMULATOR_ENABLED              | true after verifying the permanent demo and rosters                           |
| SIMULATOR_INTERVAL_MS          | 2000                                                                          |
| DEMO_MATCH_ID                  | demo                                                                          |
| AI_ENABLED                     | true for chat submissions, commentary and summaries                           |
| AI_PROVIDER                    | groq                                                                          |
| AI_API_KEY                     | Private Groq API key                                                          |
| AI_MODEL                       | Available Groq model supporting JSON object responses                         |
| AI_TIMEOUT_MS / AI_CONCURRENCY | 4500 / 1 initially                                                            |
| ASK_LIMIT                      | 15 per minute                                                                 |
| LOG_LEVEL                      | info                                                                          |
| REDIS_ENABLED                  | false                                                                         |

The API uses separate concurrency budgets for chat, questions and background jobs. They share the provider account quota. A rate limit, invalid response or timeout returns 503 for chat. Check quotas and worker backlog before enabling continuous generation. The simulator can enqueue 43,200 commentary jobs daily. See [AI operations](AI.md).

## Production migrations

The project migration wrappers deliberately reject production. Use a separate, approved release job with the direct production endpoint and a restricted migration role. Keep DIRECT_URL out of the runtime service. Never use the development .env for this job.

1. Confirm the production branch, database and direct hostname independently in Neon. Verify recovery coverage and test the reviewed migration files against an isolated branch first. Inspect the migration history and resolve failed or divergent entries before proceeding.
2. In a clean workspace with a private DIRECT_URL supplied by the release environment, check the exact host and database against separately verified values. Use a direct connection with sslmode=verify-full. Keep CLI output private because Prisma can print connection metadata.
3. Run the following in PowerShell from the repository root. The operator must supply PROD_DATABASE_HOST and PROD_DATABASE_NAME from the verified production branch. The hostname check is an additional safeguard. The command applies only checked-in migrations.

```powershell
if (-not $env:DIRECT_URL -or -not $env:PROD_DATABASE_HOST -or -not $env:PROD_DATABASE_NAME) { throw 'Missing production target' }
$target = [uri]$env:DIRECT_URL
if ($target.Host -ne $env:PROD_DATABASE_HOST -or $target.Host -match '-pooler\.' -or $target.AbsolutePath -ne "/$env:PROD_DATABASE_NAME" -or $target.Query -notmatch '(^\?|&)sslmode=verify-full(&|$)') { throw 'Unverified production target' }
Set-Location apps/api
$cli = '..\..\node_modules\.bin\prisma.cmd'
& $cli migrate deploy --config prisma.config.ts
if ($LASTEXITCODE -ne 0) { throw 'Migration failed. Inspect private logs.' }
& $cli migrate status --config prisma.config.ts
if ($LASTEXITCODE -ne 0) { throw 'Check migration history before startup.' }
```

The current migrations cover the foundation, delivery deadline and Google identity. Chat uses the existing table. Never run reset, push, interactive development migrations or test suites against production. For a new branch, explicitly provision the demo using the reviewed insert-only seed in a separate operator job. After the same target check, from apps/api use the following with the production direct URL already verified and the shared workspace built.

```powershell
@'
import {seed} from "./prisma/seed.ts"
import {newClient} from "./src/lib/prisma.ts"
const db=newClient(process.env.DIRECT_URL,1)
try { await seed(db) } catch { process.exitCode=1 } finally { await db.$disconnect() }
'@ | node --import tsx --input-type=module
```

Verify two teams with eleven players each and match demo before enabling the simulator. Preserve existing match sequences and scores. The seed creates missing records without overwriting existing match state.

## Startup and smoke checks

Start one process with npm run start. Confirm that /api/health and /api/ready return 200. Inspect /api/matches/demo twice several seconds apart. Its sequence should increase. Open the public match centre, verify a WebSocket connection, log in as a fan and post a harmless message. Confirm it appears in history and another browser. Test an abusive sample only in an isolated environment. Check worker metrics and confirm commentary appears after delivery. If the provider is unavailable, the feed continues with factual descriptions and moderated sends fail closed.

For a rollback, stop the failed release and restore the last compatible application build. Review database changes separately before any recovery action. Never erase delivery history to restart a simulation.

## Completed demo results and release gates

The Past matches archive uses the existing schema and needs no new migration. Verify that completed scores appear at /api/matches/demo/archive and that the live sequence still advances after enabling the simulator.

For Google sign-in, set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET together and register the exact public callback `CLIENT_ORIGIN/api/auth/google/callback` with Google. Verify with a real account before announcing Google sign-in. Confirm proxy upgrades over WSS on the deployed HTTPS origin.

The Step 11 production dependency audit reported four high findings in Prisma and its transitive dependencies. Review the advisory details and validate an upgrade before release. No dependency upgrade is included in this release candidate.

## Step 11 local verification

The standard suite passed 186 tests and the isolated PostgreSQL suite passed 43 tests on rerun, including the new archive pagination test. The first run failed during the multi-batch replay case. Lint, typecheck and the production build passed. Chrome verified the production entry point on the development database, including readiness, exclusive archive cursors and older/newer navigation at 320 px.

The single bounded Groq probe returned HTTP 429 with a 864-second retry delay. No genuine browser moderation, new commentary or summary generation was verified during Step 11. The existing integration tests exercised persistence, grounding, failure isolation and chat moderation with controlled providers. The development environment lacked Google client credentials, so a real OAuth callback was not exercised.

Verify the proxy topology before release. Auth and Ask use IP-based limits and the app has no explicit Express trust-proxy setting. If Express sees a shared proxy address, users may share a rate-limit bucket. Trust only the verified forwarding path if client IP forwarding is needed. Exercise this in the deployed topology alongside the HTTPS and WSS smoke checks.

The repeat WebSocket regression connected 50 clients, delivered 1,000 of 1,000 live balls and recovered 25 of 25 missed deliveries. Ball delivery p95 was 10.49 ms and the longest measured interval between committed balls was 2.265 seconds. No duplicate, missing, invalid or out-of-order live events were reported. The worker used a mock provider.

The two underlying production dependency advisories were [Effect GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) and [mysql2 GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9). Prisma and its configuration package were reported through the dependency chain.

## Step 12 security and publication gate

| Audit package | Installed | Source and exposure | Patched version |
| --- | --- | --- | --- |
| effect | 3.20.0 | CVE-2026-121707 through @prisma/config. The application uses Zod for public inputs and does not import Effect template decoders. No reachable public decode path was identified. | 3.22.1 |
| mysql2 | 3.24.4 | CVE-2026-139877 through prisma. The runtime and migrations use PostgreSQL. The advisory requires the MySQL text protocol and a specific SQL mode. | 3.25.0 |
| @prisma/config | 7.10.1 | Inherits the Effect finding through the Prisma CLI configuration path. | npm audit proposes Prisma 8.0.1 |
| prisma | 7.10.1 | Inherits both findings through the CLI dependency graph. The server uses generated Prisma Client with the pg adapter. | npm audit proposes Prisma 8.0.1 |

The full installed path is @krikbuzz/api → @prisma/client → prisma → @prisma/config → effect, and prisma → mysql2. The upstream patch versions are advisory fixes, not a validated override for this Prisma release. No public runtime exploit path was identified by code review. The production audit still reports four high findings. [Effect advisory](https://github.com/advisories/GHSA-7589-6fvf-x4pw) and [mysql2 advisory](https://github.com/advisories/GHSA-f763-mv98-7rv9).

The server validates a 32-byte hexadecimal JWT secret, verifies HS256 issuer, audience and expiration, hashes passwords with bcrypt, and rechecks database roles for protected actions. CORS pins CLIENT_ORIGIN, Helmet sets response headers, and JSON requests have a 32 KB limit. Logs redact authorization and cookies, and unhandled API failures return generic responses. Set trusted proxy behavior only after confirming the host's forwarded-IP contract and actual request path.

The release review found 2,064 tracked files under .tmp including browser profiles and an isolated PostgreSQL directory with a password file. Index removals are staged and local files were retained. A later commit removes these paths from the new tree only. The password file was empty in its only recorded revision, and the committed database startup options used a loopback address. The database and browser profiles still exist in the old Git tree. Use a clean release export or separately approve history cleanup before making the repository public.

## Hosting and smoke test

Use a single always-on Node 24 service at the repository root. Build with npm ci --include=dev && npm run build and start with npm run start. Set the environment table above in the service dashboard. Confirm exact HTTPS CLIENT_ORIGIN, platform PORT and the public proxy path used for both REST and WebSocket upgrades. For hosted validation, check /api/health, /api/ready, /login via direct navigation, a Vite asset, GET /api/matches/demo, and an authenticated signup/login on an approved test target. Verify that demo sequences advance, a disconnected fan catches up and a moderated chat message arrives in a second browser. Observe a controlled restart and verify durable sequence continuation.

AI_TIMEOUT_MS and AI_CONCURRENCY tune the shared provider and worker. ASK_LIMIT controls question requests. Commentary and innings summaries share AI_ENABLED, AI_PROVIDER, AI_API_KEY and AI_MODEL. OAuth is optional for email/password auth and uses the two GOOGLE variables and the exact callback above. The production target and hosting platform still need confirmation. [Render Express guide](https://render.com/docs/deploy-node-express-app) and [Railway public networking](https://docs.railway.com/networking/public-networking).

## Approval sequence

1. Approve the release diff and the approach for excluding historical QA artifacts from publication.
2. Approve the commit and push separately. Disable auto-deploy before pushing to a connected branch.
3. Confirm the production Neon branch, database name, direct hostname and recovery plan. Approve migrations before running the guarded migration block above.
4. Approve the single-instance deployment and perform the HTTPS, WSS, auth, simulator and provider smoke checks.

Review locally with git diff --check, git diff --stat and git diff --cached --stat. After approval, stage the reviewed source paths with git add -- README.md render.yaml apps packages docs, review git diff --cached --name-status, and commit with git commit -m "Prepare Krikbuzz Live competition release". Push the reviewed branch only after the history decision and push approval using git push -u origin HEAD.

Render was selected. The root render.yaml is a draft Blueprint for one paid Starter web service using existing Neon, with automatic application deploys disabled. Create the Blueprint only after release approval. Keep Blueprint Auto Sync disabled, supply the private values prompted by Render, and use Render's PORT. Add the optional Google variables in the dashboard. There is no pre-deploy migration hook. Apply approved migrations and verify the demo before starting the Blueprint with its simulator and AI worker enabled. The service binds to 0.0.0.0 and uses /api/ready for Render health checks. Verify the forwarded-client-IP contract on the service before changing Express trust proxy. [Render Blueprint reference](https://render.com/docs/blueprint-spec).

## Step 12 replay and provider check

The multi-batch REST/socket test passed in three completed runs against isolated PostgreSQL instances. An overlapping Prisma generation prevented another run from starting and temporarily affected the parallel standard suite. Run generation-bearing scripts sequentially because they share the generated client directory. The previous multi-batch replay failure did not reproduce in the completed runs, so its original cause remains unknown and replay assertions were kept intact.

The 50-client run delivered 1,000 of 1,000 balls and recovered all 25 missed deliveries. Ball delivery p95 was 9.07 ms, the maximum simulator interval was 2.102 seconds, and there were no duplicates, gaps, out-of-order or invalid events. Commentary in that benchmark used a simulated provider delay.

The bounded Groq request returned HTTP 429 with a Retry-After delay of 864 seconds. This prevented fresh approval, rejection, commentary, commentary WebSocket broadcast, AI Q&A and summary verification. The application continues to serve scoring and deterministic answers when provider calls fail. Moderated chat submission fails closed.

After approval, run the checked-in migration job from apps/api with the independently verified DIRECT_URL. The exact repository commands are:

```powershell
& '..\..\node_modules\.bin\prisma.cmd' migrate deploy --config prisma.config.ts
& '..\..\node_modules\.bin\prisma.cmd' migrate status --config prisma.config.ts
```

Use the target-validation script above before either command. Require a successful deploy result before running status or starting Render.

Final serial checks passed lint, typecheck, the 186-test standard suite and the production build. Each of three completed integration passes ran 43 tests successfully. Count the suites once for 229 distinct tests. The release-build browser also exercised the archive API validation and both page directions at 320 px using the configured development database.

A separate production-mode run on freshly migrated and seeded isolated PostgreSQL passed health, readiness, direct SPA navigation, static assets, guest endpoints, real signup and login, session restoration after refresh, mobile layout, grounded score Q&A and simulator sequence advancement. The browser smoke disabled AI, so its grounded answer used the deterministic fallback. The temporary production process and isolated databases were stopped.
