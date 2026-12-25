const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestApp, login } = require('./helpers/build-test-app');

describe('auth: registration', () => {
  let app;
  before(async () => ({ app } = await buildTestApp()));
  after(() => app.close());

  it('rejects an invalid body with a field-level 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'A', email: 'not-an-email', mobile: '1' },
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.json().message, 'Validation failed');
    assert.deepEqual(
      res
        .json()
        .errors.map((e) => e.field)
        .sort(),
      ['email', 'mobile', 'name'],
    );
  });

  it('rejects unknown fields (strict schema)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        name: 'Omkar',
        email: 'o@test.com',
        mobile: '9999999999',
        role: 'ADMIN',
        hack: true,
      },
    });

    assert.equal(res.statusCode, 400);
  });

  it('cannot self-register as ADMIN', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Omkar', email: 'o@test.com', mobile: '9999999999', role: 'ADMIN' },
    });

    assert.equal(res.statusCode, 400);
  });

  it('creates a user and never returns the MPIN hash', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'New Guest', email: 'new@test.com', mobile: '9111111111' },
    });

    assert.equal(res.statusCode, 201);
    const { user } = res.json();
    assert.equal(user.role, 'MEMBER');
    assert.equal(user.mpin_hash, undefined);
    assert.match(user.created_at, /^\d{4}-\d{2}-\d{2}T/); // Date serialized as ISO string
  });

  it('returns 409 for a duplicate mobile number', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Dup', email: 'dup@test.com', mobile: '9000000002' },
    });

    assert.equal(res.statusCode, 409);
  });
});

describe('auth: OTP + MPIN login and refresh-token rotation', () => {
  let app, pg;
  before(async () => ({ app, pg } = await buildTestApp()));
  after(() => app.close());

  it('rejects a wrong OTP', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/otp/verify',
      payload: { mobile: '9000000002', otp: '000000' },
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.json().message, 'Invalid OTP');
  });

  it('returns 404 for an unknown mobile number', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/otp/request',
      payload: { mobile: '9123456789' },
    });

    assert.equal(res.statusCode, 404);
  });

  it('logs a guest in and stores only a hash of the refresh token', async () => {
    const session = await login(app, '9000000002', '123456');

    assert.ok(session.accessToken);
    assert.ok(session.refreshToken);
    assert.equal(session.user.mpin_hash, undefined);
    assert.equal(pg.state.refreshTokens.length, 1);
    assert.match(pg.state.refreshTokens[0].token, /^[a-f0-9]{64}$/); // sha-256 hex, not a JWT
  });

  it('rotates the refresh token and detects reuse of an old one', async () => {
    const first = await login(app, '9000000001', '123456');

    const rotated = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      payload: { refreshToken: first.refreshToken },
    });
    assert.equal(rotated.statusCode, 200);
    const second = rotated.json();
    assert.notEqual(second.refreshToken, first.refreshToken);

    // Replaying the OLD token is refused...
    const replay = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      payload: { refreshToken: first.refreshToken },
    });
    assert.equal(replay.statusCode, 401);

    // ...and because it may have been stolen, the NEW token is revoked too (reuse detection).
    const afterReplay = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      payload: { refreshToken: second.refreshToken },
    });
    assert.equal(afterReplay.statusCode, 401);
  });

  it('logs an admin in with OTP only (no MPIN step)', async () => {
    const verified = await app.inject({
      method: 'POST',
      url: '/api/auth/otp/verify',
      payload: { mobile: '9000000000', otp: '123456' },
    });

    assert.equal(verified.statusCode, 200);
    assert.equal(verified.json().role, 'ADMIN');
    assert.ok(verified.json().accessToken);
  });

  it('logout-all revokes every session', async () => {
    const session = await login(app, '9000000002', '123456');

    const out = await app.inject({
      method: 'POST',
      url: '/api/auth/logout-all',
      headers: { authorization: `Bearer ${session.accessToken}` },
    });
    assert.equal(out.statusCode, 200);

    const refresh = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      payload: { refreshToken: session.refreshToken },
    });
    assert.equal(refresh.statusCode, 401);
  });
});

describe('auth: rate limiting', () => {
  it('allows 5 OTP requests per minute, then answers 429', async () => {
    const { app } = await buildTestApp();
    const codes = [];

    for (let i = 0; i < 7; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/otp/request',
        payload: { mobile: '9000000002' },
      });
      codes.push(res.statusCode);
      if (res.statusCode === 429) {
        assert.equal(res.json().message, 'Too many attempts. Please try again after 1 minute.');
      }
    }

    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
    await app.close();
  });
});

describe('auth: MPIN cannot be replaced with only an OTP', () => {
  let app;
  before(async () => ({ app } = await buildTestApp()));
  after(() => app.close());

  it('refuses /mpin/set when an MPIN exists, and /me returns the user', async () => {
    const mobile = '9000000002';
    const verified = await app.inject({
      method: 'POST',
      url: '/api/auth/otp/verify',
      payload: { mobile, otp: '123456' },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/mpin/set',
      payload: { mobile, otpTicket: verified.json().otpTicket, mpin: '9999' },
    });
    assert.equal(res.statusCode, 409, res.body);

    const { accessToken } = await login(app, mobile, '123456');
    const me = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.equal(me.json().user.mobile, mobile);
  });
});
