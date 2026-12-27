# Competition contract

GET /api/health is public and returns HTTP 200 with exactly `{"status":"ok"}`. GET /api/ready is also public. It returns HTTP 200 with `{"status":"ready","database":"connected"}` after a successful read-only probe or HTTP 503 with `{"status":"not_ready","database":"disconnected"}` when disabled, unavailable or timed out. Unknown API paths currently return JSON 404. Signup, login and current user are implemented. Match list, snapshot, scorecard, delivery history and admin step are implemented. Predictions and leaderboard are implemented. Public match questions are implemented. Fan chat is implemented. Protected calls require `Authorization: Bearer <token>`. Signup and login are public. Simulation requires an admin.

| Method and path                        | Required request                                | Required response              |
| -------------------------------------- | ----------------------------------------------- | ------------------------------ |
| POST /api/auth/signup                  | `{"email":"...","password":"...","name":"..."}` | `{"token":"...","user":{...}}` |
| POST /api/auth/login                   | `{"email":"...","password":"..."}`              | `{"token":"...","user":{...}}` |
| GET /api/auth/me                       | Bearer token                                    | `{"user":{...}}`               |
| GET /api/matches                       | —                                               | Match list                     |
| GET /api/matches/:id/balls?since=<seq> | Last sequence seen                              | `{"balls":[...]}`              |
| POST /api/matches/:id/predictions      | `{"innings":1,"over":1,"bucket":"0-5"}`         | Prediction object              |
| GET /api/matches/:id/leaderboard       | —                                               | Rankings                       |
| POST /api/matches/:id/chat             | `{"text":"..."}`                                | Unspecified                    |
| POST /api/matches/:id/ask              | `{"question":"..."}`                            | `{"answer":"..."}`             |
| POST /api/matches/:id/simulate         | Admin only                                      | Ball event                     |

Signup returns 201. Login and current user return 200. A public user contains exactly id, name, email and role. See [authentication](AUTHENTICATION.md) for complete examples.

The numeric innings field is the globally unique innings ID. Public roles are `fan` and `admin`. Allowed buckets are `0-5`, `6-10` and `11+`.

## Match reads and admin step

- GET /api/matches returns `{"matches":[...]}`. Summaries include id, title, status, teams, cycleNumber, oversLimit, numeric innings ID, score, seq and nextPredictableOver. Nullable fields represent a scheduled match.
- GET /api/matches/:id returns a repeatable-read snapshot including the same fields plus cards, currentOver, previous result and up to 24 recent deliveries in ascending order. GET /api/matches/:id/scorecard returns the scorecard without the recent and current-over windows.
- GET /api/matches/:id/balls?since=0 streams exactly `{"balls":[...]}` up to the request watermark, strictly greater than since, in ascending order. Omission means zero. All committed cycles are included. Internal 128-row batches never truncate the response.
- GET /api/matches/:id/history?before=123 returns the preceding 30 deliveries at most, ascending, for older UI pages. Unknown matches return 404. Invalid cursor parameters return 400.
- POST /api/matches/:id/simulate requires a Bearer admin. Send an empty body, {} or `{"action":"step"}`. Returns 200 with the committed ball event. Invalid action returns 400. Guests get 401 and fans 403. Manual requests are limited to 30 per minute per IP. No reset action exists.

## Predictions and rankings

POST /api/matches/:id/predictions accepts only the numeric innings ID, over and bucket from an authenticated fan. GET on the same path returns private paginated history. GET /api/matches/:id/leaderboard returns public settled rankings. See [prediction rules](PREDICTIONS.md) and [ranking fields](LEADERBOARD.md).

## Ask the match

POST /api/matches/:id/ask accepts a single question string of 1?300 characters after trimming. The public response contains only answer. X-Match-Sequence identifies the data used. Invalid input returns 400, missing matches 404 and rate limits 429. See [grounding and AI configuration](AI.md).

## Fan Chat

GET /api/matches/:id/chat is public. It returns messages in chronological order and nextCursor. Use ?before=<UUID>&limit=30 for older messages. The maximum page size is 50. Each message has id, matchId, name, text and createdAt.

POST /api/matches/:id/chat requires a Bearer token and a strict JSON body with text. Approved single-line messages of up to 500 characters return 201 with a message object. Invalid input returns 400, missing authentication 401 and unknown matches 404. Moderation rejects abuse with 422. Provider failure returns 503. Groq throttling also includes Retry-After. Five authenticated attempts per user are permitted in a rolling ten-second window across matches. The sixth returns 429 with Retry-After. The limit includes invalid and rejected submissions that reach the authenticated handler.

The public chat event carries type chat and the message fields. The hub publishes after persistence. Clients deduplicate by message ID and refresh history on reconnect.

## Public WebSocket

Connect to `/ws?matchId=<id>&since=<seq>`. Each delivery requires `type: "ball"` and an increasing integer `seq` scoped to its match. Replay strictly newer balls in ascending order before live events. The permanent `demo` match loops indefinitely with at least one delivery every three seconds and never resets its sequence.

Active messages are ball, match_update, prediction_update, leaderboard, commentary, innings_summary and chat. See [ordering and full protocol](WEBSOCKET.md) and packages/shared/src/match.ts. Scoreboard and error remain reserved.

## Errors

API errors use `{"error":{"code":"...","message":"..."}}`. Current handling covers 400 malformed JSON, 404 missing routes, 413 excessive body, 415 unsupported encoding and 500 internal failure. Authentication also uses 400 VALIDATION_ERROR, 401 INVALID_CREDENTIALS or UNAUTHORIZED, 403 FORBIDDEN, 409 EMAIL_ALREADY_EXISTS, 429 RATE_LIMIT_EXCEEDED with Retry-After, 503 SERVICE_UNAVAILABLE and 500 INTERNAL_SERVER_ERROR.

### Completed match archive

`GET /api/matches/:id/archive` returns `{ matches, nextCursor }`. The optional positive integer `before` is an exclusive cycle-number cursor. A page contains up to ten completed cycles newest first, each with `cycleNumber`, nullable ISO `endedAt`, nullable `winner`, and `innings` containing `team`, `runs`, `wickets` and `overs`. Unknown matches return 404 and invalid query parameters return 400.
