const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestApp } = require('./helpers/build-test-app');

const post = (app, url, payload, headers) => app.inject({ method: 'POST', url, payload, headers });

// Fresh app per test (rate limiting is per app instance; these tests make many requests).
let app, pg;
beforeEach(async () => ({ app, pg } = await buildTestApp({ AUTH_MAX_FAILED_ATTEMPTS: '3' })));
afterEach(() => app.close());

const verifyOtp = (mobile, otp) => post(app, '/api/auth/otp/verify', { mobile, otp });
const getTicket = async (mobile, otp) => (await verifyOtp(mobile, otp)).json().otpTicket;
const mpinVerify = (mobile, otpTicket, mpin) =>
  post(app, '/api/auth/mpin/verify', { mobile, otpTicket, mpin });
const user = (mobile) => pg.state.users.find((u) => u.mobile === mobile);

describe('auth: per-account lockout', () => {
  it('locks the account after the configured number of wrong MPINs, even with a valid ticket', async () => {
    const ticket = await getTicket('9000000002', '999999');

    assert.equal((await mpinVerify('9000000002', ticket, '0000')).statusCode, 400);
    assert.equal((await mpinVerify('9000000002', ticket, '0001')).statusCode, 400);

    const third = await mpinVerify('9000000002', ticket, '0002');
    assert.equal(third.statusCode, 429);
    assert.match(third.json().message, /Too many failed attempts/);

    // Locked: even the CORRECT MPIN and a fresh OTP are refused until the lock expires.
    const correct = await mpinVerify('9000000002', ticket, '1234');
    assert.equal(correct.statusCode, 429);
    assert.equal((await verifyOtp('9000000002', '999999')).statusCode, 429);
  });

  it('locks on wrong OTPs too', async () => {
    await verifyOtp('9000000002', '000000');
    await verifyOtp('9000000002', '000001');
    assert.equal((await verifyOtp('9000000002', '000002')).statusCode, 429);
  });

  it('unlocks once locked_until has passed, with a fresh counter', async () => {
    for (const otp of ['000000', '000001', '000002']) await verifyOtp('9000000002', otp);
    assert.equal((await verifyOtp('9000000002', '999999')).statusCode, 429);

    user('9000000002').locked_until = new Date(Date.now() - 1000); // time passes

    assert.equal((await verifyOtp('9000000002', '999999')).statusCode, 200);
    assert.equal(user('9000000002').failed_attempts, 0);
  });

  it('a successful login resets the failure counter', async () => {
    const ticket = await getTicket('9000000002', '999999');
    await mpinVerify('9000000002', ticket, '0000');
    assert.equal(user('9000000002').failed_attempts, 1);

    assert.equal((await mpinVerify('9000000002', ticket, '1234')).statusCode, 200);
    assert.equal(user('9000000002').failed_attempts, 0);
  });

  it('does not let one account lock another', async () => {
    for (const otp of ['000000', '000001', '000002']) await verifyOtp('9000000002', otp);
    assert.equal((await verifyOtp('9000000001', '118899')).statusCode, 200);
  });

  it('counts wrong MPINs on the unlock screen too', async () => {
    const { accessToken } = (await login3()).json();
    const headers = { authorization: `Bearer ${accessToken}` };

    await post(app, '/api/auth/mpin/unlock', { mpin: '0000' }, headers);
    await post(app, '/api/auth/mpin/unlock', { mpin: '0001' }, headers);
    assert.equal(
      (await post(app, '/api/auth/mpin/unlock', { mpin: '0002' }, headers)).statusCode,
      429,
    );
  });

  async function login3() {
    const ticket = await getTicket('9000000002', '999999');
    return mpinVerify('9000000002', ticket, '1234');
  }
});

describe('auth: OTP tickets are single use', () => {
  it('rejects a replayed ticket after a successful login', async () => {
    const ticket = await getTicket('9000000002', '999999');

    assert.equal((await mpinVerify('9000000002', ticket, '1234')).statusCode, 200);

    const replay = await mpinVerify('9000000002', ticket, '1234');
    assert.equal(replay.statusCode, 401);
    assert.match(replay.json().message, /already been used/);
  });

  it('a used ticket cannot be reused to overwrite the MPIN', async () => {
    const ticket = await getTicket('9000000002', '999999');
    await mpinVerify('9000000002', ticket, '1234');

    const reset = await post(app, '/api/auth/mpin/set', {
      mobile: '9000000002',
      otpTicket: ticket,
      mpin: '9999',
    });
    assert.equal(reset.statusCode, 401);
  });

  it('a typo does not burn the ticket', async () => {
    const ticket = await getTicket('9000000002', '999999');
    assert.equal((await mpinVerify('9000000002', ticket, '0000')).statusCode, 400);
    assert.equal((await mpinVerify('9000000002', ticket, '1234')).statusCode, 200);
  });

  it('two parallel logins with one ticket: exactly one wins', async () => {
    const ticket = await getTicket('9000000002', '999999');
    const results = await Promise.all([
      mpinVerify('9000000002', ticket, '1234'),
      mpinVerify('9000000002', ticket, '1234'),
    ]);
    assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 401]);
  });
});
