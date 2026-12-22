'use strict';

/** Minimal request logger: METHOD path status durationMs. */
function requestLogger(req, res, startedAt) {
  if (process.env.LOG_REQUESTS === 'false') return;
  const duration = Date.now() - startedAt;
  console.log(`${req.method} ${req.url} ${res.statusCode} ${duration}ms`);
}

module.exports = { requestLogger };
