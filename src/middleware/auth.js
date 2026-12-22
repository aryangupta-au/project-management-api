'use strict';

const { store } = require('../models/store');
const { unauthorized, forbidden } = require('../utils/errors');

/**
 * Bearer-token authentication.
 * Reads `Authorization: Bearer <token>`, looks the token up in the store,
 * enforces expiry, and attaches the user to the request context.
 */
function authenticate(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw unauthorized('Missing or malformed Authorization header (expected: Bearer <token>)');
  }
  const session = store.tokens.get(token);
  if (!session) throw unauthorized('Invalid token');
  if (Date.now() > session.expiresAt) {
    store.tokens.delete(token);
    throw unauthorized('Token has expired, please log in again');
  }
  const user = store.users.findById(session.userId);
  if (!user) throw unauthorized('Token owner no longer exists');
  return user;
}

/** Role guard — throws 403 unless the user has one of the allowed roles. */
function requireRole(user, ...roles) {
  if (!roles.includes(user.role)) {
    throw forbidden(`This action requires role: ${roles.join(' or ')}`);
  }
}

module.exports = { authenticate, requireRole };
