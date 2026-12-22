'use strict';

const http = require('node:http');
const { routes } = require('./routes');
const { authenticate } = require('./middleware/auth');
const { handleError } = require('./middleware/errorHandler');
const { requestLogger } = require('./middleware/logger');
const { readJsonBody } = require('./utils/http');
const { notFound, ApiError } = require('./utils/errors');

/** Match a pathname against a `/segments/:param` pattern. */
function matchPattern(pattern, pathname) {
  const patternParts = pattern.split('/').filter(Boolean);
  const pathParts = pathname.split('/').filter(Boolean);
  if (patternParts.length !== pathParts.length) return null;
  const params = {};
  for (let i = 0; i < patternParts.length; i += 1) {
    if (patternParts[i].startsWith(':')) {
      params[patternParts[i].slice(1)] = decodeURIComponent(pathParts[i]);
    } else if (patternParts[i] !== pathParts[i]) {
      return null;
    }
  }
  return params;
}

/**
 * Build the HTTP server (not yet listening) so tests can bind an
 * ephemeral port. Pipeline per request:
 *   route match -> auth middleware (if required) -> JSON body -> controller
 * with a central error handler and request logging around everything.
 */
function createApp() {
  return http.createServer(async (req, res) => {
    const startedAt = Date.now();
    res.on('finish', () => requestLogger(req, res, startedAt));
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = url.pathname.replace(/\/+$/, '') || '/';

      let matchedPath = false;
      for (const route of routes) {
        const params = matchPattern(route.pattern, pathname);
        if (!params) continue;
        matchedPath = true;
        if (route.method !== req.method) continue;

        const ctx = {
          req, res, params, searchParams: url.searchParams, body: {},
          user: /** @type {import('./types').UserRecord | null} */ (null),
          token: /** @type {string | null} */ (null),
        };
        if (route.auth) {
          ctx.user = authenticate(req);
          ctx.token = (req.headers.authorization || '').split(' ')[1];
        }
        if (['POST', 'PATCH', 'PUT'].includes(req.method)) {
          ctx.body = await readJsonBody(req);
        }
        await route.handler(ctx);
        return;
      }

      if (matchedPath) {
        throw new ApiError(405, 'METHOD_NOT_ALLOWED', `${req.method} is not supported for ${pathname}`);
      }
      throw notFound('Route');
    } catch (err) {
      if (!res.headersSent) handleError(res, err);
    }
  });
}

module.exports = { createApp, matchPattern };
