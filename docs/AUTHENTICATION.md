# Authentication and authorization

## Configure the API

Only apps/api reads the secret. Never use a VITE_ prefix, paste credentials into a chat, or put them in scripts, Git or URLs.

| Setting          | Meaning                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| AUTH_ENABLED     | Set true to enable accounts. Missing or false keeps development closed and returns 503 on auth routes. |
| DATABASE_ENABLED | Enable with the verified pooled DATABASE_URL for account persistence.                                  |
| JWT_SECRET       | A cryptographically random 32-byte key encoded as exactly 64 hex characters.                           |
| JWT_EXPIRES_IN   | Default 1d. Positive integer followed by s, m, h or d, between 60 seconds and seven days.              |
| BCRYPT_ROUNDS    | 10–14, default 12. Benchmark on deployment hardware.                                                   |
| SIGNUP_LIMIT     | Requests per IP per 15 minutes, default 15.                                                            |
| LOGIN_LIMIT      | Failed requests per IP per 15 minutes, default 10.                                                     |

For local setup, use a password manager to generate 64 random hexadecimal characters once and store them in the ignored apps/api/.env. Alternatively this PowerShell command transfers random bytes directly to the clipboard. Paste into JWT_SECRET locally, then clear the clipboard and its history. Avoid synchronized clipboards.

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
```

Set AUTH_ENABLED=true and restart the API. Existing expiration overrides the default. Production requires enabled authentication, enabled database access and a valid key. Use a distinct key per environment and inject it through a secret manager. Configuration rejects poor byte diversity and simple sequences. These checks cannot prove randomness. Generate the key with a secure random source. Key replacement invalidates earlier tokens.

## Request lifecycle

The shared workspace validates the same inputs in the browser and API. The server always validates independently. Strict objects reject extra fields including role and permissions. Email is trimmed and lowercased. Names support Unicode and reject control characters. Passwords retain spaces and must have at least eight characters at signup, at most 72 UTF-8 bytes and no NUL. Login requires a nonempty password with the same byte ceiling.

1. Signup validates the body, asynchronously hashes with bcrypt and a fresh salt, then inserts FAN. PostgreSQL serializes competing unique email inserts. Prisma P2002 maps to 409. No endpoint accepts an elevated role.
2. Login selects the user and hash by normalized email. A missing user still incurs comparison against a dummy hash at the configured cost. Both failure paths return the same 401. This reduces timing differences without promising constant response times.
3. Both successes sign HS256 access tokens with UUID subject and token ID, issued time, expiration, issuer krikbuzz-api and audience krikbuzz-web. No role or contact details are embedded.
4. authenticate requires exactly one Bearer header. It verifies the algorithm, signature, issuer, audience, timestamps, subject and strict claim shape. It fetches the current user by ID and maps the database role. A missing user returns 401. A database outage returns 503.
5. authorize checks the allowed roles against that current user. Missing authentication returns 401 and insufficient permission returns 403. The simulation handler chains authenticate and authorize("admin"). No role-edit route exists.

Sensitive responses carry Cache-Control no-store. Request logging omits bodies, headers and query strings. Keep error monitoring and reverse proxy logs equally restricted.

## Example wire contracts

POST /api/auth/signup returns 201. Password and token strings below are illustrative placeholders.

```json
{
  "email": "fan@example.com",
  "password": "<private passphrase>",
  "name": "Cricket Fan"
}
```

POST /api/auth/login returns 200.

```json
{ "email": "fan@example.com", "password": "<private passphrase>" }
```

Both successful calls return the same top-level fields.

```json
{
  "token": "<access token>",
  "user": {
    "id": "a26c31a4-071f-40fe-b3dc-d44c5885c854",
    "name": "Cricket Fan",
    "email": "fan@example.com",
    "role": "fan"
  }
}
```

GET /api/auth/me requires `Authorization: Bearer <access token>` and returns 200.

```json
{
  "user": {
    "id": "a26c31a4-071f-40fe-b3dc-d44c5885c854",
    "name": "Cricket Fan",
    "email": "fan@example.com",
    "role": "fan"
  }
}
```

## Browser lifecycle

The homepage remains public. /register and /login validate inline and submit directly with cancellation so passwords stay out of the query cache. Zustand keeps the user and token in memory. The API client accepts relative API paths, restricts fetch to the same origin and rejects redirects. Protected /profile loads /me using TanStack Query. Login can redirect only to /profile or the homepage.

The browser restores sign-in from an HttpOnly cookie until the existing JWT expires. Logout clears the cookie and browser cache. A copied Bearer token remains valid until expiry or key rotation. Secure cookies require HTTPS in production.

## Rate limits and deployment

Each limiter uses an independent in-process IP counter. IPv6 addresses use the library's subnet grouping. Successful login requests are refunded after completion. A 429 includes Retry-After. Shared networks can share limits. These counters reset on restart and do not coordinate across replicas. Move to a distributed store before scaling. Chat uses a separate rolling limit of five attempts per authenticated user in ten seconds.

Express trusts no forwarding headers by default. Before Render deployment verify the actual proxy chain and whether the ingress overwrites forwarded headers. Restrict trust to verified proxies and prevent direct bypass, then test distinct client IPs and forged headers. Never set unrestricted trust proxy. Use HTTPS and keep credentials out of logs.

## Admin provisioning

**Development.** Verify the development target independently as described in [DATABASE.md](DATABASE.md). Set the direct and pooled URLs, DEV_DATABASE_HOST and both enable flags. Run `npm run admin:create` in a private interactive terminal. Enter name, email and the hidden password. A single create operation refuses duplicates including existing fans. No password arguments, automatic seeds or role upgrades are supported.

**Production.** The current CLI intentionally refuses production. Do not relabel a production endpoint as development. Production provisioning requires a separately approved operator workflow with verified branch identity, temporary restricted privileges and an audit trail. Reuse the same validation, hashing and insert-only semantics. No production administrator is provisioned by this step.

## Verification

Run npm run test for the offline suites and npm run test:db against the dedicated isolated database for concurrency and real PostgreSQL verification. Browser checks should use isolated fixtures. Verify guest access, registration, profile, logout, login and refresh without logging response bodies or tokens.

## Google sign-in

Create a Google OAuth web application client. Register the exact redirect URI formed by CLIENT_ORIGIN plus /api/auth/google/callback. For Vite the default is http://localhost:5173/api/auth/google/callback. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET privately on the server and apply the Google identity migration to the target database before enabling Google sign-in. Google accounts use their stable subject ID. If an email is already registered, use the original sign-in method. Leave both Google values empty to hide the button.
