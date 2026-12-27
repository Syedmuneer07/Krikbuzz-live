# Engineering decisions

- React components separate connection feedback from navigation. Vite supplies a fast edit loop, proxy and static production build.
- Express 5 integrates middleware, async error propagation and the HTTP server needed for future upgrades.
- PostgreSQL fits relational constraints across matches, users and predictions. Its transactions and unique indexes express settlement invariants directly. MongoDB would require additional document-boundary decisions for those relationships.
- ws speaks the standard WebSocket protocol required by the competition. Socket.IO adds its own framing and client requirements.
- Strict TypeScript catches incompatible changes during builds. Zod checks actual network and environment inputs at runtime.
- npm workspaces link local packages and resolve dependencies through one lockfile with the tools bundled with Node.
- A modular monolith keeps deployment and transaction boundaries simple for one team. Domain services can evolve independently of controllers.
- AI providers can stall or produce invalid output. The scoring engine must stay deterministic and continue broadcasting through provider outages.

## Database foundation

- Separate Neon branches isolate development changes from production. Direct connections handle migration tooling while pooled runtime traffic stays bounded per process.
- Prisma 7 generates ESM TypeScript into the API workspace. SQL migrations carry partial indexes, triggers and checks that need PostgreSQL semantics.
- A permanent match owns the replay counter. Distinct cycle and innings identities preserve historical predictions even when over numbers repeat.
- Liveness stays independent of database readiness so a database outage does not trigger needless process restarts.

## Authentication

- Use asynchronous bcrypt with a byte ceiling so two passwords cannot differ only in truncated input.
- Sign short-lived identity claims and reload the user for every protected request. This costs one read but makes role changes effective immediately.
- A single database insert settles signup races. An insert-only operator command separates admin creation from public registration.
- In-memory tokens trade persistence across refresh for less durable exposure. Browser route guards help navigation while Express enforces access.

## Live match centre

- The scoring engine is pure so the same delivery is reproducible without network or database fixtures.
- A row deadline works across pooled connections and survives restart. Both automatic and manual writes use one serialized path.
- A per-peer target sequence bounds memory during replay. Immutable rows let us fetch the missing payloads on demand.
- A shared snapshot refresh avoids one scorecard read per fan. Reconciliation recovers missed notifications. Redis can later reduce discovery latency between processes.

## Prediction settlement

Use the over settlement timestamp as the idempotency guard. Group writes by bucket and aggregate rankings in PostgreSQL. Public notifications carry the over outcome and a refresh signal. Private picks stay behind Bearer authentication.
