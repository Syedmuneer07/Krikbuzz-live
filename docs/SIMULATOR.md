# Continuous simulator

Enable DATABASE_ENABLED and SIMULATOR_ENABLED, set DEMO_MATCH_ID to demo and use SIMULATOR_INTERVAL_MS=2000. Apply the reviewed migration and seed the verified development database before starting the service. Each enabled server starts one scheduler for demo. Running it continually grows the database and pending job table even when no browser is open.

## Scheduling

A monotonic timer schedules one asynchronous attempt at a time. Processing time is deducted from the next wait. An attempt that arrives early obtains the remaining wait from PostgreSQL. Retry failures use bounded exponential backoff up to 30 seconds. Debug logs include generation and transaction milliseconds, lag, last local sequence, failed attempts and hub counters. Failures log safe diagnostics. SIGINT and SIGTERM stop timers, close sockets, drain HTTP and await the active write before disconnecting.

The match row carries a nullable nextDeliveryAt. After FOR UPDATE, read clock_timestamp so lock waiting does not leave a stale clock. A competing scheduled writer skips an unexpired deadline. Advance from the previous deadline with a floor of 80% of the interval from now to avoid rapid backfill after downtime. Explicit admin steps bypass the time check, use the same lock and set a fresh deadline. No connection-scoped advisory lock is held. Multiple processes can attempt work, but the row lock elects one writer for a due tick.

## Atomic delivery

1. Lock Match. Reject an unknown ID or skip an early automatic attempt. Check both eleven-player batting orders.
2. Resume the latest live cycle and innings or initialize the next numbered cycle, its first innings, two batters, bowler and first OPEN over.
3. Increment the locked match sequence and advance the deadline. The existing insert trigger requires this allocation before Ball creation.
4. Lock the current over, transition OPEN to IN_PROGRESS even on a wide, count all its existing deliveries and generate the next outcome. Calculate the score on the server.
5. Insert Ball with its participants, delivery index and post-ball score. Update over and innings, including next player references. The marked settlement location retains the over lock for Step 7. No points or predictions are written today.
6. Insert one unique BALL_COMMENTARY job. Prepare the next OPEN over on the current over's first delivery, within the limit. At innings completion abandon unused windows, enqueue INNINGS_SUMMARY and initialize the chase or finish the cycle.
7. Persist winner and end time. A completed tied cycle has no winner. The completed scores preserve the margin. Create the next cycle in the same transaction. Keep the match ID, sequence, old balls, predictions and messages.
8. Commit before publishing. Failure rolls back sequence allocation, jobs, scores and transitions together. The next attempt resumes from persisted rows.

No external calls occur in this transaction. Pending jobs are durable integration points. There is no worker, retry loop or AI generation. A future worker should claim jobs in a separate short transaction before invoking providers.

## Operations

The two-second interval is a target. Database wake-up, latency, event loop delays and outages can extend it. Monitor real deployment intervals and plan retention and storage capacity. Each match currently has one local notification hub per process. See [WebSocket delivery](WEBSOCKET.md).
