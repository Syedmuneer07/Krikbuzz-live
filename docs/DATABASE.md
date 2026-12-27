# Database foundation

## Setup and target verification

Use separate Neon branches for development and production. Create a third isolated test branch from an empty schema without customer data. Branch names are not reliably encoded in endpoint names. In the Neon console select the intended development branch, database and role before copying either connection. Check the direct endpoint hostname against the branch details independently. Use a limited runtime role and restrict migration credentials to development tooling. Never commit credentials or expose them through Vite.

Edit apps/api/.env locally. Existing process variables take precedence. Docker is optional.

| Variable           | Meaning                                                                                               |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| DATABASE_ENABLED   | Literal true enables application access. Defaults to false.                                           |
| DATABASE_URL       | Neon pooled connection for runtime and db:check. Use the pooler hostname.                             |
| DIRECT_URL         | Unpooled development connection for migrations, seed and Studio.                                      |
| DEV_DATABASE_HOST  | Independently verified direct development hostname only, without port or credentials.                 |
| DATABASE_POOL_MAX  | Integer 1–20, default 3 per API process.                                                              |
| TEST_DATABASE_URL  | Direct connection to a dedicated database with a name ending in _test.                                |
| TEST_DATABASE_HOST | Independently verified test endpoint hostname. Must differ from the Neon application branch endpoint. |

Use percent-encoded credentials. Remote URLs require sslmode=require or verify-full. Tooling and the adapter normalize these to verify-full. The only additional supported query parameter is channel_binding=require. Local loopback connections can omit TLS options. Use separate secrets for each environment. For production supply only its pooled runtime connection, enable access and set NODE_ENV to production. Keep branch verification settings out of production.

The host checks guard against accidental mix-ups. They rely on you verifying the host in Neon. Never point them at production. A pooled URL alone does not establish branch identity.

## Workflow

From the root after npm ci, run these commands in order for a new development branch.

```powershell
npm run db:generate
npm run db:validate
npm run db:migrate
npm run db:seed
npm run db:check
npm run dev
```

Generation and validation work without a database. The Prisma 7 config lives in apps/api/prisma.config.ts. The older generated entry points forward to it. Generated ESM code stays under src/generated/prisma and compiles with the API. One cached Prisma client owns a bounded pg pool per process. Budget the sum across all instances. Shutdown drains HTTP then disconnects Prisma. Readiness has a five-second deadline. Health never opens a connection.

Review every migration.sql before running db:migrate. Both db:migrate and db:deploy apply only reviewed migration files via migrate deploy, then run migrate status. This avoids automatic schema changes from interactive development prompts and avoids a shadow database. Both commands reject production mode. For subsequent changes create a separate migration from a reviewed schema diff on a disposable development target and include custom SQL constraints explicitly. Preserve earlier migration checksums. On failure inspect migration history and branch privileges before retrying. Do not reset data.

The seed transaction inserts missing teams, players and the scheduled demo. Existing match rows and player slots stay unchanged. Two runs on an empty database should leave two teams, 22 fictional players and one scheduled match, with no deliveries or accounts. db:check reads counts from all eleven application tables. Use db:studio on a verified development host for local inspection on port 5555.

## Relationships

```mermaid
erDiagram
  Team ||--o{ Player : roster
  Team ||--o{ Match : participates
  Match ||--o{ MatchCycle : repeats
  Team o|--o{ MatchCycle : wins
  MatchCycle ||--o{ Innings : contains
  Team ||--o{ Innings : bats_or_bowls
  Player o|--o{ Innings : active
  Innings ||--o{ CricketOver : contains
  Player o|--o{ CricketOver : bowls
  CricketOver ||--o{ Ball : contains
  Match ||--o{ Ball : replay
  Player ||--o{ Ball : participates
  User ||--o{ Prediction : submits
  CricketOver ||--o{ Prediction : settles
  Match ||--o{ ChatMessage : hosts
  User ||--o{ ChatMessage : authors
  Ball o|--o| AiJob : commentary
  Innings o|--o| AiJob : summary
```

All primary keys are UUIDs except Match.id (stable text) and Innings.id (auto-incremented public integer). Foreign keys restrict deletion and key updates. Timestamps are timezone-aware with millisecond precision. Use UTC internally.

- User stores a password hash and role. Normalize email with trim and lowercase before insertion. A database check rejects whitespace and noncanonical case, then the unique index arbitrates races.
- Team short names identify squads. Player.teamId and battingOrder uniquely identify roster slots.
- Match holds two distinct team IDs and the permanent replay counter. MatchCycle references a match and optional winner. Cycle numbers are unique per match. The demo starts a new cycle without replacing history or resetting currentSeq.
- Innings belongs to one cycle with a unique ordinal of 1 or 2. It references both teams and optional active players. Store integer legal balls, extras, wickets and scores. Summary text and zero or three highlights can be persisted later. Partial unique indexes allow one live cycle per match and one live innings per cycle.
- CricketOver belongs to an innings and optionally a bowler. The unique one-based over number per innings supports lookup and locking. A future OPEN row can coexist with an IN_PROGRESS row. Legal balls range from zero to six.
- Ball references its match, over, batters, bowler and optional dismissed player. The unique match and seq index supports ordered replay with seq greater than since. A trigger verifies the allocated sequence and the over-to-cycle ownership chain. Parent ownership cannot change. A second unique index orders every delivery per over, including wides and no-balls. Only commentary can change after insertion. A delete trigger preserves deliveries.
- Prediction references a user and over. Their unique pair prevents duplicate submissions. The reverse index starting with over covers user and points for settlement and ranking. Null points and scoredAt mark unsettled entries. Only 0, 3 or 10 points are valid once scored.
- ChatMessage stores approved text up to 500 characters. The match and timestamp index serves chat history. Discard rejected text before persistence.
- AiJob has exactly one matching target. Unique nullable foreign keys prevent repeated commentary or summary jobs. The status and availableAt index supports due work. Future workers can claim rows using FOR UPDATE SKIP LOCKED, update attempts and lockedAt, then commit before invoking a provider. Store only sanitized errors.

## Delivery transaction and prediction boundary

**Delivery** — Within one PostgreSQL transaction, lock Match FOR UPDATE, atomically increment currentSeq with UPDATE RETURNING, then lock CricketOver FOR UPDATE. Transition OPEN to IN_PROGRESS before the first delivery, closing predictions. Insert the server-calculated ball and snapshot. Update innings and over aggregates, enqueue commentary and close the over if needed. The delivery transaction settles predictions and record settledAt in the same transaction. Commit before broadcasting. Any failure rolls back allocation, ball and settlement together. Compute over display from quotient and remainder by six, never a stored decimal.

**Prediction** — Resolve the match and global innings ID, verify cycle membership, lock the requested over FOR UPDATE, recheck OPEN, insert the authenticated fan's bucket with no points, rely on the unique pair and commit. The same lock orders submission against the first delivery. The prediction service handles conflicts and calculates points on the server.

## Testing

npm run test is offline after installation and generation. For npm run test:db verify a dedicated test branch and set both test variables. The command validates isolation, applies migrations to that target, checks history and runs real constraint and concurrency tests. Local databases on a shared loopback server must have different names. Test fixtures persist under random identifiers for inspection. Never use a production clone. Tests do not truncate or delete application data.

## Delivery deadline migration

20261226000100_delivery_deadline adds nullable Match.nextDeliveryAt with timezone and millisecond precision. No backfill or history rewrite is needed. Writers lock the parent row and check database time before scheduling. Public snapshots use repeatable read across the latest cycle, teams, recent window and prior result. The indexed match sequence range supports both HTTP and WebSocket history.
