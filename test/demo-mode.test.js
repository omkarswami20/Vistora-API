const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestApp } = require('./helpers/build-test-app');

async function loginOptions(env) {
  const { app, config } = await buildTestApp(env);
  const res = await app.inject({ method: 'GET', url: '/api/auth/login-options' });
  await app.close();
  return { body: res.json(), warnings: config.warnings.join('\n') };
}

describe('demo mode', () => {
  it('is off by default, even where fixed OTPs are on, and reveals no code', async () => {
    assert.deepEqual((await loginOptions({})).body, { demoMode: false });
  });

  it('shows the code when asked for and fixed OTPs are on', async () => {
    const { body } = await loginOptions({
      NODE_ENV: 'production',
      ALLOW_FIXED_OTP: 'true',
      DEMO_MODE: 'true',
    });

    assert.deepEqual(body, { demoMode: true, demoOtp: '123456' });
  });

  it('cannot turn fixed OTPs on by itself', async () => {
    const { body, warnings } = await loginOptions({ NODE_ENV: 'production', DEMO_MODE: 'true' });

    assert.deepEqual(body, { demoMode: false });
    assert.match(warnings, /DEMO_MODE=true has no effect/);
  });
});
