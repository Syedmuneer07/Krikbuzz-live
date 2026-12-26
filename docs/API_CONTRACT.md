# Competition contract

GET /api/health is public and returns HTTP 200 with exactly `{"status":"ok"}`. GET /api/ready is also public. It returns HTTP 200 with `{"status":"ready","database":"connected"}` after a successful read-only probe or HTTP 503 with `{"status":"not_ready","database":"disconnected"}` when disabled, unavailable or timed out. Unknown API paths currently return JSON 404. Signup, login and current user are implemented. Match endpoints remain planned. Protected calls require `Authorization: Bearer <token>`. Signup and login are public. Simulation will require an admin.

| Method and path                        | Required request                                | Required response              |
| -------------------------------------- | ----------------------------------------------- | ------------------------------ |
| POST /api/auth/signup                  | `{"email":"...","password":"...","name":"..."}` | `{"token":"...","user":{...}}` |
| POST /api/auth/login                   | `{"email":"...","password":"..."}`              | `{"token":"...","user":{...}}` |
| GET /api/auth/me                       | Bearer token                                    | `{"user":{...}}`               |
| GET /api/matches                       | —                                               | Match list                     |
| GET /api/matches/:id/balls?since=<seq> | Last sequence seen                              | `{"balls":[...]}`              |
| POST /api/matches/:id/predictions      | `{"innings":1,"over":1,"bucket":"0-5"}`         | Unspecified                    |
| GET /api/matches/:id/leaderboard       | —                                               | Rankings                       |
| POST /api/matches/:id/chat             | `{"text":"..."}`                                | Unspecified                    |
| POST /api/matches/:id/ask              | `{"question":"..."}`                            | `{"answer":"..."}`             |
| POST /api/matches/:id/simulate         | Admin only                                      | Unspecified                    |

Signup returns 201. Login and current user return 200. A public user contains exactly id, name, email and role. See [authentication](AUTHENTICATION.md) for complete examples.

The numeric innings field is the globally unique innings ID. Public roles are `fan` and `admin`. Allowed buckets are `0-5`, `6-10` and `11+`.

## Planned WebSocket

Connect to `/ws?matchId=<id>&since=<seq>`. Each delivery requires `type: "ball"` and an increasing integer `seq` scoped to its match. Replay strictly newer balls in ascending order before live events. The permanent `demo` match loops indefinitely with at least one delivery every three seconds and never resets its sequence.

Event names are ball, commentary, scoreboard, prediction_update, leaderboard, chat, match_update, innings_summary and error. Payload design awaits the engine.

## Errors

API errors use `{"error":{"code":"...","message":"..."}}`. Current handling covers 400 malformed JSON, 404 missing routes, 413 excessive body, 415 unsupported encoding and 500 internal failure. Authentication also uses 400 VALIDATION_ERROR, 401 INVALID_CREDENTIALS or UNAUTHORIZED, 403 FORBIDDEN, 409 EMAIL_ALREADY_EXISTS, 429 RATE_LIMIT_EXCEEDED with Retry-After, 503 SERVICE_UNAVAILABLE and 500 INTERNAL_SERVER_ERROR.
