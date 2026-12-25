const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { buildTestApp, login } = require('./helpers/build-test-app');
const { loadConfig } = require('../src/config/env');

describe('authentication and authorization hooks', () => {
  let app, pg;
  // A fresh app (and a fresh rate-limit counter) for every test: these tests log in repeatedly.
  beforeEach(async () => ({ app, pg } = await buildTestApp()));
  afterEach(() => app.close());

  const get = (url, token) =>
    app.inject({ method: 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {} });

  it('401 without a token', async () => {
    const res = await get('/api/properties/my-properties');
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().message, 'Authorization token required');
  });

  it('401 for a token signed with the wrong key', async () => {
    const forged = jwt.sign({ userId: 1 }, 'some-other-secret');
    const res = await get('/api/properties/my-properties', forged);
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().message, 'Invalid access token');
  });

  it('an OTP ticket cannot be used as an access token (separate signing keys)', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/auth/otp/request',
      payload: { mobile: '9000000002' },
    });
    const verified = await app.inject({
      method: 'POST',
      url: '/api/auth/otp/verify',
      payload: { mobile: '9000000002', otp: '123456' },
    });

    const res = await get('/api/properties/my-properties', verified.json().otpTicket);
    assert.equal(res.statusCode, 401);
  });

  it('403 when a GUEST calls a HOST-only route', async () => {
    const guest = await login(app, '9000000002', '123456');
    const res = await get('/api/properties/my-properties', guest.accessToken);
    assert.equal(res.statusCode, 403);
  });

  it('checks auth BEFORE validating the body (403 beats 400)', async () => {
    const guest = await login(app, '9000000002', '123456');
    const res = await app.inject({
      method: 'POST',
      url: '/api/properties',
      headers: { authorization: `Bearer ${guest.accessToken}` },
      payload: { title: '' }, // invalid body, but the caller is not allowed in at all
    });
    assert.equal(res.statusCode, 403);
  });

  it('a suspended user is blocked immediately, even with a valid token', async () => {
    const guest = await login(app, '9000000002', '123456');
    pg.state.users.find((u) => u.id === 1).is_suspended = true;

    const res = await get('/api/properties/my-properties', guest.accessToken);
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().message, 'This account has been suspended');
  });

  it('admin-only route: HOST is rejected, ADMIN can suspend a user', async () => {
    const host = await login(app, '9000000001', '123456');
    const denied = await app.inject({
      method: 'PATCH',
      url: '/api/admin/users/1/suspend',
      headers: { authorization: `Bearer ${host.accessToken}` },
      payload: { is_suspended: true },
    });
    assert.equal(denied.statusCode, 403);

    const admin = await app.inject({
      method: 'POST',
      url: '/api/auth/otp/verify',
      payload: { mobile: '9000000000', otp: '123456' },
    });
    const ok = await app.inject({
      method: 'PATCH',
      url: '/api/admin/users/1/suspend',
      headers: { authorization: `Bearer ${admin.json().accessToken}` },
      payload: { is_suspended: true },
    });
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.json().user.is_suspended, true);
  });
});

describe('http security: CORS, headers, errors', () => {
  let app, pg;
  before(async () => ({ app, pg } = await buildTestApp()));
  after(() => app.close());

  const preflight = (origin) =>
    app.inject({
      method: 'OPTIONS',
      url: '/api/auth/register',
      headers: { origin, 'access-control-request-method': 'POST' },
    });

  it('CORS allows an origin from the allow-list', async () => {
    const res = await preflight('https://app.example.com');
    assert.equal(res.headers['access-control-allow-origin'], 'https://app.example.com');
  });

  it('CORS does not allow any other origin', async () => {
    const res = await preflight('https://evil.example.com');
    assert.equal(res.headers['access-control-allow-origin'], undefined);
  });

  it('sends secure headers (helmet)', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
  });

  it('unknown routes return a JSON 404', async () => {
    const res = await app.inject({ method: 'GET', url: '/nope' });
    assert.equal(res.statusCode, 404);
    assert.ok(res.json().message);
  });

  it('the debug route is gone', async () => {
    const res = await app.inject({ method: 'POST', url: '/testBody', payload: { a: 1 } });
    assert.equal(res.statusCode, 404);
  });

  it('a database failure returns a generic 500 and leaks nothing', async () => {
    pg.state.failAll = true;
    const res = await app.inject({ method: 'GET', url: '/health/database' });
    pg.state.failAll = false;

    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.json(), { message: 'Internal server error' });
  });
});

describe('configuration', () => {
  it('refuses to start with a missing or short JWT_SECRET', () => {
    const env = { DB_HOST: 'h', DB_NAME: 'n', DB_USER: 'u', DB_PASSWORD: 'p', JWT_SECRET: 'short' };

    assert.throws(() => loadConfig(env, { loadDotenv: false }), /JWT_SECRET/);
  });

  it('reports every problem at once', () => {
    assert.throws(
      () => loadConfig({}, { loadDotenv: false }),
      (err) =>
        ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'JWT_SECRET'].every((k) =>
          err.message.includes(k),
        ),
    );
  });
});

describe('production hardening', () => {
  it('serves no Swagger UI in production by default, and does with DOCS_ENABLED=true', async () => {
    const off = await buildTestApp({ NODE_ENV: 'production' });
    assert.equal((await off.app.inject({ method: 'GET', url: '/docs/' })).statusCode, 404);
    assert.equal((await off.app.inject({ method: 'GET', url: '/docs/json' })).statusCode, 404);
    await off.app.close();

    const on = await buildTestApp({ NODE_ENV: 'production', DOCS_ENABLED: 'true' });
    assert.equal((await on.app.inject({ method: 'GET', url: '/docs/json' })).statusCode, 200);
    await on.app.close();
  });

  it('warns about risky production settings but starts anyway', () => {
    const { loadConfig } = require('../src/config/env');
    const env = {
      NODE_ENV: 'production',
      DB_HOST: 'h',
      DB_NAME: 'n',
      DB_USER: 'u',
      DB_PASSWORD: 'p',
      JWT_SECRET: 'test-secret-that-is-long-enough',
    };

    const risky = loadConfig(env, { loadDotenv: false }).warnings.join('\n');
    assert.match(risky, /DB_SSL is false/);
    assert.match(risky, /TRUST_PROXY is false/);
    assert.match(risky, /CLIENT_URL is empty/);

    const safe = loadConfig(
      { ...env, DB_SSL: 'true', TRUST_PROXY: 'true', CLIENT_URL: 'https://app.example.com' },
      { loadDotenv: false },
    );
    assert.deepEqual(safe.warnings, []);
  });

  it('warns when NODE_ENV is not set', () => {
    const { loadConfig } = require('../src/config/env');
    const config = loadConfig(
      {
        DB_HOST: 'h',
        DB_NAME: 'n',
        DB_USER: 'u',
        DB_PASSWORD: 'p',
        JWT_SECRET: 'test-secret-that-is-long-enough',
      },
      { loadDotenv: false },
    );
    assert.match(config.warnings.join('\n'), /NODE_ENV is not set/);
  });
});
