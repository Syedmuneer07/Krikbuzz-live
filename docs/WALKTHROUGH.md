# Krikbuzz Live technical walkthrough

## Five-minute demonstration

| Time | Demonstration |
| --- | --- |
| 0:00 | Open the match centre as a guest. Identify the simulated fixture, score, current over and connection status. |
| 0:45 | Switch to Scorecard and Ball-by-ball. Open Past matches and page through completed cycles. |
| 1:30 | Go offline in a second browser. Restore connectivity and inspect the recovered delivery sequence. |
| 2:15 | Register a fan on an isolated database, refresh to show session restoration, then submit a prediction before the next over opens. Show the leaderboard after settlement. |
| 3:15 | Show public chat history and send as the fan when genuine moderation is available. During a provider outage, show the visible failure and retained draft. |
| 4:00 | Ask the current score and an unsupported question. Show a persisted innings summary. Explain the difference between verified AI commentary and the factual fallback. |

## Ten-minute technical walkthrough

| Time | Trace |
| --- | --- |
| 0–1 | Open apps/web for React and Vite, apps/api for Express and PostgreSQL access, and packages/shared for Zod wire contracts. |
| 1–3 | Trace Match → MatchCycle → Innings → CricketOver → Ball in the Prisma schema. Explain legal balls, extras, strikes, dismissal credit and chase completion using the pure engine. |
| 3–5 | Follow the persisted delivery deadline into the simulator transaction. Explain row locking, the match sequence and publication after commit. Follow an ordered replay from the browser's last sequence. |
| 5–6 | Show prediction uniqueness and the lock shared by submission and over settlement. Explain how committed results refresh rankings. |
| 6–7 | Trace Bearer authentication, the rolling five-attempt chat limiter and moderated persistence. Show guest history and fail-closed handling. |
| 7–9 | Trace the PostgreSQL AI job lease, fenced write, commentary patch and three-highlight summary. Show grounded facts, validated model selections and unsupported-question refusal. |
| 9–10 | Show the release checklist, actual local load results and single-instance limits. Explain why hosted proxy behavior and provider quotas need separate verification. |

Use the [release checklist](DEPLOYMENT.md) for the latest test counts and release status. The questions below track the implementation steps and give more detail for follow-ups.

## Step 1 walkthrough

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
11. **What prevents fabricated scores?** The dashboard renders only committed server scores and delivery events.
12. **What happens if AI is down?** The worker consumes committed jobs independently of scoring.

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

## Step 3 walkthrough

Start with the public dashboard, then demonstrate registration, profile and logout on an isolated test database. Show the shared schemas, service, repository and middleware in that order. Avoid showing authorization headers or token values.

1. **Why strict request schemas?** They reject privilege injection and unknown fields before persistence.
2. **Why normalize email?** Signup, login and PostgreSQL must agree on account identity.
3. **What resolves concurrent signups?** The unique index accepts one insert. The other produces a 409.
4. **Why asynchronous bcrypt?** CPU-intensive hashing runs outside the JavaScript event loop.
5. **Why count password bytes?** Unicode characters can occupy several bytes. Bcrypt accepts at most 72 input bytes.
6. **Why a dummy comparison?** Unknown emails should also incur bcrypt work.
7. **What does the JWT contain?** A UUID subject, token ID, issuer, audience, issue time and expiry.
8. **How do you prevent algorithm substitution?** Verification allows HS256 only and requires a valid signature.
9. **Why validate claims after verification?** Signed data still needs the expected shape, subject and lifetime.
10. **What happens after demotion?** The next protected request loads the updated role from PostgreSQL.
11. **When do 401, 403 and 503 apply?** Missing identity, insufficient permission and unavailable infrastructure respectively.
12. **How are admins created?** An operator uses a guarded insert-only development command with a hidden password prompt.
13. **What prevents token leakage to another origin?** Relative API paths, same-origin fetch mode and blocked redirects.
14. **What happens on logout?** The browser discards session and cached data. Copies of a JWT can survive until expiry.
15. **How does refresh restore login?** The HttpOnly session cookie supports session restoration. The browser keeps the Bearer token in memory.
16. **How do limits scale?** In-process counters cover one instance. Multiple instances need a shared store.
17. **How is the return path secured?** Only the known profile path is accepted. Other values resolve to the homepage.

## Steps 4–6 walkthrough

Open the dashboard in two browser windows. Watch the same sequence arrive, take one window offline, then restore it. Inspect the ordered frame numbers. Show the pure scoring tests, match row lock, commit boundary, shared replay serializer and local load harness.

