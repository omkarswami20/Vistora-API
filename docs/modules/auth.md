# Auth module

`src/modules/auth`, with shared hooks in `src/plugins/auth.js` and token helpers in
`src/utils/tokens.js`.

## Flow

```
register -> otp/request -> otp/verify -+-> ADMIN: session
                                       +-> GUEST/HOST: otpTicket -> mpin/set or mpin/verify -> session
session -> refresh (rotates) -> logout / logout-all
```

## Endpoints (under `/api/auth`)

| Endpoint | Needs | Limit |
|---|---|---|
| `POST /register` | nothing | |
| `POST /otp/request`, `/otp/verify` | nothing | 5/min per IP |
| `POST /mpin/set` | otpTicket | |
| `POST /mpin/verify` | otpTicket | 5/min per IP |
| `POST /mpin/unlock` | access token | |
| `POST /refresh` | refresh token | |
| `POST /logout` | refresh token | |
| `POST /logout-all` | access token | |

## Data
- `users`: role, `mpin_hash`, `is_suspended`, `failed_attempts`, `locked_until`
- `refresh_tokens`: SHA-256 hash and expiry
- `used_otp_tickets`: `jti` of each spent ticket

## Rules
- Access token 15 minutes, refresh token 7 days, OTP ticket 2 minutes. Each has its own signing key.
- A refresh token works once. Replaying a spent one revokes all of that user's sessions.
- Wrong OTP and MPIN attempts share one counter: 5 failures lock the account for 15 minutes.
- The user row is read on every authenticated request, so suspension is immediate.

## Known gaps (for `feat/auth-finish`)
- **`/mpin/set` replaces an existing MPIN.** It does not check that none is set, so passing OTP is
  enough to choose a new MPIN. The MPIN therefore adds no protection against someone with the OTP.
- `/logout` without a refresh token revokes nothing but still reports success.
- The API reads a `refreshToken` cookie but never sets one: clients send it in the body.
- OTPs are fixed development values; there is no SMS provider.
- No `GET /me`.
