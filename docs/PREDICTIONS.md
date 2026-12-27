# Predictions

The available Round 2 brief specifies the buckets and routes. The database permits 0, 3 and 10 points. Pending confirmation of the scoring rubric, award 10 for the correct bucket, 3 for an adjacent bucket and 0 for the opposite extreme. For example, 6 runs rewards 6-10 with 10 and either neighboring choice with 3.

Settle a played over on its actual total including extras when it ends, even if an all-out or winning delivery ends it early. An unplayed abandoned over is void. Preserve the selection with null points and no scoring timestamp. Exclude it from ranking and accuracy.

Use the numeric innings ID from the snapshot and its nextPredictableOver. A fan can enter once while the over is OPEN. The first delivery closes it, including wides and no-balls. The submission transaction takes a shared match lock before the exclusive over lock. The simulator takes the exclusive match lock first. After locking, check ownership, status and eligibility. The unique user and over pair arbitrates duplicates.

Settlement sets settledAt once and updates pending selections by bucket in bulk inside the delivery transaction. A rollback also reverses the final ball and sequence. Only committed results reach subscribers.

POST /api/matches/:id/predictions requires Bearer fan credentials and exactly innings, over and bucket. Success returns 201 with a prediction object. Invalid bodies return 400, invalid credentials 401, wrong role 403, missing resources 404 and closed or duplicate entries 409.

GET /api/matches/:id/predictions requires the same credentials. It returns the caller’s newest 20 entries and nextCursor for the next page via ?before=UUID. Each entry includes matchId, cycleNumber, innings, inningsNumber, over, bucket, status, actualRuns and points. Pending and void selections have null actualRuns and points.

The public prediction_update event identifies a settled over and its winning bucket. The leaderboard event signals a ranking refresh. Both omit individual picks and ball sequence numbers. On reconnect the browser refreshes rankings and private history from REST.