1. **How does a disconnected fan recover all missed balls?** The browser connects with its last applied seq. The server reads every larger committed sequence in order.
2. **What stops live deliveries overtaking replay?** A busy peer advances a target watermark. Only its replay loop sends until it reaches that watermark.
3. **What if a transaction fails?** PostgreSQL rolls back the match counter, deadline, delivery, jobs and aggregates together.
4. **What if the server crashes after commit but before broadcast?** A surviving hub reconciles from storage. After a full restart sockets reconnect using their last applied cursor.
5. **What would break first at 100,000 fans?** Socket memory, network bandwidth and single-process fan-out are likely constraints. Measure before sizing. The local test covers only 50 clients.
6. **How would Redis help?** Publish committed notifications to subscribed gateway instances. Each fans out locally and fills gaps from PostgreSQL.
7. **How do you calculate overs and run rate?** Divide legal balls by six for complete overs and use the remainder for the suffix. Run rate equals six times runs divided by legal deliveries.
8. **Why exclude AI from scoring?** Network calls and model latency could hold locks and miss deadlines. Persist a job in the write transaction and process later.
9. **Why a match-level sequence?** The permanent demo ID spans cycles, so an innings-local or cycle-local counter would make reconnect cursors ambiguous.
10. **How do two schedulers coordinate?** Lock the match and compare its next deadline to database time. A second writer sees the committed deadline.
11. **Why avoid an asynchronous interval?** Slow attempts could overlap. The next timeout accounts for elapsed processing time.
12. **Why use repeatable read?** The snapshot sequence, participants and delivery window must describe one committed view.
13. **What closes the prediction window?** The first delivery transitions the locked over to IN_PROGRESS, even a wide.
14. **How does a winning wide behave?** The penalty reaches the target immediately without consuming a legal ball.
15. **What happens on a sixth-ball single?** The single and change of ends cancel each other.
16. **How is a run-out recorded?** It increments the team wicket count without crediting the bowler.
17. **What prevents unbounded replay memory?** Batch queries, one target cursor per socket, a send budget and reconnectable closure.
18. **How do you handle stale data?** Ignore old sequences and accept a socket snapshot only at the processed cursor.
19. **What happens at a tie?** Persist a completed cycle with no winner. Start a fresh cycle under the same match ID.
20. **How are load latencies measured?** Publication and receipt use the same monotonic process clock. Only newly committed balls count.
21. **How does admin stepping work?** Verify the Bearer token and current admin role, then use the same transaction with an explicit manual flag.
22. **How do we preserve old score snapshots?** Immutable delivery fields store runs, wickets and legal balls after the event. Replay reads these fields independently of the current scoreboard.

## Step 7 walkthrough

1. **What identifies an over?** Its globally unique innings ID and one-based over number.
2. **Who may predict?** A signed-in fan whose current role comes from PostgreSQL.
3. **How is the account selected?** The verified Bearer subject identifies the user.
4. **What prevents duplicate picks?** A unique user and over pair rejects the second insert.
5. **How do concurrent submissions interact with scoring?** Both lock the match before the over. Submission checks OPEN under lock.
6. **Does a wide lock the over?** Yes. The first delivery closes the window regardless of legality.
7. **What counts toward the total?** All batter runs and extras recorded in the over.
8. **What is the provisional scoring policy?** Exact picks earn ten, adjacent picks three and distant picks zero.
9. **What happens on an early chase?** Settle the played over on its actual total and void the unused window.
10. **How is settlement idempotent?** Only a completed over with null settledAt can be claimed.
11. **What happens on rollback?** The final ball, sequence and awards roll back together.
12. **How do rankings scale?** SQL groups settled entries by user before joining display names.
13. **How are ties ordered?** Sort by points, exact hits and finally UUID.
14. **How does a reconnect recover rankings?** The client refreshes REST queries when the socket opens.
15. **Why are individual picks private?** The public socket reports only the winning bucket and a ranking refresh signal.
16. **How do cycles affect points?** Rankings span the permanent match while each cycle receives new innings IDs.

## Step 9 walkthrough

1. **Why does a slow provider leave the live feed responsive?** Ball publication follows its own database commit. A separate worker handles AI requests.
2. **How does a restart recover jobs?** Pending jobs remain durable and a worker can reclaim expired processing leases.
3. **What stops stale writes?** Completing a job requires the current attempt number and PROCESSING status.
4. **How are hallucinations prevented?** The server calculates the values and checks every selected sentence against verified choices.
5. **What happens on an unsupported question?** The classifier returns a refusal before any provider request.
6. **What happens on quota exhaustion?** The worker backs off. The feed retains factual descriptions and questions use deterministic answers.
7. **How are summaries verified?** The model must return the approved score line and each of the three distinct highlights exactly once.
8. **How does the browser recover a missed update?** It reads persisted commentary through history and the latest summaries through the snapshot.

## Past matches

Open the Past matches panel on the Live tab to browse completed demo games. Each entry shows both innings scores and the winner. Use Older results and Newer results to page through the archive.

## Competition feature matrix

| Feature | Release candidate evidence |
| --- | --- |
| Authoritative scoreboard and simulator | Local scoring, restart and committed-delivery regressions |
| Ordered WebSocket replay | Multi-batch REST/socket comparison, reconnect and the 50-client load regression |
| Fan sign-in and persistent sessions | Auth tests and isolated database session integration |
| Predictions and leaderboard | Transaction, race, settlement and ranking integration tests |
| Fan chat and moderation | Persistence, broadcast, rejection, outage and rate-limit tests with a controlled provider |
| AI commentary and innings summaries | Worker fencing, persistence, validation and failure isolation tests with a controlled provider |
| Ask the Match | Grounded score, last-ball and refusal verification |
| Mobile match centre and completed results | Production-browser viewport and archive verification |
| Google sign-in | Implementation present. Production OAuth credentials and real callback verification pending |
| Hosted service | Render Blueprint prepared. Production database target, migrations and deployment pending approval |
