# Competition contract

GET /api/health is public and returns HTTP 200 with exactly `{"status":"ok"}`. GET /api/ready is also public. It returns HTTP 200 with `{"status":"ready","database":"connected"}` after a successful read-only probe or HTTP 503 with `{"status":"not_ready","database":"disconnected"}` when disabled, unavailable or timed out. Unknown API paths currently return JSON 404. All routes below are planned. Protected calls will use `Authorization: Bearer <token>`. Signup and login are public. Simulation requires an admin. User fields and unspecified result shapes remain open.

| Method and path                        | Required request                                | Required response              |
| -------------------------------------- | ----------------------------------------------- | ------------------------------ |
| POST /api/auth/signup                  | `{"email":"...","password":"...","name":"..."}` | `{"token":"...","user":{...}}` |
| POST /api/auth/login                   | `{"email":"...","password":"..."}`              | `{"token":"...","user":{...}}` |
| GET /api/matches                       | —                                               | Match list                     |
| GET /api/matches/:id/balls?since=<seq> | Last sequence seen                              | `{"balls":[...]}`              |
| POST /api/matches/:id/predictions      | `{"innings":1,"over":1,"bucket":"0-5"}`         | Unspecified                    |
| GET /api/matches/:id/leaderboard       | —                                               | Rankings                       |
| POST /api/matches/:id/chat             | `{"text":"..."}`                                | Unspecified                    |
| POST /api/matches/:id/ask              | `{"question":"..."}`                            | `{"answer":"..."}`             |
| POST /api/matches/:id/simulate         | Admin only                                      | Unspecified                    |

The numeric innings field is the globally unique innings ID. Public roles are `fan` and `admin`. Allowed buckets are `0-5`, `6-10` and `11+`.

## Planned WebSocket

Connect to `/ws?matchId=<id>&since=<seq>`. Each delivery requires `type: "ball"` and an increasing integer `seq` scoped to its match. Replay strictly newer balls in ascending order before live events. The permanent `demo` match loops indefinitely with at least one delivery every three seconds and never resets its sequence.

Event names are ball, commentary, scoreboard, prediction_update, leaderboard, chat, match_update, innings_summary and error. Payload design awaits the engine.

## Errors

API errors use `{"error":{"code":"...","message":"..."}}`. Current handling covers 400 malformed JSON, 404 missing routes, 413 excessive body, 415 unsupported encoding and 500 internal failure. Planned statuses include 400 invalid input, 401 missing or invalid credentials, 403 insufficient role, 404 missing resource and 409 conflicting submissions.
