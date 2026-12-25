# Interview notes: auth

**30-second pitch:** Passwordless login in two steps. An OTP proves the phone number and returns a
2-minute single-use ticket; an MPIN then creates the session. Access tokens are short, refresh
tokens rotate and are stored hashed.

## Likely questions

**Why a ticket between OTP and MPIN?** The server must know the OTP step happened. The ticket is a
signed proof bound to that user, and its `jti` is recorded so it works once.

**Why two tokens?** The access token is short so theft has a small window. The refresh token is
stored server side, so it can be revoked.

**What if a refresh token is stolen?** Each works once. When a spent one is presented again, every
session of that user is revoked. The cost: two tabs refreshing together can log the user out.

**Why hash refresh tokens with SHA-256 but MPINs with bcrypt?** A token is long and random, so it
cannot be guessed and a fast hash is fine. A 4-digit MPIN has 10,000 values, so it needs a slow one.
Bcrypt alone does not save a leaked hash that small; lockout protects the online path.

**Why is an IP rate limit not enough?** Attackers change IPs. Failures are also counted per account
with one atomic `UPDATE`.

**Downside of account lockout?** Someone who knows your mobile can lock you out for 15 minutes.

**Why one secret but three keys?** Each key is `HMAC(secret, purpose)`, so a ticket can never pass
as an access token.

**Is the fixed OTP safe?** No. It is a development stand-in behind a provider interface, and in
production OTP login returns 503 unless someone enables it on purpose.

**Why can `/mpin/set` only be used once?** If it replaced an MPIN, passing the OTP would be enough to
take over the account and the second factor would add nothing. A forgotten MPIN is reset by an
admin and written to the audit log.
