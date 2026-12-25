# Auth module

`src/modules/auth`, with shared hooks in `src/plugins/auth.js` and token helpers in
`src/utils/tokens.js`.

## Flow

```
register -> otp/request -> otp/verify -+-> ADMIN: session
                                       +-> member: otpTicket -> mpin/set or mpin/verify -> session
session -> refresh (rotates) -> logout / logout-all
```

## Endpoints (under `/api/auth`)

| Endpoint | Needs | Limit |
|---|---|---|
| `GET /login-options` | nothing | |
| `POST /register` | nothing | |
| `POST /otp/request`, `/otp/verify` | nothing | 5/min per IP |
| `POST /mpin/set` | otpTicket | |
| `POST /mpin/verify` | otpTicket | 5/min per IP |
| `POST /mpin/unlock` | access token | |
| `POST /refresh` | refresh cookie | |
| `POST /logout` | refresh cookie | |
| `POST /logout-all` | access token | |
| `GET /me` | access token | |

## Data
- `users`: role, `mpin_hash`, `is_suspended`, `failed_attempts`, `locked_until`
- `refresh_tokens`: SHA-256 hash and expiry
- `used_otp_tickets`: `jti` of each spent ticket

## Rules
- Access token 15 minutes, refresh token 7 days, OTP ticket 2 minutes. Each has its own signing key.
- A refresh token works once. Replaying a spent one revokes all of that user's sessions.
- Wrong OTP and MPIN attempts share one counter: 5 failures lock the account for 15 minutes.
- The user row is read on every authenticated request, so suspension is immediate.

## Session cookie
- The refresh token is sent only as the `vistora_refresh` cookie: `HttpOnly`, `Path=/api/auth`,
  `SameSite=Strict` (`COOKIE_SAMESITE`), `Secure` in production, 7 days. It is never in a response body,
  and `/refresh` and `/logout` ignore a token sent in the body.
- The access token is in the response body; the web app keeps it in memory only and gets a new one
  from `/refresh` after a reload.
- **CSRF:** the routes that set or read the cookie (`/otp/verify`, `/mpin/set`, `/mpin/verify`,
  `/refresh`, `/logout`) answer 403 to an `Origin` that is neither in `CLIENT_URL` nor the API's own.
  Requests without `Origin` (curl, mobile) are allowed: no other website can be behind them.
- **Two tabs:** a token works once, so the web app takes a browser-wide lock (Web Locks) around
  refresh and logout. The server keeps strict reuse detection, with no grace window.

## Known gaps
- `/logout` without the cookie revokes nothing but still reports success.
- A browser without Web Locks (very old, or plain http on a non-localhost address) can still trip
  reuse detection when two tabs refresh at the same instant.
- OTPs are fixed development values; there is no SMS provider.
- A forgotten MPIN needs an admin (`POST /api/admin/users/:id/reset-mpin`).
