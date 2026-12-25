const AppError = require('../../utils/appError');

// CSRF protection for the routes that set or use the session cookie. Browsers attach an Origin
// header to every POST and page scripts cannot forge it, so a request started by another website
// is refused before it touches the cookie. A request without Origin does not come from a web page
// (curl, a mobile app), so no other site can be riding on a user's cookie there.
function createOriginGuard(allowedOrigins) {
  return async function requireTrustedOrigin(request) {
    const { origin } = request.headers;
    if (origin === undefined) return;

    // The API's own origin is allowed too: that is Swagger UI, or one host serving app and API.
    const ownOrigin = `${request.protocol}://${request.host}`;
    if (origin !== ownOrigin && !allowedOrigins.includes(origin)) {
      throw new AppError('Request origin is not allowed', 403);
    }
  };
}

module.exports = { createOriginGuard };
