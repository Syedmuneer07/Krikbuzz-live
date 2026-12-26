# WebSocket delivery

Use the page origin with ws for HTTP and wss for HTTPS. Public subscriptions use /ws?matchId=demo&since=0. The exact path, nonempty match ID and optional unsigned safe integer cursor are validated. Missing since means zero. Unknown paths and matches return 404. Duplicate keys, unknown keys and malformed or future cursors return 400. Browsers must supply the configured CLIENT_ORIGIN when sending Origin. For a local production build the default Vite origin maps to localhost on the API port. Origin-less evaluation clients are accepted.

The stream is read-only. The shared BallEventSchema defines the flat type=ball and integer seq, match and cycle, numeric innings ID, innings ordinal, over and delivery index, participants, runs, extras, dismissal, legality, score and UTC timestamp. The match_update message carries a snapshot with its own watermark and consumes no ball sequence. Filter by type when counting deliveries. REST and sockets use the same ball serializer.

## Ordering

1. Check the requested cursor, register the socket in catch-up mode, then read the committed watermark again. This second read covers the upgrade race.
2. For each socket retain the last sequence sent and highest requested sequence. During replay a new publication only advances this upper bound. The durable log supplies payloads without a growing memory queue.
3. Read the exclusive lower and inclusive upper range in ascending batches of 128. Verify exact continuity and queue each frame in order. Repeat while the upper bound advances. There is no await between the last comparison and the change to live mode.
4. In live mode serialize each new ball once per room. Discard older duplicates. Repair a gap from storage before sending later deliveries. Coalesce snapshot refreshes for all fans and send only to peers at that exact sequence.
5. Every 2.5 seconds reconcile the room watermark with PostgreSQL. Recover committed rows missed by local notification. A complete process crash closes connections and clients recover by resubscribing. This provides replay and deduplication, without claiming transport-level exactly-once delivery.

## Browser

Load a repeatable-read snapshot and its latest 24 deliveries, subscribe from its seq and retain at most 60 recent events. Validate each envelope, apply contiguous events before advancing the cursor and reconnect on gaps or invalid data. A stale snapshot cannot replace newer state. Older delivery pages use a separate before cursor. Keep the last scoreboard visible during reconnect, handle offline and online events and retry with bounded jitter. Unmount cancels timers and closes the socket.

## Limits

Ping every 25 seconds and remove peers missing the next pong. Cap inbound frames at 4096 bytes. Close consumers whose pending send budget exceeds 512 KiB with 1013. Reconnect from the last processed event. Server shutdown uses 1001. Metrics include active peers, replayed frames, slow consumers, broadcast duration, last sequence and reconciliation attempts.

Other instances currently discover remote commits through polling, so cross-instance delivery may lag. A future Redis pub/sub adapter should notify local rooms after commit. PostgreSQL remains the ordered recovery source. Extend the hub with separately typed commentary, chat, leaderboard, prediction and innings notifications when their contracts exist. At large fan counts, socket memory, network egress and event-loop fan-out need measurement, partitioning and horizontal scaling.
