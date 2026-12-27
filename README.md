# Krikbuzz Live

India AI Open, Round 2 · Full Stack Developer · Build. Deadline 27 December 2026 at 11:59 PM IST. The working app and technical walkthrough each carry 50%.

The competition calls for an always-running cricket demo, real-time scores and commentary, reliable replay, predictions, rankings, moderated chat and grounded AI answers. [Competition contract](docs/API_CONTRACT.md) · [Roadmap](docs/IMPLEMENTATION_PLAN.md)

## Implemented features

The public match centre renders the demo scoreboard, scorecard and delivery feed from a PostgreSQL snapshot and native WebSocket replay. GET /api/ready separately probes PostgreSQL. The database schema, reviewed initial migration, development seed and isolated tests are in place. Signup, login, current profile and database-backed authorization are implemented. Server-authoritative scoring, looping simulation and public replay are implemented. Fans can predict the next open over and review private history. The public leaderboard updates after settlement. Ask the match answers from stored facts. Enable Groq for commentary and innings summaries. Fan Chat supports public history and authenticated submissions with Groq moderation. See the [production runbook](docs/DEPLOYMENT.md).

The npm workspaces form a modular monolith. React, Vite, Tailwind v4, React Router, TanStack Query, Zustand and Lucide power the browser. Express 5 uses Helmet, CORS and Pino. Both consume strict TypeScript and Zod contracts. The ws library is installed for later. Prisma 7 connects to Neon PostgreSQL through the pg adapter.

## Windows quick start

Use Node 24 LTS with bundled npm 11 and PowerShell in the repository root. Docker Desktop with Compose is optional. Use npm.cmd if PowerShell blocks npm.ps1.

```powershell
npm ci
Copy-Item apps/api/.env.example apps/api/.env -NoClobber
npm run dev
```

Open http://localhost:5173 and inspect http://localhost:5000/api/health. Stop with Ctrl+C. The copy is optional. Skip it if the file exists. The API loads apps/api/.env relative to its module from source or dist. Process variables win. Startup rejects invalid ports, non-origin URLs, invalid log levels and flags other than true or false.

Defaults are development, port 5000, origin http://localhost:5173 and info logging. Keep the default ports for Vite's /api and /ws proxies. Update vite.config.ts if changing the API port. Demo ID is fixed to demo. Simulator interval accepts 1–3000 ms and defaults to 2000. Simulator, Redis and AI default off. Redis remains optional. For AI setup and quota guidance see [AI configuration](docs/AI.md). Never publish .env or use the Compose password outside local development.

## Run the live demo

Follow [database setup](docs/DATABASE.md) on a verified development branch. Run npm run db:migrate and npm run db:seed if needed. Set DATABASE_ENABLED=true, SIMULATOR_ENABLED=true, DEMO_MATCH_ID=demo and SIMULATOR_INTERVAL_MS=2000 in apps/api/.env. Restart npm run dev. The simulator appends persistent balls and jobs even with no fans connected. Set the simulator flag false and restart to pause scheduled writes.

Use the default Vite port 5173 and API port 5000. To isolate another local instance, set WEB_PORT and PORT in the shell and set CLIENT_ORIGIN to the corresponding browser origin. Production should set CLIENT_ORIGIN to its public HTTPS origin. The public dashboard does not require login.

See [scoring](docs/CRICKET_ENGINE.md), [scheduler](docs/SIMULATOR.md), [socket recovery](docs/WEBSOCKET.md) and [local load checks](docs/LOAD_TESTING.md). Use npm run test:db only on a verified test database, then npm run test:load on a dedicated local test server.

## Predictions

Sign in as a fan and select a runs bucket for the open over. The first delivery locks it. See [scoring and history](docs/PREDICTIONS.md) and [rankings](docs/LEADERBOARD.md).

## Fan accounts

The public dashboard works without an account. For /register, /login and /profile, follow [authentication setup](docs/AUTHENTICATION.md) to configure a stable random JWT_SECRET and enable AUTH_ENABLED and DATABASE_ENABLED in apps/api/.env. Production requires these settings. Signing in survives refresh until logout or token expiry. Google sign-in is available after configuring a Google OAuth web client. Use npm run admin:create only for intentional development provisioning on a verified target.

## Commands

- `npm run dev:web` or `npm run dev:api` starts one app plus shared compilation. Use `npm run dev` for both with a single shared watcher.
- `npm run lint`, `npm run typecheck`, `npm run format:check` verify code quality. `npm run format` writes formatting.
- `npm run test` runs Vitest with Supertest and mocked browser requests offline after install.
- `npm run build` compiles shared declarations, the Node API and Vite assets in order. Stop development servers then run `npm run start` to force production mode and open http://localhost:5000. Keep all three dist directories and installed workspace dependencies together.
- `npm audit` checks the locked dependency tree against the registry.

## Neon and Prisma

Follow the [database setup and verification guide](docs/DATABASE.md). Keep separate Neon branches for development and production. Set DATABASE_ENABLED=true and configure the pooled DATABASE_URL for runtime. For reviewed migrations and seed, supply DIRECT_URL and DEV_DATABASE_HOST after verifying the development branch. Without database access the dashboard and health still work, while readiness returns 503.

Run npm run db:generate and npm run db:validate offline. On verified development run npm run db:migrate, npm run db:seed and npm run db:check. Use npm run test:db only with the dedicated isolated test configuration.

## Optional local PostgreSQL

```powershell
docker compose up -d
docker compose ps
docker compose logs postgres
docker compose down
```

PostgreSQL 17 listens on localhost port 5433. The named volume survives normal shutdown. Apply migrations explicitly to a verified local development target.

See the [architecture](docs/ARCHITECTURE.md), [decisions](docs/DECISIONS.md) and [walkthrough](docs/WALKTHROUGH.md).

The live demo keeps a [completed match archive](docs/FRONTEND.md). Open Past matches on the Live tab to see previous innings scores and results.

## Release candidate

Live application URL is pending deployment.

The competition build includes server-authoritative T20 simulation, scorecard, live and replayed ball events, fan predictions and rankings, moderated chat, AI commentary and innings summaries, grounded questions, session restoration and completed-match history. React, Vite and TypeScript serve the client. Express, native WebSocket, Prisma and PostgreSQL serve the API and live feed. Groq is the configured AI provider.

```mermaid
flowchart LR
  Browser -->|HTTPS and WSS| API[Express and WebSocket hub]
  API --> DB[(Neon PostgreSQL)]
  Simulator -->|Commit delivery and job| DB
  Simulator -->|Publish committed delivery| API
  Worker -->|Claim jobs and persist output| DB
  Worker --> Groq
  Worker -->|Broadcast commentary updates| API
```

Use the [deployment runbook](docs/DEPLOYMENT.md), [wire contracts](docs/API_CONTRACT.md), [AI operations](docs/AI.md) and [demonstration script](docs/WALKTHROUGH.md) for release and submission. Run the build from the repository root with Node 24 using npm ci then npm run build. Start with npm run start. Run npm run lint, npm run typecheck and npm run test for local checks. The documented isolated PostgreSQL target is required for npm run test:db and npm run test:load.

The final 50-client local benchmark delivered all 1,000 live ball events and recovered all 25 missed events after reconnect. Ball delivery p95 was 9.07 ms with no duplicate or out-of-order deliveries. The worker used a mock provider in this benchmark. The submission targets one Render service. Live Groq verification is quota-blocked, Google sign-in still requires OAuth setup, and production proxy behavior and migrations remain release gates.
