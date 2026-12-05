const jwt = require('jsonwebtoken');
const { ApiError } = require('./errorHandler');

/** Verifies the JWT access token and attaches { id, orgId, role } to req.user. */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new ApiError(401, 'unauthenticated', 'Missing or malformed Authorization header'));
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    req.user = { id: payload.sub, orgId: payload.orgId, role: payload.role };
    return next();
  } catch (err) {
    return next(new ApiError(401, 'invalid_token', 'Access token is invalid or expired'));
  }
}

module.exports = { requireAuth };
