const { loadConfig } = require('../../src/config/env');
const buildApp = require('../../src/app');
const { createFakePg } = require('./fake-pg');

const baseEnv = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DB_HOST: 'localhost',
  DB_NAME: 'test',
  DB_USER: 'test',
  DB_PASSWORD: 'test',
  JWT_SECRET: 'test-secret-that-is-long-enough',
  CLIENT_URL: 'https://app.example.com',
};

// Builds the real app (real routes, hooks, validation, error handler) on top of a fake database.
async function buildTestApp(envOverrides = {}) {
  const config = loadConfig({ ...baseEnv, ...envOverrides }, { loadDotenv: false });
  const pg = await createFakePg();
  const app = await buildApp({ config, pg });
  await app.ready();
  return { app, pg, config };
}

// The refresh token is only ever sent as a cookie, so tests read it from Set-Cookie.
const refreshCookie = (res) => res.cookies.find((c) => c.name === 'vistora_refresh');

// Calls a cookie-authenticated route the way a browser does.
const withCookie = (app, url, refreshToken, headers = {}) =>
  app.inject({ method: 'POST', url, headers, cookies: { vistora_refresh: refreshToken } });

// Runs the real login flow (OTP request -> OTP verify -> MPIN verify) and returns the session:
// the response body plus the refresh token taken from the cookie.
async function login(app, mobile, otp) {
  await app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { mobile } });
  const verified = await app.inject({
    method: 'POST',
    url: '/api/auth/otp/verify',
    payload: { mobile, otp },
  });
  const { otpTicket } = verified.json();
  const session = await app.inject({
    method: 'POST',
    url: '/api/auth/mpin/verify',
    payload: { mobile, otpTicket, mpin: '1234' },
  });
  return { ...session.json(), refreshToken: refreshCookie(session)?.value };
}

// Admins log in with the OTP alone, so their token comes straight from /otp/verify.
async function adminToken(app) {
  const payload = { mobile: '9000000000' };
  await app.inject({ method: 'POST', url: '/api/auth/otp/request', payload });
  const verified = await app.inject({
    method: 'POST',
    url: '/api/auth/otp/verify',
    payload: { ...payload, otp: '123456' },
  });
  return verified.json().accessToken;
}

module.exports = { buildTestApp, login, adminToken, refreshCookie, withCookie };
