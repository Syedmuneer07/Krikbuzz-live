# Step 1 walkthrough

Run npm run dev, open the dashboard and inspect GET /api/health in the network panel. Trace the request from apps/web/src/main.tsx through api.ts and the Vite proxy to apps/api/src/app.ts. Open packages/shared/src/index.ts to compare the wire response to its runtime schema. Show the tests, then stop development and run npm run build followed by npm run start to demonstrate one production origin.

## Interview questions

1. **Why split app and server?** Supertest can exercise middleware without invoking startup, process hooks or the configured listening port.
2. **What does healthy mean?** Express can return its public contract. Readiness now probes PostgreSQL separately.
3. **Why build shared first?** Node imports emitted JavaScript and TypeScript reads generated declarations through package exports.
4. **Why validate JSON twice across the boundary?** The server owns the response type while the browser checks untrusted network data at runtime.
5. **How does cancellation work?** TanStack Query passes an AbortSignal through getJson to fetch.
6. **Why separate Zustand and Query?** Zustand owns the details toggle. Query owns asynchronous request state and refetching.
7. **How is false parsed?** The configuration accepts only literal true and false strings and compares explicitly.
8. **How do you trace a request safely?** Correlate X-Request-Id with structured logs. Serializers omit bodies, URLs and headers.
9. **Why reserve API paths first?** A missing endpoint must return JSON 404 even when a browser requests HTML.
10. **How does shutdown finish?** SIGINT or SIGTERM stops acceptance and drains connections with a ten-second upper bound.
11. **What prevents fabricated scores?** No score UI or match response exists. The future engine will derive scores from durable deliveries.
12. **What happens if AI is down?** No AI calls exist today. Planned workers consume committed data independently of scoring.

## Step 2 walkthrough

Show schema.prisma, then the custom SQL at the end of the initial migration. Trace GET /api/ready through the injected probe to the pg adapter. Compare the offline tests with the isolated constraint suite.

1. **Why two Neon URLs?** Runtime traffic uses pooling. Schema operations use a direct session.
2. **How do we protect production?** Tooling rejects production mode and checks an independently verified host. Distinct roles and branch access remain essential.
3. **How is pool growth bounded?** One cached client per process defaults to three connections and closes on shutdown.
4. **Why use separate health routes?** HTTP can remain responsive while PostgreSQL is unavailable. Readiness returns 503 in that case.
5. **Why a global innings integer?** It gives the public prediction request a stable key across repeated cycles.
6. **How does replay stay ordered?** A match-level sequence survives every loop. Its composite unique index supports ordered range scans.
7. **Why lock an over?** Submission and the first delivery need a single ordering point before checking OPEN.
8. **How are duplicate predictions prevented?** A unique user and over pair arbitrates concurrent writes. The integration test observes one winner.
9. **Why store legal balls?** Wides and no-balls increment delivery index while leaving the legal count unchanged.
10. **Can commentary change a score?** A trigger permits commentary updates while rejecting snapshot changes.
11. **What enforces one active cycle?** A partial unique match index includes only LIVE rows.
12. **Why use a job table?** Atomic insertion with a delivery supports deferred processing, retries and unique targets.
13. **What makes seeding repeatable?** Stable team and match keys plus unique roster slots avoid duplicate writes and preserve existing state.
14. **How do we verify rollback?** A transaction creates a fixture message and throws. The test checks that the row is absent.
