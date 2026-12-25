// The refresh token travels only in this cookie. HttpOnly keeps it away from page scripts (an XSS
// bug cannot copy it), and the path means the browser sends it to the auth routes and nowhere else.
const REFRESH_COOKIE = 'vistora_refresh';
const COOKIE_PATH = '/api/auth';

function createSessionCookie({ sameSite, secure, maxAgeMs }) {
  const attributes = { httpOnly: true, secure, sameSite, path: COOKIE_PATH };

  return {
    read: (request) => request.cookies[REFRESH_COOKIE] ?? null,
    set: (reply, refreshToken) =>
      reply.setCookie(REFRESH_COOKIE, refreshToken, { ...attributes, maxAge: maxAgeMs / 1000 }),
    // A browser only removes a cookie when the attributes match the ones it was set with.
    clear: (reply) => reply.clearCookie(REFRESH_COOKIE, attributes),
  };
}

module.exports = { createSessionCookie, REFRESH_COOKIE };
