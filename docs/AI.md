# AI commentary and match questions

## Configuration

Set these server-only values in apps/api/.env or the deployment secret store. Keep the existing database, authentication and simulator settings.

| Setting          | Value                                                             |
| ---------------- | ----------------------------------------------------------------- |
| DATABASE_ENABLED | true                                                              |
| AI_ENABLED       | true to enable Groq and the worker. Defaults to false.            |
| AI_PROVIDER      | groq                                                              |
| AI_API_KEY       | Private Groq key                                                  |
| AI_MODEL         | openai/gpt-oss-20b, or another Groq model with JSON object output |
| AI_TIMEOUT_MS    | 4500 by default, 100–20000                                        |
| AI_CONCURRENCY   | 1 by default, 1–4 worker loops                                    |
| ASK_LIMIT        | 15 requests per IP per minute by default                          |

With AI disabled, Ask the match uses deterministic answers and the feed displays factual descriptions. Jobs remain pending. Enabling the worker processes the backlog in availability order. Check the queue before enabling a continuously running demo.

## Grounding

The server classifies a fixed set of question patterns. Unsupported questions receive “I cannot answer that from the available match data.” The provider receives a supported intent and verified answer choices, never the question itself. A validated choice selects the wording. Invalid output, timeout or saturation returns the deterministic answer.

Score, wickets, batters, bowler, rates, target and remaining deliveries use the active innings. Top scorer, leading wicket taker, boundaries, sixes and last completed over use the current cycle. Last ball uses the match history, previous winner uses the last completed cycle, and rankings span all cycles. The response header X-Match-Sequence identifies the grounding snapshot.

Commentary uses a single delivery. The model selects one complete factual sentence from alternatives. The server validates the exact sentence to prevent invented totals, players or events. The summary uses the completed innings score and three verified highlights. The model chooses the summary wording and orders the highlights. Duplicated, altered or missing highlights fail validation. Only validated provider results receive AI labels.

## Worker lifecycle

The delivery transaction inserts the job. The scheduler broadcasts the committed ball independently. Each worker claims a due row with a single PostgreSQL statement using FOR UPDATE SKIP LOCKED. A processing lease expires after 90 seconds. The incremented attempts value fences stale workers. A provider call runs outside a database transaction. The result and COMPLETED status commit together before publication.

Transient errors retry with exponential delays, up to four attempts. Permanent HTTP errors fail immediately. Rate limits pause worker requests and honor Retry-After seconds and HTTP dates. Failed rows remain available for operator inspection. Shutdown aborts in-flight provider calls. An interrupted lease can be reclaimed after restart.

The commentary event includes matchId, ballSeq, commentary and source ai. It updates the matching delivery without consuming a sequence number. REST history carries persisted commentary for older pages. The innings_summary event includes matchId, cycleNumber, innings, inningsNumber, summary and three highlights. Snapshots include the two latest available summaries.

## Quota and operations

At two seconds per ball, expect approximately 30 commentary requests per minute, 1,800 per hour and 43,200 per day, plus summaries, questions, retries and backlog. Check the account’s request and token quotas. Separate interactive and worker concurrency limits protect local capacity. Both consume the same provider account quota. With concurrency above one, the worker can group up to four deliveries arriving within 100 ms. It validates each match ID, sequence and line against that delivery's choices. A malformed batch retries through the same durable job policy. The worker logs pending and completed commentary counts, failures, retry count, oldest pending age and latest processing latency once per minute.

The isolated load test uses a simulated provider delay. For real verification, configure a private key and supported model, start the API, inspect the worker metrics and confirm persisted commentary through the ball history endpoint. Verify the provider account’s usage separately. Chat uses a separate Groq moderation budget and fails closed when the service is unavailable.

## Step 8 and Step 9 verification

- The local suite passed 186 unit and frontend tests and 42 isolated PostgreSQL tests. Production startup returned 200 for the frontend, liveness, readiness and public chat history.
- Chrome passed authenticated submission, a 201 response, PostgreSQL persistence, guest fan-out and offline recovery with a deterministic moderation fixture. The real-provider attempt returned 503 after Groq returned 429 with Retry-After of 864 seconds. The cooldown test confirms that calls are suppressed until the requested deadline.
- Development data contained 169 completed commentary jobs with persisted text and one completed summary job with three highlights. One stored commentary line matched both REST history and native WebSocket replay. This verifies stored data and replay. Fresh provider generation and live update verification remain blocked by the quota window.
- Eleven Q&A responses on a fixed database snapshot matched server facts or the expected refusal. The suite also verifies invalid commentary rejection, expired lease recovery, stale writer fencing and scoring during a delayed AI request.
- The 50-client regression received 1,000 of 1,000 balls and recovered 25 of 25 missed deliveries. Ball latency was 10.65 ms at P95 and 16.04 ms maximum. The longest publication interval was 2.029 seconds. Commentary averaged 850 ms across 20 measurements with the simulated provider.
