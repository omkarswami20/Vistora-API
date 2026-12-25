const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestApp, login, refreshCookie, withCookie } = require('./helpers/build-test-app');
const { loadConfig } = require('../src/config/env');

const APP_ORIGIN = 'https://app.example.com';
const EVIL_ORIGIN = 'https://evil.example.com';

const adminLogin = (app, headers) =>
  app.inject({
    method: 'POST',
    url: '/api/auth/otp/verify',
    headers,
    payload: { mobile: '9000000000', otp: '123456' },
  });

describe('refresh token cookie', () => {
  let app;
  beforeEach(async () => ({ app } = await buildTestApp()));
  afterEach(() => app.close());

  it('is HttpOnly, SameSite=Strict, limited to the auth routes and lasts 7 days', async () => {
    const cookie = refreshCookie(await adminLogin(app));

    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.sameSite, 'Strict');
    assert.equal(cookie.path, '/api/auth');
    assert.equal(cookie.maxAge, 7 * 24 * 60 * 60);
    assert.equal(cookie.secure, undefined); // plain http in development
  });

  it('never appears in a response body', async () => {
    const admin = await adminLogin(app);
    const member = await login(app, '9000000002', '123456');
    const refreshed = await withCookie(app, '/api/auth/refresh', member.refreshToken);

    assert.equal(admin.json().refreshToken, undefined);
    assert.equal(refreshed.json().refreshToken, undefined);
    assert.doesNotMatch(refreshed.body, new RegExp(refreshCookie(refreshed).value));
  });

  it('is not accepted from the request body', async () => {
    const { refreshToken } = await login(app, '9000000002', '123456');
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      payload: { refreshToken },
    });

    assert.equal(res.statusCode, 400);
  });

  it('logout revokes the token and clears the cookie', async () => {
    const { refreshToken } = await login(app, '9000000002', '123456');

    const out = await withCookie(app, '/api/auth/logout', refreshToken);
    assert.equal(out.statusCode, 200);
    assert.equal(refreshCookie(out).value, '');
    assert.equal(refreshCookie(out).path, '/api/auth');
    assert.ok(refreshCookie(out).expires < new Date());

    const after = await withCookie(app, '/api/auth/refresh', refreshToken);
    assert.equal(after.statusCode, 401);
  });

  it('logout-all clears the cookie too', async () => {
    const { accessToken } = await login(app, '9000000002', '123456');
    const out = await app.inject({
      method: 'POST',
      url: '/api/auth/logout-all',
      headers: { authorization: `Bearer ${accessToken}` },
    });

    assert.equal(refreshCookie(out).value, '');
  });

  it('is Secure in production', async () => {
    const prod = await buildTestApp({ NODE_ENV: 'production', ALLOW_FIXED_OTP: 'true' });

    assert.equal(refreshCookie(await adminLogin(prod.app)).secure, true);
    await prod.app.close();
  });
});

describe('CSRF: requests from other websites', () => {
  let app, pg;
  beforeEach(async () => ({ app, pg } = await buildTestApp()));
  afterEach(() => app.close());

  it('cannot refresh or log out with the visitor’s cookie', async () => {
    const { refreshToken } = await login(app, '9000000002', '123456');

    for (const origin of [EVIL_ORIGIN, 'null']) {
      for (const url of ['/api/auth/refresh', '/api/auth/logout']) {
        const res = await withCookie(app, url, refreshToken, { origin });
        assert.equal(res.statusCode, 403, `${origin} ${url}`);
        assert.equal(refreshCookie(res), undefined);
      }
    }
    assert.equal(pg.state.refreshTokens.length, 1); // neither used up nor revoked
  });

  it('cannot plant a session in the visitor’s browser (login CSRF)', async () => {
    const res = await adminLogin(app, { origin: EVIL_ORIGIN });

    assert.equal(res.statusCode, 403);
    assert.equal(refreshCookie(res), undefined);
    for (const url of ['/api/auth/mpin/set', '/api/auth/mpin/verify']) {
      const other = await app.inject({ method: 'POST', url, headers: { origin: EVIL_ORIGIN } });
      assert.equal(other.statusCode, 403, url);
    }
  });

  it('allows the frontend origin and the API’s own origin', async () => {
    let { refreshToken } = await login(app, '9000000002', '123456');

    for (const origin of [APP_ORIGIN, 'http://localhost:80']) {
      const res = await withCookie(app, '/api/auth/refresh', refreshToken, {
        origin,
        host: 'localhost:80',
      });
      assert.equal(res.statusCode, 200, origin);
      refreshToken = refreshCookie(res).value;
    }
  });

  it('CORS grants credentials to allow-listed origins only', async () => {
    const preflight = (origin) =>
      app.inject({
        method: 'OPTIONS',
        url: '/api/auth/refresh',
        headers: { origin, 'access-control-request-method': 'POST' },
      });

    const allowed = await preflight(APP_ORIGIN);
    assert.equal(allowed.headers['access-control-allow-origin'], APP_ORIGIN);
    assert.equal(allowed.headers['access-control-allow-credentials'], 'true');

    const refused = await preflight(EVIL_ORIGIN);
    assert.equal(refused.headers['access-control-allow-origin'], undefined);
    assert.equal(refused.headers['access-control-allow-credentials'], undefined);
  });
});

describe('cookie configuration', () => {
  const env = {
    DB_HOST: 'h',
    DB_NAME: 'n',
    DB_USER: 'u',
    DB_PASSWORD: 'p',
    JWT_SECRET: 'test-secret-that-is-long-enough',
  };
  const load = (extra) => loadConfig({ ...env, ...extra }, { loadDotenv: false });

  it('defaults to SameSite=Strict', () => {
    assert.deepEqual(load().sessionCookie, { sameSite: 'strict', secure: false });
  });

  it('forces Secure and warns when SameSite=none', () => {
    const config = load({ COOKIE_SAMESITE: 'none' });

    assert.deepEqual(config.sessionCookie, { sameSite: 'none', secure: true });
    const production = load({ COOKIE_SAMESITE: 'none', NODE_ENV: 'production' });
    assert.match(production.warnings.join('\n'), /COOKIE_SAMESITE=none/);
  });

  it('refuses an unknown SameSite value', () => {
    assert.throws(() => load({ COOKIE_SAMESITE: 'off' }), /COOKIE_SAMESITE/);
  });
});
