# Match centre

The score leads the page at every width. The live tab places current players and deliveries in the primary column, with Fan Chat, Ask the Match, predictions and rankings beside it on desktop. On narrow screens these panels stack. The shortcuts above the live panel jump directly to chat and questions.

Live, Scorecard and Ball-by-ball use one match subscription. Use Left, Right, Home and End to move between tabs. The scoreboard keeps the most recent verified snapshot visible while the connection recovers. The scorecard presents the fields exposed by the current API. Partnership and maidens are omitted because they are unavailable in the API.

Deliveries are listed newest first and keyed by sequence. AI commentary replaces the corresponding line in place. Ball data identifies the factual fallback. Older pages use a fixed cursor. Chat follows incoming messages while the reader is near the bottom. Guests can read and signed-in users can submit. A rejected or failed message leaves the draft intact.

Ask the Match displays answers from the backend as text and marks the stored-data source. A provider outage can still yield deterministic answers from the server. A failed API request gives the reader a retry action. Summary cards display persisted highlights. The snapshot does not expose summary job failure, so an unpublished summary is described as awaiting publication and a disconnected feed is marked temporarily unavailable.

## Step 10 verification

The lint, TypeScript and production build commands passed. The standard suite passed 186 tests and the isolated PostgreSQL suite passed 42 tests. With 50 concurrent WebSocket clients, the load test received all 1,000 live ball deliveries, recovered all 25 missed deliveries and measured 8.52 ms ball delivery p95 on the test machine. The commentary worker in the load test used a mock provider.

Chrome rendered the production build backed by the configured development database. The live, scorecard and ball-by-ball tabs fit at 320, 375, 768, 1024 and 1440 px. Keyboard tab selection, public chat, the grounded score answer, persisted summary rendering and the disconnect and reconnect states were exercised. The simulator and live AI were disabled for the browser session. Browser coverage does not certify Google OAuth, genuine Groq requests or screen-reader behavior.

Browser fixtures verified sign-in, a moderation outage that preserves the fan's draft, and an Ask the Match outage that leaves the scoreboard visible.

The Past matches panel reads paginated completed simulation cycles. It displays stored innings totals and winners independently of the live scoreboard.
