const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestApp } = require('./helpers/build-test-app');

const loginAdmin = (app) =>
  app.inject({
    method: 'POST',
    url: '/api/auth/otp/verify',
    payload: { mobile: '9000000000', otp: '123456' },
  });

describe('otp provider: fixed OTPs are a development convenience, not a production backdoor', () => {
  it('accepts the fixed OTP outside production', async () => {
    const { app } = await buildTestApp({ NODE_ENV: 'development' });
    assert.equal((await loginAdmin(app)).statusCode, 200);
    await app.close();
  });

  it('refuses OTP login in production by default (fails closed, 503)', async () => {
    const { app } = await buildTestApp({ NODE_ENV: 'production' });

    const verify = await loginAdmin(app);
    assert.equal(verify.statusCode, 503);
    assert.equal(verify.json().accessToken, undefined);

    const request = await app.inject({
      method: 'POST',
      url: '/api/auth/otp/request',
      payload: { mobile: '9000000000' },
    });
    assert.equal(request.statusCode, 503);
    await app.close();
  });

  it('allows fixed OTPs in production only with an explicit ALLOW_FIXED_OTP=true', async () => {
    const { app } = await buildTestApp({ NODE_ENV: 'production', ALLOW_FIXED_OTP: 'true' });
    assert.equal((await loginAdmin(app)).statusCode, 200);
    await app.close();
  });

  it('can be switched off explicitly outside production too', async () => {
    const { app } = await buildTestApp({ NODE_ENV: 'development', ALLOW_FIXED_OTP: 'false' });
    assert.equal((await loginAdmin(app)).statusCode, 503);
    await app.close();
  });
});
