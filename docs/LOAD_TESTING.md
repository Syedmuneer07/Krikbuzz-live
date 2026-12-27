# Local load verification

Use a dedicated, empty loopback PostgreSQL test database ending in _test with TEST_DATABASE_URL and TEST_DATABASE_HOST as described in [DATABASE.md](DATABASE.md). The test guard refuses shared application targets. Do not point this at application data. Run npm run test:db to apply migrations and test the fixture, then npm run test:load. The harness seeds the isolated demo idempotently and appends real deliveries. Stop any other simulator using this test database.

LOAD_WS_URL optionally sets the local listener and target, for example ws://127.0.0.1:5099/ws. The default uses an ephemeral loopback port. The harness owns both endpoints and refuses remote hosts. It does not benchmark an external service.

Fifty native ws clients subscribe at a common database watermark. Only after connection does the two-second scheduler begin. Record performance.now immediately after each successful transaction and before local publication. Sample the same process clock upon receipt, before parsing. Checks require 20 live deliveries, exactly 1,000 unique receipts, no gaps, duplicates, out-of-order or invalid frames, no latency above 1,000 ms and no publication interval above 3,000 ms. Report nearest-rank latency percentiles in milliseconds. Snapshot frames are excluded.

After the measured window, disconnect five clients, advance five more deliveries through the shared writer while the other clients remain connected, then require 25 replay receipts and a common final sequence. Temporary sockets, HTTP listener and Prisma pool close on completion. Local measurements exclude the pre-publication database transaction and cannot predict internet or production performance.

The worker uses a 350 ms mock provider. The load harness claims new demo commentary jobs only, keeping earlier test fixtures outside the measurement. It requires all 20 commentary results and reports mean time from ball publication to committed commentary. Production workers draw from the full queue.
