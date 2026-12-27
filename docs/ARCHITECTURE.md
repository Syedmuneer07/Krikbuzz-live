# Architecture

## Running today

One modular monolith has three workspace boundaries. packages/shared exports executable ESM and declarations. apps/api owns HTTP policy and process lifecycle. apps/web owns navigation, presentation and server-state fetching. The API lazily opens a bounded Prisma pool for enabled database operations. GET /api/ready probes connectivity with SELECT 1. The same HTTP server accepts native ws upgrades. The scheduler runs independently of subscriptions. See [database constraints and transactions](DATABASE.md).

Vite forwards relative /api and /ws requests locally. In production Express handles API requests first, reserves /ws, then serves web/dist. Extensionless HTML navigation falls back to index.html. Missing assets return 404. Only one origin is needed.

## Accounts

The [auth module](AUTHENTICATION.md) separates HTTP routes, service logic, password and token helpers, and the Prisma user repository. PostgreSQL supplies current roles for every protected request. The public dashboard is independent of the memory-only browser session.

## Delivery flow and future extensions

1. HTTP controllers validate input and delegate to domain services. REST provides snapshots, history and commands. WebSocket carries ordered updates. All internal timestamps use UTC.
2. The cricket engine calculates scores on the server. A PostgreSQL transaction serializes writers per match, allocates the next integer seq and persists the delivery and score change. A unique match and sequence constraint prevents duplicates. The demo keeps its counter across cycles.
3. Publish only after commit. A crash between commit and publish leaves a durable delivery for recovery. A later outbox can close that notification gap. Prediction uniqueness belongs in database constraints and future settlement runs transactionally.
4. For reconnect, subscribe and track the highest notified sequence before reading a committed high-water sequence. Fetch rows after since through that boundary in order. Ignore older duplicates, drain newer rows through the advanced watermark in order and then switch to live delivery. Refill gaps from PostgreSQL. Bound buffers and restart catch-up on overflow.
5. Persist commentary and summary jobs separately from scoring. Workers can time out or retry without delaying balls. Ground answers in persisted match data. Keep moderation decisions isolated from delivery publication.
6. Start with in-process notifications. When multiple instances need fan-out, put Redis behind a replaceable event bus. PostgreSQL remains the durable replay source even if a subscriber disconnects.

Prediction submission and the simulator share match-first lock ordering. Settlement updates pending picks before commit. The event hub signals public ranking changes, while private history uses authenticated REST.

## Grounded AI

The worker claims persisted jobs independently of delivery scheduling. Each provider request runs outside database transactions. The worker commits validated text before notifying the match room. Public questions use a bounded snapshot and deterministic calculations. See [AI configuration and recovery](AI.md).

## Fan chat

The authenticated chat handler reserves a rolling attempt slot before validation and calls the Groq adapter with a separate concurrency budget. Only approved text reaches ChatMessage. The committed row becomes the public chat event. The browser refreshes paginated history after a reconnect. The production runbook specifies a single instance for the in-memory limiter.

## Completed demo matches

The Past matches panel shows each completed simulation cycle as a separate result. It reads the existing cycle and innings records and uses the match and cycle-number index with an exclusive cursor. Responses contain up to ten results. The live match keeps the permanent demo ID and its continuous delivery sequence. The archive does not require a migration.

## Single-instance operation

The API owns the connected WebSockets, broadcast fan-out and in-memory per-user chat limiter. Chat counters reset on restart and neither counters nor instant fan-out span processes. Deploy one API instance as the simulator owner. A database row lock and persisted delivery deadline serialize competing ticks, but cross-process fan-out and simulator failover have not been qualified.

The AI worker claims available jobs through PostgreSQL row locks with SKIP LOCKED. Keep a small runtime connection pool per process and size the total across runtime and operational tools. Multi-instance qualification would require an event bus for ball, chat and commentary fan-out, distributed rate limits and explicit simulator ownership. Redis is a possible implementation for shared event delivery and limits.

Ball replay uses ordered indexed reads in batches of 128. The public catch-up stream can still transfer the entire retained ball history. Snapshot transactions load the current cycle and its bounded innings data. The archive uses stored innings totals directly. The match catalog currently assumes a small set of fixtures and leaderboard aggregation cost grows with predictions.
